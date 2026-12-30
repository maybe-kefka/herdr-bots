import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import test, { type TestContext } from "node:test";
import { checkResidentTranscript } from "./support/resident-transcript.ts";
import agy from "../dist/adapters/agy.js";
import { buildAgentHcRunArgs } from "../dist/runner/agent-args.js";
import { buildLaunchPlan, initBot, setupHome } from "../dist/runner/index.js";
import { materializeComposedPrompt } from "../dist/runner/prompt.js";
import { readSessionFile, readSessionHead } from "../dist/workspace/session-file.js";

const created_at = "2026-05-01T02:03:04Z";
const first = { type: "USER_INPUT", step_index: 0, source: "USER_EXPLICIT", created_at, status: "DONE",
  content: "<USER_REQUEST>\n[TASK] task_id=alpha\n</USER_REQUEST>\n<ADDITIONAL_METADATA>private</ADDITIONAL_METADATA>" };

async function fixture(t: TestContext) {
  const workspace = realpathSync(mkdtempSync(join(tmpdir(), "hb-agy-session-")));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  setupHome({ homeDir: workspace });
  initBot("worker", { homeOpts: workspace, callerCwd: workspace });
  const plan = await buildLaunchPlan("worker", { homeOpts: workspace, cwd: workspace, cli: "agy", board: false });
  const { launchId, composedPrompt } = plan.cliCommand;
  assert.ok(composedPrompt);
  const mapping = join(workspace, ".herdr-bots", "runtime", "agy-sessions", launchId);
  assert.equal(existsSync(mapping), false);
  materializeComposedPrompt(composedPrompt);
  const hooksPath = join(dirname(composedPrompt.outputPath), ".agents", "hooks.json");
  const hooks = JSON.parse(readFileSync(hooksPath, "utf8"))["herdr-bots"];
  const args = buildAgentHcRunArgs(plan, { json: true });
  const labels = Object.fromEntries(args.flatMap((v, i) => v === "--label" ? [args[i + 1].split("=")] : []));
  const terminal = { labels, argv: args.slice(args.indexOf("--") + 1), address: "t12", cwd: workspace, createdMs: Date.parse(created_at) + 300 };
  const root = join(workspace, "brain");
  const conversationId = randomUUID();
  const path = join(root, conversationId, ".system_generated", "logs", "transcript.jsonl");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(first) + "\n");
  function hook(overrides: Record<string, unknown> = {}) {
    const payload = { hookEventName: "SessionStart", conversationId, cwd: workspace, transcriptPath: path, ...overrides };
    const handler = payload.hookEventName === "SessionStart" ? hooks.SessionStart[0] : hooks.PreToolUse[0].hooks[0];
    return JSON.parse(execSync(handler.command, { env: { ...process.env, ...plan.childEnvVars }, cwd: workspace,
      input: JSON.stringify(payload), encoding: "utf8", timeout: 5000 }));
  }
  return { context: { workspace, root, terminal, readHead: readSessionHead }, hook, mapping, path, conversationId };
}

test("AGY binds a real launch plan to the hook conversation and rejects a second conversation", async t => {
  const { context, hook, path, mapping, conversationId } = await fixture(t);
  assert.deepEqual(hook(), {});
  assert.equal(existsSync(join(mapping, conversationId)), true);
  assert.equal(agy.observability.matchTerminal(context.terminal), true);
  const located = await agy.observability.locateSession(context);
  assert.equal(located?.path, path);
  assert.ok(located && readSessionFile(located));
  hook({ conversationId: randomUUID(), transcriptPath: undefined });
  assert.equal(await agy.observability.locateSession(context), null);
});

const response = { type: "PLANNER_RESPONSE", source: "MODEL", status: "DONE", created_at, model: "test-model",
  content: "Starting", thinking: "Plan", input_tokens: 10, cache_read_tokens: 33, output_tokens: 4 };
const system = { type: "SYSTEM_MESSAGE", source: "SYSTEM", status: "DONE", created_at, content: "[HARNESS_NUDGE] task_id=beta" };

