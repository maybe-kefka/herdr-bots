import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createSessionProvider } from "@herdr-bots/board/runner";
import { TranscriptStore } from "@herdr-bots/collab/transcript";
import { runtimeEntries, runtimeEntriesFor, withRuntimeEntries } from "@herdr-bots/board/config";
import { emptyTranscript, readSessionFile, readSessionHead } from "@herdr-bots/bots/observability";

function session(t, subdir = "helper") {
  const workspace = realpathSync(mkdtempSync(join(tmpdir(), "hb-pi-")));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const dir = join(workspace, ".herdr-bots", "runtime", "sessions", subdir);
  mkdirSync(dir, { recursive: true });
  const id = randomUUID();
  const path = join(dir, `sample_${id}.jsonl`);
  const terminal = {
    address: "t1", cwd: workspace, createdMs: null, argv: ["pi", "--session-dir", dir, "--session-id", id],
    labels: { kind: "agent", "bots.cli": "pi", "bots.home": workspace, "bots.launch_id": id, bot: "helper", task: "alpha" },
  };
  function write(...messages) {
    const rows = [
      { type: "session", version: 3, id, cwd: workspace },
      ...messages.map(([role, content]) => ({ type: "message", message: { role, content } })),
    ];
    writeFileSync(path, rows.map(row => JSON.stringify(row)).join("\n") + "\n");
  }
  return { workspace, terminal, write };
}

const bundled = runtimeEntriesFor(join(import.meta.dirname, "../../../skills/herdr-bots/scripts/board.mjs"));
const inbound = ["user", [{ type: "text", text: "[TASK] scope=test | task_id=alpha | Inspect" }]];

for (const [mode, entries] of [["compiled", runtimeEntries()], ["bundled", bundled]]) {
  test(`${mode} Pi verifies the first user envelope at lookup and again on read`, async t => {
    const { workspace, terminal, write } = session(t, join("helper", "task-runs", randomUUID()));
    const botsEntry = join(workspace, "local launcher.mjs");
    const { observer } = await withRuntimeEntries({ ...entries, botsEntry }, () => createSessionProvider().resolve(workspace, "pi"));
    terminal.argv.unshift(process.execPath, botsEntry, "--internal-launch-env", "{}");
    assert.equal(observer.matchTerminal(terminal), true);
    const input = { workspace, terminal, taskId: "alpha", readHead: readSessionHead };
    write(["system", "[TASK] task_id=other"], ["developer", "Instructions"], inbound, ["assistant", "Alpha"]);
    const location = await observer.locateSession(input);
    assert.ok(location);
    const file = readSessionFile(location);
    assert.ok(file);
    assert.equal((await observer.parseSession({ ...input, file, limit: 60 })).available, true);
    for (const head of [file.head.replace("task_id=alpha", "task_id=other"), "{broken"]) {
      const changed = await observer.parseSession({ ...input, file: { ...file, head }, limit: 60 });
      assert.equal(changed.available, false);
    }
    for (const first of [["user", "[TASK] task_id=other"], ["user", "Hello"], ["assistant", "Started"]]) {
      write(first, inbound);
      assert.equal(await observer.locateSession(input), null);
    }
  });
}

test("Pi team sessions require the complete team, run and role path and labels", async t => {
  const team = { team: "crew", run: "run-1", role: "lead" };
  const dir = join("teams", team.team, team.run, team.role);
  const { workspace, terminal, write } = session(t, dir);
  write(inbound);
  const { observer } = await createSessionProvider().resolve(workspace, "pi");
  const input = { workspace, terminal, taskId: "alpha", readHead: readSessionHead };
  Object.assign(terminal.labels, team);
  assert.ok(await observer.locateSession(input));
  for (const key of Object.keys(team)) {
    terminal.labels[key] = "other";
    assert.equal(await observer.locateSession(input), null, key);
    terminal.labels[key] = team[key];
  }
  const nested = session(t, join(dir, "extra"));
  nested.write(inbound);
  Object.assign(nested.terminal.labels, team);
  assert.equal(await observer.locateSession({ ...input, workspace: nested.workspace, terminal: nested.terminal }), null);
});

