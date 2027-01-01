import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { openSse, request, waitFor } from "./support/board-server.ts";
import { installFakeHc } from "./support/fake-hc.mjs";

const skill = ".agents/skills/herdr-bots";
const botsEntry = `${skill}/scripts/bots.mjs`;
const boardEntry = `${skill}/scripts/board.mjs`;

function copiedProject(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-setup-skill-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = join(root, "host project");
  const user = join(root, "user");
  mkdirSync(user);
  cpSync(join(import.meta.dirname, "../skills/herdr-bots"), join(cwd, skill), { recursive: true });
  const checkDependencies = () => {
    const files = readdirSync(cwd, { recursive: true, withFileTypes: true });
    assert.ok(!files.some(file => file.name === "node_modules"), "the copied project must stay dependency-free");
  };
  checkDependencies();
  const manifest = JSON.stringify({ name: "host", private: true, scripts: { check: "node --version" } });
  const lock = JSON.stringify({ name: "host", lockfileVersion: 3 });
  writeFileSync(join(cwd, "package.json"), manifest);
  writeFileSync(join(cwd, "package-lock.json"), lock);
  const env: NodeJS.ProcessEnv = {
    HOME: user, USERPROFILE: user, BOTS_BOARD_PORT: "0",
    PATH: [dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter),
  };
  function run(entry: string, ...args: string[]) {
    return spawnSync(process.execPath, [entry, ...args], { cwd, env, encoding: "utf8", timeout: 15_000 });
  }
  function json(entry: string, ...args: string[]) {
    const result = run(entry, ...args);
    assert.equal(result.status, 0, `${entry} ${args.join(" ")}\n${result.error ?? result.stderr}\n${result.stdout}`);
    return JSON.parse(result.stdout);
  }
  function checkHost() {
    assert.equal(readFileSync(join(cwd, "package.json"), "utf8"), manifest);
    assert.equal(readFileSync(join(cwd, "package-lock.json"), "utf8"), lock);
    assert.deepEqual(readdirSync(cwd).sort(), [".agents", ".herdr-bots", "package-lock.json", "package.json"]);
    checkDependencies();
  }
  return { root, cwd, env, run, json, checkHost };
}

