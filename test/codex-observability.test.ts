import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkResidentTranscript } from "./support/resident-transcript.ts";
import codex from "../dist/adapters/codex.js";
import { buildLaunchPlan, initBot, setupHome } from "../dist/runner/index.js";
import { readSessionFile, readSessionHead } from "../dist/workspace/session-file.js";

const observation = codex.observability;

async function launch(t) {
  const workspace = realpathSync(mkdtempSync(join(tmpdir(), "hb-codex-")));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  setupHome({ homeDir: workspace });
  initBot("reader", { homeOpts: workspace, callerCwd: workspace, mode: "ro" });
  const plan = await buildLaunchPlan("reader", {
    cli: "codex", homeOpts: workspace, cwd: workspace, bg: true, board: false,
  });
  const args = plan.hcCommand.args;
  const labels = {};
  for (let i = 0; i < args.indexOf("--"); i++) {
    if (args[i] !== "--label") continue;
    const value = args[++i];
    labels[value.slice(0, value.indexOf("="))] = value.slice(value.indexOf("=") + 1);
  }
  const terminal = {
    address: "t1", argv: args.slice(args.indexOf("--") + 1), labels, status: { app: "codex" },
    cwd: workspace, createdMs: Date.UTC(2026, 0, 1, 0, 0, 5),
  };
  const marker = `<launch_id>${plan.cliCommand.launchId}</launch_id>`;
  const root = join(workspace, "sessions");
  return { workspace, terminal, marker, root, readHead: readSessionHead };
}

test("Codex developer instructions carry the hc launch fingerprint exactly once", async t => {
  const { terminal, marker } = await launch(t);
  const config = terminal.argv.find(value => value.startsWith("developer_instructions="));
  assert.equal(config.split(marker).length, 2);
  assert.ok(codex.capabilities.includes("session-observability"));
  assert.equal(observation.matchTerminal(terminal), true);
  for (const changes of [
    { argv: ["echo", "codex", "-c", config] }, { status: { app: "pi" } }, { createdMs: null },
    { argv: ["codex", config] }, { argv: ["codex", "-c", config.slice(0, -3)] },
    { createdMs: Number.MAX_SAFE_INTEGER },
    { labels: { ...terminal.labels, kind: "shell" } }, { labels: { ...terminal.labels, "bots.cli": "agy" } },
    { labels: { ...terminal.labels, "bots.launch_id": "" } },
    { argv: ["codex", "-c", config.replace(marker, "")] }, { argv: ["codex", "-c", config, "-c", config] },
  ]) assert.equal(observation.matchTerminal({ ...terminal, ...changes }), false);
});

function row(type, payload, timestamp = "2026-01-01T00:00:06Z") {
  return JSON.stringify({ timestamp, type, payload });
}

const item = (type, data, timestamp?) => row("response_item", { type, ...data }, timestamp);
const event = (type, data = {}) => row("event_msg", { type, ...data });
const message = (role, text) => item("message", {
  role, content: [{ type: role === "assistant" ? "output_text" : "input_text", text }],
});

function header({ workspace, marker }) {
  return [
    row("session_meta", { id: "synthetic", cwd: workspace, model_provider: "sample" }),
    event("task_started", { turn_id: "first" }),
    item("message", { role: "developer", content: [
      { type: "input_text", text: "native instructions" },
      { type: "input_text", text: marker + "\nprivate developer instructions" },
    ] }),
  ];
}

function rollout(root, lines, date = "2026/01/01", name = "sample") {
  const dir = join(root, date);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `rollout-${name}.jsonl`);
  writeFileSync(path, lines.join("\n") + "\n");
  return path;
}

test("Codex binds one nearby rollout by cwd and initial developer message, including across midnight", async t => {
  const input = await launch(t);
  const { root, marker, terminal } = input;
  const [meta, start, developer] = header(input);
  for (const lines of [
    [meta, message("user", marker)], [meta, message("user", "prompt"), developer],
    [meta, start, developer, developer], [meta, message("developer", marker + "x")],
    header({ ...input, workspace: root }), header({ ...input, marker: "<launch_id>another</launch_id>" }),
    ["{", meta, developer], [meta, message("assistant", "old"), developer],
  ]) {
    rollout(root, lines);
    assert.equal(await observation.locateSession(input), null);
  }
  rollout(root, header(input), "2025/12/28");
  const path = rollout(root, header(input), "2025/12/31");
  assert.equal(await observation.locateSession({ ...input, workspace: root }), null);
  assert.equal(await observation.locateSession({ ...input, terminal: { ...terminal, cwd: root } }), null);
  const location = await observation.locateSession(input);
  assert.deepEqual(location, { root, path, identity: readSessionHead(root, path).identity });
  rollout(root, header(input), "2026/01/01", "second");
  assert.equal(await observation.locateSession(input), null);
});

async function session(t, rows) {
  const input = await launch(t);
  rollout(input.root, [...header(input), ...rows]);
  const file = readSessionFile(await observation.locateSession(input));
  assert.ok(file);
  return { ...input, file, limit: 60 };
}