async function observed(t: TestContext) {
  const { context, hook, path, conversationId } = await fixture(t);
  assert.equal(hook({ hookEventName: "PreToolUse", toolCall: { name: "schedule", args: {} } }).decision, "deny");
  const location = await agy.observability.locateSession(context);
  assert.ok(location);
  const parse = (steps: (string | Record<string, unknown>)[], limit = 60) => {
    writeFileSync(path, [first, ...steps].map((step, step_index) => typeof step === "string" ? step :
      JSON.stringify({ step_index, ...step })).join("\n") + "\n");
    const file = readSessionFile(location);
    assert.ok(file);
    return agy.observability.parseSession({ ...context, file, limit });
  };
  return { conversationId, parse, hook };
}

test("AGY normalizes wrapped requests, planner usage, system boundaries and checkpoints", async t => {
  const { conversationId, parse } = await observed(t);
  const summary = await parse([response, system, { type: "CHECKPOINT", content: "summary", created_at }]);
  assert.equal(summary.available, true);
  assert.equal(summary.cli, "agy");
  assert.equal(summary.sessionId, conversationId);
  assert.equal(summary.model, "test-model");
  assert.deepEqual(summary.totals, { turns: 1, inputTokens: 10, outputTokens: 4, cacheReadTokens: 33, totalTokens: 47, costUsd: 0 });
  assert.deepEqual(summary.entries, [
    { kind: "user", source: "user", text: "[TASK] task_id=alpha", timestamp: created_at },
    { kind: "assistant", text: "Starting", thinking: "Plan", timestamp: created_at, model: "test-model" },
    { kind: "user", source: "system", text: "[HARNESS_NUDGE] task_id=beta", timestamp: created_at },
    { kind: "compaction", summary: "summary", tokensBefore: null, timestamp: created_at },
  ]);
});

const calls = { ...response, tool_calls: [
  { name: "run_command", args: { CommandLine: "npm test" } },
  { name: "view_file", args: { AbsolutePath: "/test/synthetic" } },
] };
const result = { type: "GENERIC", created_at: "2026-05-01T02:03:06Z", source: "MODEL", status: "DONE", content: "ok" };

test("AGY resident steps stop at an unpaired result and resume on a matching system turn", async t => {
  const { context, path, hook } = await fixture(t);
  hook();
  const turn = { ...response, tool_calls: calls.tool_calls.slice(0, 1) };
  const steps = [
    first, { ...turn, content: "First" }, system, { ...response, content: "Private other" },
    { ...first, content: "[TASK_FOLLOWUP] | task=alpha" }, { ...result, content: "Private result" },
    { ...response, content: "Private after late result" },
    { ...system, content: "[HARNESS_NUDGE] task_id=alpha" }, { ...turn, content: "Back" },
    { ...result, content: "Local output" }, { type: "CHECKPOINT" }, { ...response, content: "Private checkpoint" },
  ];
  writeFileSync(path, steps.map((step, step_index) => JSON.stringify({ ...step, step_index })).join("\n") + "\n");
  await checkResidentTranscript(context);
});

test("AGY pairs consecutive tool results in order with duration, status, exit code and bounded output", async t => {
  const { parse } = await observed(t);
  const summary = await parse([calls, { ...result, exit_code: 2, content: "failed" }, { ...result, content: "x".repeat(20000) }]);
  const tools = summary.entries.filter(entry => entry.kind === "tool");
  assert.deepEqual(tools.map(entry => entry.toolName), ["run_command", "view_file"]);
  assert.equal(tools[0].argsSummary, "npm test");
  assert.equal(JSON.parse(tools[0].arguments).CommandLine, "npm test");
  assert.equal(tools[0].durationMs, 2000);
  assert.equal(tools[0].pending, false);
  assert.equal(tools[0].isError, true);
  assert.match(tools[0].output, /exit_code=2/);
  assert.match(tools[0].output, /failed/);
  assert.equal(tools[1].truncated, true);
  assert.ok(tools[1].output.length <= 16000);
  assert.equal(summary.truncated, true);
  const pending = await parse([calls, { ...result, status: "ERROR", error: "oops" }, { ...result, status: "RUNNING" }]);
  const [failed, running] = pending.entries.filter(entry => entry.kind === "tool");
  assert.equal(failed.isError, true);
  assert.match(failed.output, /oops/);
  assert.equal(running.pending, true);
});

