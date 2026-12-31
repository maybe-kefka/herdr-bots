import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { record, records } from "./board-server.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { BOARD_ENTRY, FAUX_DRIVER, FAUX_WAIT_MS, SKILL_ENTRY, waitFor } from "./pi-faux-harness.mjs";

export async function createIsolatedBoardFauxEnv(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-v2-e2e-"));
  const suffix = randomUUID().slice(0, 8);
  const home = join(root, "home");
  const defaultWs = join(root, "ws-default");
  const projWs = join(root, "ws-project");
  const hcRoot = join(root, "hc");
  const logsDir = join(root, "logs");
  for (const d of [home, defaultWs, projWs, logsDir]) mkdirSync(d, { recursive: true });
  for (const d of ["config", "state", "run", "cache"]) mkdirSync(join(hcRoot, d), { recursive: true, mode: 0o700 });

  const port = Number(process.env.BOTS_BOARD_PORT ?? (20000 + process.pid % 12000));
  assert.notEqual(port, 4317);
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v !== "string") continue;
    if (/^(BOTS_|HC_|PI_CODING_AGENT_DIR)/i.test(k) || k === "HERDR_BOTS_HOME") continue;
    env[k] = v;
  }
  Object.assign(env, {
    HOME: home,
    USERPROFILE: home,
    PI_OFFLINE: "1",
    BOTS_BOARD_HOST: "127.0.0.1",
    BOTS_BOARD_PORT: String(port),
    HC_SESSION: `hb-v2e2e-${suffix}`,
    XDG_CONFIG_HOME: join(hcRoot, "config"),
    XDG_STATE_HOME: join(hcRoot, "state"),
    XDG_RUNTIME_DIR: join(hcRoot, "run"),
    XDG_CACHE_HOME: join(hcRoot, "cache"),
  });

  function cli(args: string[], opts: { entry?: string; cwd?: string; env?: Record<string, string>; expectFail?: boolean; timeout?: number } = {}) {
    const entry = opts.entry ?? (args[0] === "init" ? SKILL_ENTRY : BOARD_ENTRY);
    const res = spawnSync(process.execPath, [entry, ...args], {
      cwd: opts.cwd ?? defaultWs,
      env: { ...env, ...(opts.env ?? {}) },
      encoding: "utf8",
      timeout: opts.timeout ?? 45000,
    });
    if (!opts.expectFail) {
      assert.equal(res.status, 0, `CLI failed: ${entry} ${args.join(" ")}\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`);
    }
    return res;
  }

  function installFauxAdapter(wsDir: string, piSession = false) {
    const name = piSession ? "pi" : "faux";
    const driver = piSession ? join(root, "pi.mjs") : FAUX_DRIVER;
    if (piSession) writeFileSync(driver, `import ${JSON.stringify(pathToFileURL(FAUX_DRIVER).href)};\n`);
    writeFileSync(
      join(wsDir, ".herdr-bots", "config.local.jsonc"),
      `${JSON.stringify({ defaults: { launch: { cli: name } } }, null, 2)}\n`,
      "utf8",
    );
    const adapterPath = join(wsDir, ".herdr-bots", "adapters", `${name}.mjs`);
    mkdirSync(dirname(adapterPath), { recursive: true });
    writeFileSync(
      adapterPath,
      `import { join } from "node:path";
const driver = ${JSON.stringify(driver)};
export default {
  name: ${JSON.stringify(name)},
  binary: process.execPath,
  capabilities: ["sessions"],
  build: ({ home, bot, team, context, sessionsDir, launchId }) => {
    const key = team ? \`role-\${team.role}\` : bot.name;
    const scenario = join(home, ".herdr-bots", "faux-scenarios", \`\${key}.json\`);
    return {
      args: [driver, scenario, context.promptFiles[0].path, ...(${piSession} ? ["--session-dir", sessionsDir, "--session-id", launchId] : [])],
      env: { FAUX_BOTS_ENTRY: ${JSON.stringify(piSession ? SKILL_ENTRY : BOARD_ENTRY)} },
    };
  }
};
`,
      "utf8",
    );
  }

  function writeScenario(wsDir: string, key: string, scenario: Record<string, unknown>) {
    const dir = join(wsDir, ".herdr-bots", "faux-scenarios");
    mkdirSync(dir, { recursive: true });
    const logFile = join(logsDir, `${resolve(wsDir).split("/").pop()}-${key}.jsonl`);
    writeFileSync(join(dir, `${key}.json`), `${JSON.stringify({ ...scenario, logFile }, null, 2)}\n`, "utf8");
    return { logFile };
  }

  function readLog(logFile: string): Array<{ event: string; args: string[]; status: number; stderr: string; message?: string }> {
    if (!existsSync(logFile)) return [];
    return readFileSync(logFile, "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try { return JSON.parse(line); } catch { return { event: "raw", line }; }
      });
  }

  function hc(args: string[]) {
    return spawnSync("hc", args, { env, encoding: "utf8", timeout: 10000 });
  }

  function stop(expectFail = false) {
    return cli(["stop", "--home", defaultWs, "--json"], { timeout: 10000, expectFail });
  }

  t.after(async () => {
    const errors: unknown[] = [];
    const step = async (fn: () => void | Promise<void>) => {
      try { await fn(); } catch (error) { errors.push(error); }
    };
    await step(() => {
      const stopped = stop(true);
      assert.equal(stopped.status, 0, stopped.stderr);
    });
    await step(async () => {
      const listing = hc(["ls", "--all", "--json"]);
      assert.equal(listing.status, 0, listing.stderr);
      const ids = records(record(JSON.parse(listing.stdout)).terminals).flatMap(({ address, cwd }) =>
        (cwd === defaultWs || cwd === projWs) && typeof address === "string" && !address.includes("/") ? [address] : []);
      for (const id of ids) hc(["kill", id]);
      for (const id of ids) {
        await waitFor(() => hc(["rm", id]).status === 0 || hc(["get", id, "--json"]).status !== 0, "cleanup " + id, FAUX_WAIT_MS);
      }
    });
    await step(() => {
      const server = hc(["server", "stop", "--json"]);
      assert.equal(server.status, 0, server.stderr);
    });
    await step(() => rmSync(root, { recursive: true, force: true }));
    if (errors.length === 1) throw errors[0];
    if (errors.length) throw new AggregateError(errors, "pi-faux-board teardown failed");
  });

  cli(["setup", "--home", defaultWs, "--with-router", "--with-supervisor", "--ignore-repos", "--json"], { cwd: defaultWs });
  cli(["setup", "--home", projWs, "--with-supervisor", "--ignore-repos", "--json"], { cwd: projWs });
  cli(["init", "triage", "--home", projWs, "--mode", "ro", "--spawn", "false"], { cwd: projWs });
  cli(["init", "research-lead", "--home", defaultWs, "--mode", "rw", "--spawn", "true"], { cwd: defaultWs });
  const rlBotJsonPath = join(defaultWs, ".herdr-bots", "bots", "research-lead", "bot.jsonc");
  writeFileSync(rlBotJsonPath, `${JSON.stringify({
    description: "Per-task web research handler",
    mode: "rw",
    spawn: true,
    taskHandler: { session: "per-task", capabilities: ["web-research", "analysis"] },
  }, null, 2)}\n`, "utf8");

  installFauxAdapter(defaultWs);
  installFauxAdapter(projWs);

  let baseUrl: string;
  let token: string;
  function start() {
    const started = record(JSON.parse(cli(["start", "--home", defaultWs, "--bg", "--json"]).stdout));
    assert.equal(started.running, true);
    assert.equal(started.url, `http://127.0.0.1:${port}`);
    assert.ok(typeof started.openUrl === "string");
    const key = new URL(started.openUrl).searchParams.get("token");
    assert.ok(key);
    baseUrl = started.url;
    token = key;
  }
  start();

  async function api(path: string, options: RequestInit = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        Origin: baseUrl,
        "Content-Type": "application/json",
        ...(options.headers ?? {}),
        // The next Board starts on this worker's port before fetch can retire idle sockets.
        Connection: "close",
      },
    });
    const text = await res.text();
    assert.equal(res.headers.get("connection"), "close", "Board connections must end before the fixture reuses its port");
    let json: unknown = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: res.status, json, text };
  }

  async function readTask(taskId: string) {
    const response = await api(`/api/tasks/${encodeURIComponent(taskId)}`);
    if (response.status === 404) return null;
    assert.equal(response.status, 200, response.text);
    const data = record(response.json);
    return validateTaskRecord("task" in data ? data.task : data);
  }

  const reg = await api("/api/workspaces/register", { method: "POST", body: JSON.stringify({ home: projWs }) });
  assert.equal(reg.status, 200, reg.text);
  return { root, defaultWs, projWs, port, env, start, stop, cli, installFauxAdapter, writeScenario, readLog, hc, api, readTask };
}