test("Codex resident steps stop at a late output from a different inbound turn", async t => {
  const input = await session(t, [
    message("user", "[TASK] task_id=alpha"), message("assistant", "First"),
    item("function_call", { call_id: "old", name: "read", arguments: "{}" }),
    event("system_message", { message: "[HARNESS_NUDGE] task_id=beta" }),
    message("assistant", "Private other"), message("user", "[TASK_FOLLOWUP] | task=alpha"),
    item("function_call_output", { call_id: "old", output: "Private result" }),
    message("assistant", "Private after late result"),
    event("system_message", { message: "[HARNESS_NUDGE] task_id=alpha" }), message("assistant", "Back"),
    item("function_call", { call_id: "new", name: "read", arguments: "{}" }),
    item("function_call_output", { call_id: "new", output: "Local output" }),
    event("context_compacted"), message("assistant", "Private after checkpoint"),
  ]);
  await checkResidentTranscript(input);
});

test("Codex reads messages once, counts native turns and cumulative tokens, and revalidates cached headers", async t => {
  const task = "[TASK] task_id=alpha";
  const usage = { input_tokens: 12, cached_input_tokens: 4, output_tokens: 5, total_tokens: 17 };
  const input = await session(t, [
    row("turn_context", { turn_id: "first", model: "demo", effort: "high" }),
    message("user", task),
    event("item_completed", { item: { type: "UserMessage", content: [{ type: "text", text: task }] } }),
    event("item_completed", { item: { type: "Reasoning", summary_text: ["think"] } }),
    item("reasoning", { summary: [{ type: "summary_text", text: "think" }], encrypted_content: "opaque" }),
    event("item_completed", { item: { type: "AgentMessage", content: [{ type: "Text", text: "answer" }] } }),
    message("assistant", "answer"),
    row("token_usage_record", { thread_token_usage: usage }),
    event("token_count", { info: { total_token_usage: usage } }),
    event("task_complete", { turn_id: "first", last_agent_message: "answer", duration_ms: 80 }),
    event("task_started", { turn_id: "second" }),
    event("user_message", { message: "follow up" }),
    event("agent_message", { message: "reply" }),
  ]);
  const transcript = await observation.parseSession(input);
  assert.equal(transcript.available, true);
  assert.equal(transcript.cli, "codex");
  assert.equal(transcript.cwd, input.workspace);
  assert.equal(transcript.sessionId, "synthetic");
  assert.equal(transcript.model, "demo");
  assert.equal(transcript.provider, "sample");
  assert.equal(transcript.thinkingLevel, "high");
  assert.deepEqual(transcript.totals, {
    turns: 2, inputTokens: 12, cacheReadTokens: 4, outputTokens: 5, totalTokens: 17, costUsd: 0,
  });
  assert.deepEqual(transcript.entries.map(e => [e.kind, e.text || e.thinking]), [
    ["user", task], ["assistant", "think"], ["assistant", "answer"], ["user", "follow up"], ["assistant", "reply"],
  ]);
  assert.doesNotMatch(JSON.stringify(transcript), /opaque|developer instructions|launch_id/);
  const { file, marker } = input;
  for (const change of [
    { head: file.head.replace(marker, "changed") }, { root: input.workspace }, { path: join(input.root, "stray") },
  ]) {
    const denied = await observation.parseSession({ ...input, file: { ...file, ...change } });
    assert.equal(denied.available, false);
    assert.deepEqual(denied.entries, []);
  }
});

test("Codex pairs function and custom tool results within a turn and bounds the returned window", async t => {
  const input = await session(t, [
    message("user", "[TASK] task_id=alpha"),
    item("function_call", { call_id: "a", name: "exec_command", arguments: '{"cmd":"run"}' }),
    item("custom_tool_call", { call_id: "b", name: "apply_patch", input: "change" }),
    item("function_call_output", { call_id: "a", output: "Process exited with code 1\nOutput:\nfailed" }, "2026-01-01T00:00:07Z"),
    item("custom_tool_call_output", { call_id: "b", output: JSON.stringify({
      output: "done", metadata: { exit_code: 0, duration_seconds: 0.4 },
    }) }),
    item("function_call", { call_id: "late", name: "read", arguments: "x".repeat(9000) }),
    event("system_message", { message: "[HARNESS_NUDGE] task_id=beta" }),
    item("function_call_output", { call_id: "late", output: "unrelated" }),
    item("function_call", { call_id: "c", name: "read", arguments: "{}" }),
    item("function_call_output", { call_id: "c", output: "y".repeat(17000) }),
  ]);
  const { entries, truncated } = await observation.parseSession(input);
  assert.equal(truncated, true);
  assert.deepEqual(entries.map(e => e.kind), ["user", "tool", "tool", "tool", "user", "user", "tool"]);
  const [, run, patch, pending, boundary, orphan, read] = entries;
  assert.equal(orphan.source, "unknown");
  assert.equal(run.argsSummary, "run");
  assert.equal(run.isError, true);
  assert.equal(run.durationMs, 1000);
  assert.match(run.output, /failed/);
  assert.equal(patch.arguments, "change");
  assert.equal(patch.pending, false);
  assert.equal(patch.durationMs, 400);
  assert.equal(patch.output, "done");
  assert.equal(pending.pending, true);
  assert.ok(pending.truncated && pending.arguments.length <= 8000);
  assert.equal(boundary.source, "system");
  assert.ok(read.truncated && read.output.length <= 16000);
  assert.doesNotMatch(JSON.stringify(entries), /unrelated/);
  const tail = await observation.parseSession({ ...input, limit: 2 });
  assert.deepEqual(tail.entries, entries.slice(-2));
  assert.equal(tail.truncated, true);
});

