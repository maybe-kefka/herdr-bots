import assert from "node:assert/strict";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { bindTaskWorker } from "@herdr-bots/collab/task-workers";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { emptyTranscript } from "@herdr-bots/bots/types";
import { readTask } from "@herdr-bots/collab/storage";
import { readBoardServerInfo } from "@herdr-bots/board/client/discovery";
import { createSessionProvider, initBot } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { attachTestEnv, fixture, onBoardCleanup, request, startController, waitFor } from "./support/board-server.ts";
import { installFakeHc } from "./support/fake-hc.mjs";

test("Board resolves a registered workspace's observable adapter and revalidates location on every read", async t => {
  const { root, home } = fixture(t);
  const workspace = join(root, "other #workspace");
  const adapters = join(workspace, ".herdr-bots", "adapters");
  mkdirSync(adapters, { recursive: true });
  const id = randomUUID();
  const file = join(workspace, "session.jsonl");
  writeFileSync(file, `${id}\nfirst`);
  writeFileSync(join(adapters, "sample.local.mjs"), `
    import { join } from "node:path";
    export default {
      name: "sample", binary: "sample", capabilities: ["session-observability"], build() {},
      observability: {
        matchTerminal: t => t.argv[0] === "sample" && t.status.app === "sample" && t.createdMs === 123,
        async locateSession({workspace, readHead}) { return readHead(workspace, join(workspace, "session.jsonl")); },
        async parseSession({terminal, file, limit}) {
          const [id, text] = file.body.split("\\n");
          if (text === "throw") throw new Error("private details");
          return { ...${JSON.stringify(emptyTranscript({ cli: "sample" }))}, available: id === terminal.labels["bots.launch_id"],
            file, entries: [{kind: "assistant", text, thinking: String(limit), stamp: file.stamp}] };
        }
      }
    };
  `);
  const fake = installFakeHc(root);
  const task = createTaskRecord({
    home, workspace: home, cwd: home, title: "Observe", source: "board",
    owner: { name: "router", workspace: home, session: "per-task", terminalId: "t-owner" },
  });
  bindTaskWorker({
    home, taskId: task.id, name: "helper", workspace, ownerEpoch: 1, reportToTerminalId: "t-owner",
    terminalId: "t-sample", kind: "bot",
  });
  const labels = { kind: "agent", task: task.id, bot: "helper", "bots.home": workspace, "bots.cli": "sample", "bots.launch_id": id };
  fake.update(state => {
    const terminal = { address: "t-sample", state: "live", cwd: home, argv: ["sample"], created_ms: 123, status: { app: "sample" }, labels };
    state.terminals.push(terminal, { ...terminal, address: "t-external", labels: { ...labels, kind: "shell" } },
      { ...terminal, address: "t-missing", labels: { ...labels, "bots.launch_id": "" } },
      { ...terminal, address: "t-wrong", argv: ["bash"] });
  });
  const { info } = await startController(t, { home, hcEnabled: true, env: attachTestEnv(fake), sessionProvider: createSessionProvider() });
  const read = async (address = "t-sample") => {
    const response = await request(info, `/api/terminals/transcript?id=${address}&limit=999`);
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await read()).available, false);
  const change = (action: string) => request(info, `/api/workspaces/${action}`, { method: "POST", body: JSON.stringify({ home: workspace }) });
  assert.equal((await change("register")).status, 200);
  for (const address of ["t-external", "t-missing", "t-wrong"]) assert.deepEqual((await read(address)).entries, []);
  const first = await read();
  assert.equal(first.cli, "sample");
  assert.deepEqual(first.entries, [{ kind: "assistant", text: "first", thinking: "200" }]);
  assert.doesNotMatch(JSON.stringify(first), /session.jsonl|identity|stamp/);
  for (const bad of [`${id}\nthrow`, "wrong\nforeign"]) {
    writeFileSync(file, bad);
    assert.deepEqual((await read()).entries, []);
  }
  writeFileSync(file, `${id}\n${"x".repeat(30_000)}`);
  const large = await read();
  assert.equal(large.truncated, true);
  assert.equal(large.entries[0].text.length, 24_000);
  writeFileSync(file, `${id}\nsecond`);
  assert.equal((await read()).entries[0].text, "second");
  await waitFor(async () => readTask(home, task.id).roles[1].trace, Boolean);
  fake.update(state => { state.terminals = state.terminals.filter(entry => entry.address !== "t-sample"); });
  const replay = await waitFor(() => request(info, `/api/terminals/transcript?id=t-sample&taskId=${task.id}`)
    .then(response => response.json()), result => result.finished);
  assert.equal(replay.entries[0].text, "second");
  renameSync(file, file + ".old");
  writeFileSync(file, `${id}\nreplacement`);
  assert.deepEqual((await read()).entries, []);
  assert.equal((await change("remove")).status, 200);
  renameSync(file + ".old", file);
  assert.deepEqual((await read()).entries, []);
});

test("packaged Board resolves the standalone Pi observer for the packaged launch plan", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake);
  initBot("helper", { homeOpts: home, callerCwd: home, mode: "ro" });
  const bin = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
  const preview = spawnSync(process.execPath, [bin, "resolve", "helper", "--cli", "pi", "--home", home, "--cwd", home,
    "--bg", "--json"], { cwd: home, env, encoding: "utf8", timeout: 10000 });
  assert.equal(preview.status, 0, preview.stderr);
  const { cliCommand, hcCommand } = JSON.parse(preview.stdout);
  const { launchId, sessionsDir } = cliCommand;
  assert.ok(launchId && cliCommand.args.includes(launchId));
  const args: string[] = hcCommand.args;
  const labels = Object.fromEntries(args.filter((_, i) => args[i - 1] === "--label").map(text => text.split("=")));
  fake.update(state => state.terminals.push({ address: "t-preview", cwd: home, state: "live", labels,
    argv: args.slice(args.indexOf("--") + 1) }));
  mkdirSync(sessionsDir, { recursive: true });
  writeFileSync(join(sessionsDir, `session_${launchId}.jsonl`), JSON.stringify({ type: "session", id: launchId, cwd: home }));
  const child = spawn(process.execPath, [join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs"), "start", "--internal-serve", "--home", home, "--port", "0", "--json"],
    { cwd: home, env, stdio: "ignore" });
  onBoardCleanup(t, async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const closed = new Promise<void>(resolve => child.once("close", () => resolve()));
    child.kill("SIGTERM");
    const kill = setTimeout(() => child.kill("SIGKILL"), 3000);
    await closed;
    clearTimeout(kill);
  });
  const info = await waitFor(async () => readBoardServerInfo(home), Boolean);
  assert.ok(info);
  const response = await request(info, "/api/terminals/transcript?id=t-preview");
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.available, true);
  assert.equal(result.sessionId, launchId);
});