test("Pi bot task directories require a UUID v4 run even if the first envelope matches", async t => {
  const { workspace, terminal, write } = session(t, join("helper", "task-runs", "11111111-1111-1111-8111-111111111111"));
  write(inbound);
  const { observer } = await createSessionProvider().resolve(workspace, "pi");
  const input = { workspace, terminal, readHead: readSessionHead };
  const location = await observer.locateSession(input);
  assert.ok(location);
  assert.equal(await observer.locateSession({ ...input, taskId: "alpha" }), null);
  const file = readSessionFile(location);
  assert.ok(file);
  assert.equal((await observer.parseSession({ ...input, file, taskId: "alpha", limit: 60 })).available, false);
});

test("shared Pi history is visible in the drawer and filtered for residents, but unavailable to dedicated tasks", async t => {
  const { workspace, terminal, write } = session(t);
  write(["user", "[TASK] task_id=alpha | Inspect"], ["assistant", "Alpha"],
    ["user", "[TASK] task_id=beta | Inspect"], ["assistant", "Beta"]);
  const store = new TranscriptStore(createSessionProvider());
  const input = { terminal, workspaces: [workspace], limit: 60 };
  const role = { id: "owner", role: "owner", name: "helper", terminalId: "t1", workspace, session: "resident", epoch: 1 };
  const task = { id: "alpha", roles: [role], timeline: [] };
  const drawer = await store.terminal(input);
  assert.deepEqual(drawer.entries.filter(entry => entry.kind === "assistant").map(entry => entry.text), ["Alpha", "Beta"]);
  const resident = await store.task({ ...input, role, task, revision: null });
  assert.deepEqual(resident.entries.map(entry => entry.text), ["Alpha"]);
  const worker = { id: "worker", role: "worker", terminalId: "t1" };
  const result = await store.task({ ...input, role: worker, task: { ...task, roles: [worker] }, revision: null });
  assert.equal(result.available, false);
  assert.deepEqual(result.entries, []);
});

test("workspace Pi overrides keep their own observer and the provider's read root", async t => {
  const { workspace, terminal } = session(t);
  const adapters = join(workspace, ".herdr-bots", "adapters");
  mkdirSync(adapters);
  writeFileSync(join(workspace, "custom.log"), "Workspace step");
  writeFileSync(join(adapters, "pi.mjs"), 'throw new Error("shadowed adapter");');
  writeFileSync(join(adapters, "pi.local.mjs"), `
    import { join } from "node:path";
    export default {
      name: "pi", binary: "custom", capabilities: ["session-observability"], build() {},
      observability: {
        matchTerminal: terminal => terminal.argv[0] === "custom",
        locateSession: ({ workspace, readHead }) => readHead(workspace, join(workspace, "custom.log")),
        parseSession: ({ file }) => ({ ...${JSON.stringify(emptyTranscript({ cli: "pi" }))},
          available: true, entries: [{ kind: "assistant", text: file.body, thinking: "" }] }),
      },
    };
  `);
  terminal.argv = ["custom"];
  const role = { id: "worker", role: "worker", terminalId: "t1" };
  const input = { terminal, workspaces: [workspace], limit: 60, task: { id: "alpha", roles: [role] }, role, revision: null };
  const provider = createSessionProvider();
  assert.equal((await provider.resolve(workspace, "pi")).allowedRoot, workspace);
  const result = await new TranscriptStore(provider).task(input);
  assert.deepEqual(result.entries.map(entry => entry.text), ["Workspace step"]);
  const restricted = new TranscriptStore(createSessionProvider({ pi: adapters }));
  assert.equal((await restricted.task(input)).available, false);
});