test("Codex tool results distinguish missing and null exit codes from a nonzero exit", async t => {
  const input = await session(t, [
    message("user", "Check outputs"),
    ...[undefined, null, 0, 7].flatMap((exit_code, index) => {
      const call_id = `call-${index}`;
      return [
        item("function_call", { call_id, name: "exec_command", arguments: "{}" }),
        item("function_call_output", { call_id, output: JSON.stringify({ output: "done", metadata: { exit_code } }) }),
      ];
    }),
  ]);
  const { entries } = await observation.parseSession(input);
  assert.deepEqual(entries.filter(entry => entry.kind === "tool").map(entry => entry.isError), [false, false, false, true]);
});

test("Codex closes task attribution at broken input, compaction and turns with missing inbound records", async t => {
  const call = item("function_call", { call_id: "late", name: "read", arguments: "{}" });
  const result = item("function_call_output", { call_id: "late", output: "private" });
  const prompt = message("user", "[TASK] task_id=alpha");
  const input = await session(t, []);
  const parse = rows => observation.parseSession({
    ...input, file: { ...input.file, truncated: true, body: rows.join("\n") },
  });
  for (const boundary of [
    "{", event("task_started", { turn_id: "other" }), event("turn_aborted"), event("user_message"),
    item("message", { role: "user", content: [{ type: "input_text", text: "[TASK] task_id=alpha" }, {}] }),
    row("turn_context", { turn_id: "other" }), row("unknown_inbound", {}),
    row("compacted", { message: "summary" }), event("context_compacted"),
  ]) {
    const transcript = await parse([row("turn_context", { turn_id: "one" }), prompt, call, boundary, result, message("assistant", "later")]);
    assert.equal(transcript.truncated, true);
    const [, tool, stop, later] = transcript.entries;
    assert.equal(tool.pending, true, boundary);
    assert.equal(tool.output, "");
    assert.ok(stop.kind === "compaction" || (stop.kind === "user" && stop.source === "unknown"), boundary);
    assert.equal(later.text, "later");
  }
  const tail = await parse([result, message("assistant", "after gap")]);
  assert.deepEqual(tail.entries.map(e => e.kind), ["assistant"]);
  const long = await parse([message("user", "x".repeat(25000)), item("reasoning", { summary: ["y".repeat(13000)] })]);
  assert.ok(long.entries[0].truncated && long.entries[0].text.length <= 24000);
  assert.ok(long.entries[1].truncated && long.entries[1].thinking.length <= 12000);
});

test("Codex rejects appended sessions and ambiguous or mismatched tool results", async t => {
  const input = await session(t, [message("user", "[TASK] task_id=alpha")]);
  const parseTail = rows => observation.parseSession({
    ...input, file: { ...input.file, truncated: true, body: rows.join("\n") },
  });
  const other = await parseTail([row("session_meta", { id: "other" }), message("assistant", "private")]);
  assert.equal(other.available, false);
  const call = item("function_call", { name: "run", call_id: "x", arguments: "{}" });
  const wrongType = item("custom_tool_call_output", { call_id: "x", output: "private" });
  const result = item("function_call_output", { call_id: "x", output: "private" });
  for (const lines of [[call, wrongType], [call, call, result], [call, message("user", "[TASK] task_id=other"), call, result]]) {
    const transcript = await parseTail(lines);
    assert.doesNotMatch(JSON.stringify(transcript), /private/);
  }
});

test("Codex lookup rejects an incomplete candidate scan and reads only the selected date window", async t => {
  const input = await launch(t);
  const path = rollout(input.root, header(input));
  rollout(input.root, header(input), "2025/11/01");
  const reads = [];
  const readHead = (root, file) => {
    reads.push(file);
    return readSessionHead(root, file);
  };
  const found = await observation.locateSession({ ...input, readHead });
  assert.equal(found.path, path);
  assert.deepEqual(reads, [path]);
  for (let i = 0; i < 256; i++) rollout(input.root, [], "2026/01/01", String(i));
  reads.length = 0;
  assert.equal(await observation.locateSession({ ...input, readHead }), null);
  assert.ok(reads.length <= 256);
});