test("AGY refuses conflicting hook evidence and rechecks cached ownership before parsing", async t => {
  const { context, hook, path } = await fixture(t);
  const { terminal } = context;
  const { matchTerminal, locateSession, parseSession } = agy.observability;
  assert.equal(await locateSession(context), null, "a nearby file alone proves nothing");
  hook({ conversationId: "../invalid" });
  hook({ parentConversationId: randomUUID() });
  hook({ transcriptPath: join(context.root, randomUUID(), ".system_generated", "logs", "transcript.jsonl") });
  assert.equal(await locateSession(context), null, "the hook's transcript path must agree with the conversation");
  hook();
  const bound = await locateSession(context);
  assert.equal(bound?.path, path);
  assert.ok(bound);
  const file = readSessionFile(bound);
  assert.ok(file);
  for (const patch of [
    { kind: "job" }, { "bots.cli": "pi" }, { "bots.launch_id": randomUUID() }, { "bots.home": context.root },
  ]) {
    assert.equal(await locateSession({ ...context, terminal: { ...terminal, labels: { ...terminal.labels, ...patch } } }), null);
  }
  for (const argv of [["echo", "agy"], ["agy", "--continue"], ["agy", "-c"], ["agy", "--resume=other"]]) {
    assert.equal(matchTerminal({ ...terminal, argv }), false);
  }
  assert.equal(await locateSession({ ...context, terminal: { ...terminal, createdMs: Date.parse(created_at) + 2000 } }), null);
  for (const changed of [{ path: path + ".other" }, { head: "{}" }]) {
    const summary = await parseSession({ ...context, file: { ...file, ...changed }, limit: 60 });
    assert.equal(summary.available, false);
  }
  hook({ conversationId: randomUUID(), transcriptPath: undefined });
  assert.equal((await parseSession({ ...context, file, limit: 60 })).available, false);
});

test("AGY breaks tool association and task attribution at damaged, truncated or conflicting inbound steps", async t => {
  const { parse } = await observed(t);
  const late = { ...result, content: "unrelated result" };
  const inbound = { type: "USER_INPUT", source: "USER_EXPLICIT", status: "DONE", content: "[TASK] task_id=beta" };
  for (const boundary of [
    "{", { ...inbound, source: "MODEL" }, { ...inbound, status: "CANCELED" },
    { ...inbound, truncated_fields: ["content"] }, { ...inbound, content: "<USER_REQUEST>partial" },
    { ...system, source: "MODEL" }, { type: "UNKNOWN" },
  ]) {
    const summary = await parse([calls, boundary, late, response]);
    assert.equal(JSON.stringify(summary).includes(late.content), false);
    assert.ok(summary.entries.some(entry => entry.kind === "user" && (entry.source === "unknown" || entry.truncated)));
  }
  const gap = await parse([calls, { ...late, step_index: 3 }]);
  assert.equal(JSON.stringify(gap).includes(late.content), false);
  assert.ok(gap.entries.some(entry => entry.kind === "user" && entry.source === "unknown"));
  const other = await parse([calls, system, late, response], 2);
  assert.equal(other.truncated, true);
  assert.deepEqual(other.entries.map(entry => entry.kind), ["user", "assistant"]);
  assert.equal(JSON.stringify(other).includes(late.content), false);
});

test("AGY refuses conflicting terminal app and launch environment even when the label matches", async t => {
  const { context, hook } = await fixture(t);
  const { terminal } = context;
  hook();
  for (const changed of [
    { status: { app: "codex" } },
    { argv: ["env", "HERDR_BOTS_HOME=/other", "agy"] },
    { argv: ["env", "AGY_HOOK_LAUNCH_ID=" + randomUUID(), "agy"] },
    { argv: ["node", "-e", "Object.assign(process.env, {})", "--", "{}", "agy"] },
  ]) {
    const located = await agy.observability.locateSession({ ...context, terminal: { ...terminal, ...changed } });
    assert.equal(located, null);
  }
});
