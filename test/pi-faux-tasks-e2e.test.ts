import { taskWorkers, type TaskOwnerRole, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { readAskItem, record, records } from "./support/board-server.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { BOARD_ENTRY, FAUX_DRIVER, hasHc, SKILL_ENTRY, waitFor } from "./support/pi-faux-harness.mjs";

const activeOwner = (task: TaskRecord | null) => (task?.roles ?? []).find((r): r is TaskOwnerRole => r.role === "owner" && r.active) ?? null;

function createIsolatedBoardFauxEnv(t: test.TestContext) {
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

  function cli(args: string[], opts: { cwd?: string; env?: Record<string, string>; expectFail?: boolean; timeout?: number } = {}) {
    const entry = args[0] === "init" ? SKILL_ENTRY : BOARD_ENTRY;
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

  function installFauxAdapter(wsDir: string) {
    writeFileSync(
      join(wsDir, ".herdr-bots", "config.local.jsonc"),
      `${JSON.stringify({ defaults: { launch: { cli: "faux" } } }, null, 2)}\n`,
      "utf8",
    );
    const adapterPath = join(wsDir, ".herdr-bots", "adapters", "faux.mjs");
    mkdirSync(dirname(adapterPath), { recursive: true });
    writeFileSync(
      adapterPath,
      `import { join } from "node:path";
const driver = ${JSON.stringify(FAUX_DRIVER)};
export default {
  name: "faux",
  binary: process.execPath,
  capabilities: [],
  build: ({ home, bot, team, context }) => {
    const key = team ? \`role-\${team.role}\` : bot.name;
    const scenario = join(home, ".herdr-bots", "faux-scenarios", \`\${key}.json\`);
    return {
      args: [driver, scenario, context.promptFiles[0].path],
      env: { FAUX_BOTS_ENTRY: ${JSON.stringify(BOARD_ENTRY)} },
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

  function readLog(logFile: string): Array<{ event: string; args: string[]; status: number; stderr: string }> {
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

  t.after(() => {
    try {
      spawnSync(process.execPath, [BOARD_ENTRY, "stop", "--home", defaultWs, "--json"], { cwd: defaultWs, env, encoding: "utf8", timeout: 10000 });
      const listing = hc(["ls", "--all", "--json"]);
      if (listing.status === 0) {
        for (const terminal of JSON.parse(listing.stdout).terminals) {
          if (![defaultWs, projWs].includes(terminal.cwd) || terminal.address.includes("/")) continue;
          hc(["kill", terminal.address]);
          hc(["rm", terminal.address]);
        }
      }
    } finally {
      hc(["server", "stop", "--json"]);
      rmSync(root, { recursive: true, force: true });
    }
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

  const started = JSON.parse(cli(["start", "--home", defaultWs, "--bg", "--json"], { cwd: defaultWs }).stdout);
  assert.equal(started.running, true);
  assert.ok(started.openUrl);
  const baseUrl: string = started.url;
  const token = new URL(started.openUrl).searchParams.get("token")!;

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

  return { root, defaultWs, projWs, port, env, baseUrl, token, cli, writeScenario, readLog, hc, api, readTask };
}

test("faux task E2E: Router -> cross-workspace handoff -> bound worker -> dual-synced Ask -> done", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async (t) => {
  const fx = createIsolatedBoardFauxEnv(t);
  const reg = await fx.api("/api/workspaces/register", { method: "POST", body: JSON.stringify({ home: fx.projWs }) });
  assert.equal(reg.status, 200, reg.text);

  const handlersRes = JSON.parse(fx.cli(["task", "handlers", "--home", fx.projWs, "--json"], { cwd: fx.projWs }).stdout);
  const [primary, project] = handlersRes.workspaces;
  assert.equal(primary.path, fx.defaultWs, "defaultWorkspace must sort first even when queried from projWs");
  assert.equal(project.path, fx.projWs);
  assert.ok(project.ownHandlers.some((h: { name: string }) => h.name === "supervisor"));
  assert.deepEqual(project.defaultFallbackHandlers, primary.ownHandlers);

  const routerGate = join(fx.root, "router-go.flag");
  const routerLog = fx.writeScenario(fx.defaultWs, "router", {
    responses: [{
      actions: [
        { waitFile: { path: routerGate, timeoutMs: 15000 } },
        { bots: { args: ["task", "handlers", "--home", fx.defaultWs, "--json"], save: "handlers" } },
        { bots: { args: ["task", "handoff", "supervisor", "--workspace", fx.projWs, "--home", fx.defaultWs, "--json"], save: "handoff" } },
      ],
    }],
  });

  const triageLog = fx.writeScenario(fx.projWs, "triage", {
    responses: [{
      actions: [
        { writeFile: { path: "triage-proof.txt", content: "root cause found" } },
        { bots: ["reply", "--result", "triage root cause confirmed", "--file", "triage-proof.txt", "--json"] },
      ],
    }],
  });

  const created = JSON.parse(fx.cli([
    "task", "create", "--home", fx.defaultWs,
    "--title", "E2E handoff to projWs and triage", "--handler", "router", "--workspace", fx.defaultWs,
    "--json",
  ]).stdout);
  const taskId: string = created.task?.id ?? created.id;
  assert.ok(taskId);

  const supLog = fx.writeScenario(fx.projWs, "supervisor", {
    responses: [
      {
        actions: [{
          bots: {
            args: [
              "task", "run", "triage", "--home", fx.projWs, "--cwd", fx.projWs,
              "--task-id", taskId, "--bg", "--async", "--no-board", "--no-repo",
              "--scope", "triage-e2e", "--task", "inspect issue", "--json",
            ],
            save: "worker",
          },
        }],
      },
      {
        actions: [{
          bots: {
            args: [
              "ask", "--home", fx.projWs, "--task-id", taskId,
              "--title", "Approve fix", "--summary", "Triage confirmed root cause",
              "--field", "decision:select:APPROVE,DEFER:APPROVE", "--json",
            ],
            save: "ask",
          },
        }],
      },
      {
        actions: [{
          bots: ["task", "done", "--home", fx.defaultWs, "--task-id", taskId, "--result", "verified via e2e", "--json"],
        }],
      },
    ],
  });

  writeFileSync(routerGate, "go", "utf8");

  await waitFor(async () => {
    const task = await fx.readTask(taskId);
    const owner = activeOwner(task);
    return owner?.name === "supervisor" && owner?.workspace === fx.projWs && task?.ownerEpoch >= 2 ? task : null;
  }, "Router handoff to projWs supervisor");

  const askItem = await waitFor(async () => {
    const r = await fx.api("/api/items");
    const items = records(Array.isArray(r.json) ? r.json : record(r.json).items).map(readAskItem);
    return items.find(it => it.taskId === taskId && it.status === "open") ?? null;
  }, "task-linked Ask created on Board");

  const answerRes = await fx.api("/api/items/submit", {
    method: "POST",
    body: JSON.stringify({ home: askItem.home ?? fx.projWs, id: askItem.id, answers: { decision: "APPROVE" } }),
  });
  assert.equal(answerRes.status, 200, answerRes.text);

  const finalTask = await waitFor(async () => {
    const task = await fx.readTask(taskId);
    return task?.status === "done" ? task : null;
  }, "task completed after Ask reply");

  assert.equal(activeOwner(finalTask)?.name, "supervisor");
  assert.equal(activeOwner(finalTask)?.session, "resident");
  assert.ok(taskWorkers(finalTask).some(w => w.name === "triage"));
  assert.ok(fx.readLog(routerLog.logFile).some((e) => e.event === "botsAction" && e.args[1] === "handoff" && e.status === 0));
  assert.ok(fx.readLog(triageLog.logFile).some((e) => e.event === "botsAction" && e.args[0] === "reply" && e.status === 0));
  await waitFor(
    () => fx.readLog(supLog.logFile).some((e) => e.event === "botsAction" && e.args[1] === "done" && e.status === 0),
    "supervisor done action logged",
    5000,
  );
});

test("faux task E2E edges: direct skip-router, Strategy A handoff guard + --force, worker authz reject, offline owner auto-relaunch", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async (t) => {
  const fx = createIsolatedBoardFauxEnv(t);
  const reg = await fx.api("/api/workspaces/register", { method: "POST", body: JSON.stringify({ home: fx.projWs }) });
  assert.equal(reg.status, 200, reg.text);

  const gateFile = join(fx.root, "release-worker.flag");
  const routerLog = fx.writeScenario(fx.defaultWs, "router", { responses: [{ plain: "should not run" }] });
  fx.writeScenario(fx.defaultWs, "research-lead", { responses: [{ plain: "booted" }] });

  const created = JSON.parse(fx.cli([
    "task", "create", "--home", fx.defaultWs,
    "--title", "Edge-case guard task",
    "--handler", "research-lead",
    "--workspace", fx.defaultWs,
    "--json",
  ]).stdout);
  const taskObj = created.task ?? created;
  const taskId: string = taskObj.id;
  const ownerTerm: string = activeOwner(taskObj)?.terminalId;
  assert.ok(taskId && ownerTerm);
  assert.equal(fx.readLog(routerLog.logFile).length, 0, "Router must not run on direct handler task");

  const workerLog = fx.writeScenario(fx.projWs, "triage", {
    responses: [{
      actions: [
        { writeFile: { path: join(fx.root, "worker-started.flag"), content: "running" } },
        { bots: { args: ["task", "handoff", "supervisor", "--home", fx.defaultWs, "--task-id", taskId, "--workspace", fx.projWs, "--json"], allowFailure: true } },
        { bots: { args: ["task", "done", "--home", fx.defaultWs, "--task-id", taskId, "--result", "illegal close", "--json"], allowFailure: true } },
        { waitFile: { path: gateFile, timeoutMs: 20000 } },
        { bots: ["reply", "--result", "worker finished after force handoff", "--json"] },
      ],
    }],
  });

  const workerLaunch = JSON.parse(fx.cli([
    "task", "run", "triage", "--home", fx.projWs, "--cwd", fx.projWs,
    "--task-id", taskId, "--bg", "--async", "--no-board", "--no-repo",
    "--scope", "edge-worker", "--task", "hold and test authz", "--json",
  ], { cwd: fx.defaultWs, env: { HC_TERMINAL_ID: ownerTerm } }).stdout);
  assert.ok(workerLaunch.target);

  const workerAttempts = await waitFor(() => {
    const entries = fx.readLog(workerLog.logFile).filter((e) => e.event === "botsAction");
    return entries.length >= 2 ? entries : null;
  }, "worker unauthorized handoff + done attempts");
  assert.notEqual(workerAttempts[0].status, 0, "worker handoff must be rejected");
  assert.notEqual(workerAttempts[1].status, 0, "worker done must be rejected");

  const blockedHandoff = fx.cli([
    "task", "handoff", "supervisor", "--home", fx.defaultWs, "--task-id", taskId, "--workspace", fx.projWs, "--json",
  ], { env: { HC_TERMINAL_ID: ownerTerm }, expectFail: true });
  assert.notEqual(blockedHandoff.status, 0, "Strategy A must refuse handoff with running worker");

  const supLog = fx.writeScenario(fx.projWs, "supervisor", {
    responses: [
      { actions: [{ bots: ["task", "reply", "--home", fx.defaultWs, "--task-id", taskId, "--result", "took over", "--json"] }] },
    ],
  });

  const forcedHandoff = JSON.parse(fx.cli([
    "task", "handoff", "supervisor", "--home", fx.defaultWs, "--task-id", taskId, "--workspace", fx.projWs, "--force", "--json",
  ], { env: { HC_TERMINAL_ID: ownerTerm } }).stdout);
  const forcedTask = forcedHandoff.task ?? forcedHandoff;
  const newOwnerTerm: string = activeOwner(forcedTask)?.terminalId;
  assert.ok(newOwnerTerm && newOwnerTerm !== ownerTerm);
  assert.equal(forcedTask.ownerEpoch, 2);

  writeFileSync(gateFile, "go", "utf8");
  await waitFor(() => fx.readLog(workerLog.logFile).some((e) => e.event === "botsAction" && e.args[0] === "reply" && e.status === 0), "old worker finishes");
  await waitFor(() => fx.readLog(supLog.logFile).some((e) => e.event === "botsAction" && e.args[1] === "reply" && e.status === 0), "new owner reply");

  fx.hc(["kill", newOwnerTerm]);
  fx.hc(["rm", newOwnerTerm]);

  fx.writeScenario(fx.projWs, "supervisor", {
    responses: [
      { actions: [{ bots: ["task", "done", "--home", fx.defaultWs, "--task-id", taskId, "--result", "relaunched and closed", "--json"] }] },
    ],
  });

  const followup = JSON.parse(fx.cli([
    "task", "followup", taskId, "--home", fx.defaultWs, "--message", "Owner offline, please finish", "--json",
  ]).stdout);
  const relaunchedTerm = activeOwner(followup.task ?? followup)?.terminalId ?? followup.terminalId;
  assert.ok(relaunchedTerm && relaunchedTerm !== newOwnerTerm);

  const closedTask = await waitFor(async () => {
    const task = await fx.readTask(taskId);
    return task?.status === "done" ? task : null;
  }, "relaunched owner closes task");
  assert.equal(closedTask.status, "done");
});