test("copied bots runs setup, doctor, resolve, ls, skills, tools and exec offline and rejects Board commands", t => {
  const { root, cwd, env, run, json, checkHost } = copiedProject(t);
  const bin = join(root, "bin");
  mkdirSync(bin);
  // Doctor looks up both commands. A failed hc version probe keeps exec on the local runner.
  for (const name of ["hc", "pi"]) {
    if (process.platform === "win32") writeFileSync(join(bin, `${name}.cmd`), "@exit /b 1\r\n");
    else writeFileSync(join(bin, name), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  }
  env.PATH = [bin, env.PATH].join(delimiter);
  const bots = (...args: string[]) => json(botsEntry, ...args, "--json");
  const setup = bots("setup", "--with-implementer");
  assert.equal(setup.home, cwd);
  assert.equal(setup.createdImplementer, true);
  assert.equal(bots("doctor").ok, true);
  const plan = bots("resolve", "implementer");
  assert.equal(plan.cwd, cwd);
  assert.equal(plan.sessionProfile.cli, "pi");
  assert.equal(existsSync(plan.sessionRulesPath), false);
  assert.deepEqual(bots("ls").map(({ name }: { name: string }) => name), ["implementer"]);
  const skills = bots("skills", "ls", "--bot", "implementer");
  assert.ok(skills.some(({ name }: { name: string }) => name === "bots-cli"));
  const tools = join(cwd, ".herdr-bots/bots/implementer/tools");
  mkdirSync(tools, { recursive: true });
  writeFileSync(join(tools, "location.mjs"), `export default {
    description: "Report working directory", inputSchema: { type: "object" }, run: () => process.cwd(),
  };`);
  assert.equal(bots("tools", "run", "location", "--bot", "implementer").data, cwd);
  for (const command of ["board", "task", "ask", "inbox", "artifact"]) {
    const rejected = run(botsEntry, command);
    assert.equal(rejected.status, 1, command);
    assert.match(rejected.stderr, new RegExp(`(?:unknown command|too many arguments).*${command}`));
  }
  env.PATH = bin;
  const job = json(botsEntry, "exec", "--wait", "--timeout", "10", "--json", "--", process.execPath, "-p", "'copied job'");
  assert.equal(job.exitCode, 0);
  assert.match(job.logTail, /copied job/);
  assert.equal(existsSync(join(cwd, ".herdr-bots/runtime/board")), false);
  checkHost();
});

function boardProject(t: TestContext) {
  const { root, cwd, env, json, checkHost } = copiedProject(t);
  const fake = installFakeHc(root);
  Object.assign(env, fake.env(env), { FAKE_HC_RUN_SKIP_EXEC: "1" });
  const board = (...args: string[]) => json(boardEntry, ...args, "--json");
  const setup = board("setup", "--with-router");
  assert.equal(setup.home, cwd);
  assert.equal(setup.createdRouter, true);
  return { cwd, env, board, checkHost, serverFile: join(cwd, ".herdr-bots/runtime/board/server.json") };
}

test("copied Board links a local task, artifact and Ask through inbox ls, show and reply offline", t => {
  const { board, env, serverFile, checkHost } = boardProject(t);
  const task = board("task", "create", "--handler", "router", "--title", "Review documentation");
  assert.equal(board("task", "ls")[0].id, task.id);
  const owner = task.roles.find(({ role }: { role: string }) => role === "owner");
  assert.ok(owner?.terminalId, JSON.stringify(task.timeline));
  Object.assign(env, { HC_TERMINAL_ID: owner.terminalId, BOTS_CURRENT_BOT: "router", BOTS_TASK_ID: task.id });

  const artifact = board("artifact", "add", "https://example.org", "--name", "docs");
  assert.equal(artifact.boardRunning, false);
  assert.match(artifact.id, /^art-/);
  assert.equal(artifact.name, "docs");
  assert.deepEqual(artifact.assetScope, { kind: "task", taskId: task.id });
  const listed = board("artifact", "ls")[0];
  assert.equal(listed.id, artifact.id);
  assert.equal(listed.name, "docs");
  assert.deepEqual(listed.assetScope, artifact.assetScope);
  const ask = board("ask", "--title", "Approve?", "--field", "note:text:Note", "--artifact", artifact.id);
  assert.equal(ask.boardRunning, false);
  assert.equal(ask.url, null);
  assert.equal(ask.item.taskId, task.id);
  assert.equal(board("task", "show").status, "waiting");
  assert.equal(board("inbox", "ls")[0].id, ask.id);
  const open = board("inbox", "show", ask.id);
  assert.equal(open.status, "open");
  assert.deepEqual(open.artifacts, [artifact.id]);
  const reply = board("inbox", "reply", ask.id, "--answer", "note=approved", "--no-send");
  assert.equal(reply.status, "answered");
  assert.deepEqual(reply.answers, { note: "approved" });
  const updated = board("task", "show");
  assert.ok(updated.timeline.some((event: { itemId?: string; status?: string }) =>
    event.itemId === ask.id && event.status === "answered"));
  assert.equal(existsSync(serverFile), false);
  checkHost();
});

test("copied Board serves health, REST and live SSE updates on an isolated loopback port", async t => {
  const { board, cwd, env, serverFile, checkHost } = boardProject(t);
  const child = spawn(process.execPath, [boardEntry, "start", "--host", "127.0.0.1", "--port", "0", "--json"], {
    cwd, env, stdio: ["ignore", "pipe", "pipe"], timeout: 30_000,
  });
  const closed = once(child, "close");
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", chunk => { stdout += chunk; });
  child.stderr.on("data", chunk => { stderr += chunk; });
  try {
    await waitFor(async () => stdout, output => output.endsWith("}\n") || child.exitCode !== null, 10_000);
    assert.ok(stdout, stderr);
    const report = JSON.parse(stdout);
    assert.equal(report.started, true);
    assert.equal(report.pid, child.pid);
    assert.ok(report.port > 0 && report.port !== 4317);
    assert.equal(report.url, `http://127.0.0.1:${report.port}`);
    env.BOTS_BOARD_PORT = String(report.port);
    const health = await fetch(`${report.url}/api/health`, { signal: AbortSignal.timeout(5000) });
    assert.equal(health.status, 200);
    const data = await health.json();
    assert.equal(data.ok, true);
    assert.equal(data.pid, child.pid);
    assert.equal(data.home, cwd);
    assert.equal(data.protocolMajor, 2);
    assert.deepEqual(data.capabilities, ["rest", "sse", "web", "scoped-assets"]);

    const token = new URL(report.openUrl).searchParams.get("token");
    assert.ok(token);
    const info = { url: report.url, token };
    const sse = await openSse(info, "/api/events");
    try {
      assert.equal(sse.response.status, 200);
      assert.match(sse.response.headers.get("content-type") ?? "", /text\/event-stream/);
      await sse.nextEvent("ready");
      const ask = board("ask", "--title", "Review online", "--field", "note:text:Note");
      assert.equal(ask.boardRunning, true);
      assert.equal(ask.url, `${report.openUrl}#item=${ask.id}`);
      const itemUpdate = (status: string) => sse.nextEvent("items", frame => {
        const { reason, items } = JSON.parse(frame.data);
        return reason === "update" && items.some((item: { id: string; status: string }) =>
          item.id === ask.id && item.status === status);
      });
      await itemUpdate("open");
      const submitted = await request(info, "/api/items/submit", {
        method: "POST", signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ home: cwd, id: ask.id, answers: { note: "online answer" }, noSend: true }),
      });
      assert.equal(submitted.status, 200);
      assert.equal((await submitted.json()).saved, true);
      await itemUpdate("answered");
      const saved = board("inbox", "show", ask.id);
      assert.equal(saved.status, "answered");
      assert.deepEqual(saved.answers, { note: "online answer" });
    } finally {
      sse.close();
    }
  } finally {
    child.kill("SIGTERM");
    const force = setTimeout(() => child.kill("SIGKILL"), 5000);
    const [code] = await closed.finally(() => clearTimeout(force));
    assert.equal(code, 0, stderr);
  }
  assert.equal(existsSync(serverFile), false);
  checkHost();
});
