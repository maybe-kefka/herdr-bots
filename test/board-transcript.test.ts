import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createSessionProvider } from "@herdr-bots/board/runner";
import {
  clampTranscriptLimit, TRANSCRIPT_DEFAULT_LIMIT, TRANSCRIPT_MAX_LIMIT,
  parsePiInvocation, resolveRegisteredSessionDir, parsePiTranscript, summarizeToolArguments,
} from "@herdr-bots/bots/observability";
import { readSessionFile, readSessionHead } from "@herdr-bots/bots/workspace";

function line(value: unknown): string {
  return JSON.stringify(value);
}

function message(role: string, content: unknown): string {
  return line({ type: "message", message: { role, content } });
}

function sampleJsonl(): string {
  return [
    line({ type: "session", version: 3, id: "sess-1", timestamp: "2026-01-01T00:00:00.000Z", cwd: "/tmp/project" }),
    line({ type: "model_change", id: "m1", parentId: null, provider: "demo-provider", modelId: "demo-model" }),
    line({ type: "thinking_level_change", id: "t1", parentId: "m1", thinkingLevel: "high" }),
    line({ type: "message", id: "u1", message: { role: "user", content: [{ type: "text", text: "请检查构建" }], timestamp: 1 } }),
    line({
      type: "message", id: "a1", message: {
        role: "assistant", provider: "demo-provider", model: "demo-model", timestamp: 2, durationMs: 1200,
        content: [
          { type: "thinking", thinking: "先看目录" },
          { type: "text", text: "开始执行命令。" },
          { type: "toolCall", id: "call-1", name: "bash", arguments: { command: "ls -la" } },
        ],
        usage: { input: 100, output: 50, cacheRead: 20, totalTokens: 170, cost: { total: 0.0012 } },
      },
    }),
    line({
      type: "message", id: "r1", message: {
        role: "toolResult", toolCallId: "call-1", toolName: "bash", isError: false, durationMs: 300,
        content: [{ type: "text", text: "file-a\nfile-b" }], timestamp: 3,
      },
    }),
    line({
      type: "message", id: "a2", message: {
        role: "assistant", timestamp: 4, content: [
          { type: "toolCall", id: "call-2", name: "read", arguments: { path: "/etc/secret" } },
        ],
        usage: { input: 10, output: 5, cacheRead: 2, totalTokens: 17, cost: { total: 0.0003 } },
      },
    }),
    line({
      type: "message", id: "r2", message: {
        role: "toolResult", toolCallId: "call-2", toolName: "read", isError: true, durationMs: 45,
        content: "ENOENT", timestamp: 5,
      },
    }),
    line({ type: "compaction", id: "c1", summary: "压缩摘要", tokensBefore: 50000, timestamp: "2026-01-01T00:10:00.000Z" }),
    line({ type: "message", id: "sys", message: { role: "system", content: "x".repeat(200000) } }),
    "{broken json",
    "null",
    line({ type: "message", id: "u2", message: { role: "user", content: "继续" } }),
  ].join("\n");
}

test("Pi JSONL parser extracts metadata, pairs tool calls with results and tolerates malformed lines", () => {
  const transcript = parsePiTranscript(sampleJsonl(), { limit: 60 });
  assert.equal(transcript.available, true);
  assert.equal(transcript.cli, "pi");
  assert.equal(transcript.sessionId, "sess-1");
  assert.equal(transcript.model, "demo-model");
  assert.equal(transcript.provider, "demo-provider");
  assert.equal(transcript.thinkingLevel, "high");
  assert.equal(transcript.cwd, "/tmp/project");
  assert.equal(transcript.totals.turns, 2);
  assert.equal(transcript.totals.inputTokens, 110);
  assert.equal(transcript.totals.outputTokens, 55);
  assert.equal(transcript.totals.cacheReadTokens, 22);
  assert.equal(transcript.totals.totalTokens, 187);
  assert.ok(Math.abs(transcript.totals.costUsd - 0.0015) < 1e-9);
  assert.equal(transcript.truncated, true);
  const kinds = transcript.entries.map(entry => entry.kind);
  assert.deepEqual(kinds, ["user", "assistant", "tool", "tool", "compaction", "user", "user", "user", "user"]);
  const assistant = transcript.entries[1];
  assert.equal(assistant.kind, "assistant");
  if (assistant.kind === "assistant") {
    assert.match(assistant.text, /开始执行命令/);
    assert.match(assistant.thinking, /先看目录/);
    assert.equal(assistant.durationMs, 1200);
  }
  const firstTool = transcript.entries[2];
  assert.equal(firstTool.kind, "tool");
  if (firstTool.kind === "tool") {
    assert.equal(firstTool.toolCallId, "call-1");
    assert.equal(firstTool.toolName, "bash");
    assert.equal(firstTool.output, "file-a\nfile-b");
    assert.equal(firstTool.isError, false);
    assert.equal(firstTool.durationMs, 300);
    assert.equal(firstTool.pending, false);
    assert.match(firstTool.argsSummary, /ls -la/);
  }
  const secondTool = transcript.entries[3];
  assert.equal(secondTool.kind, "tool");
  if (secondTool.kind === "tool") {
    assert.equal(secondTool.toolCallId, "call-2");
    assert.equal(secondTool.toolName, "read");
    assert.equal(secondTool.isError, true);
    assert.equal(secondTool.durationMs, 45);
    assert.equal(secondTool.output, "ENOENT");
  }
  const compaction = transcript.entries[4];
  assert.equal(compaction.kind, "compaction");
  if (compaction.kind === "compaction") {
    assert.equal(compaction.tokensBefore, 50000);
    assert.equal(compaction.summary, "压缩摘要");
  }
  assert.deepEqual(transcript.entries.slice(5).map(entry => entry.kind === "user" && entry.source),
    ["system", "unknown", "unknown", "user"]);
});

test("Pi inbound, compaction and malformed records break tool pairing", () => {
  for (const boundary of [message("system", "[TASK] task_id=b"), message("user", "next"),
    line({ type: "compaction", summary: "" }), "{broken", message("unexpected", "unknown")]) {
    const { entries } = parsePiTranscript([
      message("assistant", [{ type: "toolCall", id: "call", name: "bash" }]), boundary,
      line({ type: "message", message: { role: "toolResult", toolCallId: "call", content: "other" } }),
    ].join("\n"));
    assert.equal(entries[0].kind === "tool" && entries[0].pending, true);
    assert.equal(entries[2].kind === "tool" && entries[2].orphan, true);
  }
});

test("Pi keeps a late result unbound when another task reuses a pending call ID", () => {
  const call = line({ type: "message", message: { role: "assistant", content: [{ type: "toolCall", id: "x", name: "read" }] } });
  const { entries } = parsePiTranscript([
    call, line({ type: "message", message: { role: "user", content: "[TASK] task_id=other" } }), call,
    line({ type: "message", message: { role: "toolResult", toolCallId: "x", content: "late" } }),
  ].join("\n"));
  assert.equal(entries[2].kind === "tool" && entries[2].pending, true);
  assert.equal(entries[3].kind === "tool" && entries[3].orphan, true);
});

test("Pi JSONL parser bounds large text, thinking, tool arguments and tool output with truncation flags", () => {
  const huge = "y".repeat(200_000);
  const content = [
    line({ type: "session", version: 3, id: "sess-big", cwd: "/tmp" }),
    line({ type: "message", message: { role: "user", content: huge } }),
    line({
      type: "message", message: {
        role: "assistant",
        content: [
          { type: "thinking", thinking: huge },
          { type: "text", text: huge },
          { type: "toolCall", id: "call-big", name: "bash", arguments: { command: huge } },
        ],
      },
    }),
    line({ type: "message", message: { role: "toolResult", toolCallId: "call-big", toolName: "bash", content: huge } }),
  ].join("\n");
  const transcript = parsePiTranscript(content, { limit: 60 });
  assert.equal(transcript.truncated, true);
  const user = transcript.entries[0];
  assert.equal(user.kind, "user");
  if (user.kind === "user") {
    assert.equal(user.truncated, true);
    assert.ok(user.text.length < 30_000);
    assert.match(user.text, /已截断/);
  }
  const assistant = transcript.entries[1];
  assert.equal(assistant.kind, "assistant");
  if (assistant.kind === "assistant") {
    assert.equal(assistant.truncated, true);
    assert.ok(assistant.text.length < 30_000);
    assert.ok(assistant.thinking.length < 15_000);
  }
  const tool = transcript.entries[2];
  assert.equal(tool.kind, "tool");
  if (tool.kind === "tool") {
    assert.equal(tool.truncated, true);
    assert.ok(tool.arguments.length < 10_000);
    assert.ok(tool.output.length < 20_000);
  }
  const limited = parsePiTranscript(sampleJsonl(), { limit: 2 });
  assert.equal(limited.entries.length, 2);
  assert.equal(limited.truncated, true);
  assert.deepEqual(limited.entries.map(entry => entry.kind), ["user", "user"]);
});

test("transcript limit clamps to 1..200 with default 60 and tool argument summary picks core params", () => {
  assert.equal(clampTranscriptLimit(null), TRANSCRIPT_DEFAULT_LIMIT);
  assert.equal(clampTranscriptLimit("abc"), TRANSCRIPT_DEFAULT_LIMIT);
  assert.equal(clampTranscriptLimit("0"), 1);
  assert.equal(clampTranscriptLimit("9999"), TRANSCRIPT_MAX_LIMIT);
  assert.equal(clampTranscriptLimit("12"), 12);
  assert.equal(summarizeToolArguments("bash", { command: "npm run build\n--silent" }), "npm run build --silent");
  assert.equal(summarizeToolArguments("read", { path: "/tmp/a.md" }), "/tmp/a.md");
  assert.equal(summarizeToolArguments("unknown", { flag: true }), "flag=true");
});

function sessionFixture(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-transcript-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const workspace = join(root, "workspace");
  const sessionDir = join(workspace, ".herdr-bots", "runtime", "sessions", "bot");
  mkdirSync(sessionDir, { recursive: true });
  return { root, workspace, sessionDir };
}

async function workerSession(t: TestContext) {
  const { workspace, sessionDir } = sessionFixture(t);
  const id = randomUUID();
  const dir = join(sessionDir, "task-runs", randomUUID());
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `sample_${id}.jsonl`);
  const terminal = {
    address: "t1", cwd: workspace, createdMs: null, argv: ["pi", "--session-dir", dir, "--session-id", id],
    labels: { kind: "agent", "bots.cli": "pi", "bots.home": workspace, "bots.launch_id": id },
  };
  const context = { workspace, terminal, taskId: "alpha", readHead: readSessionHead };
  function write(...rows: string[]) {
    writeFileSync(path, [
      line({ type: "session", version: 3, id, cwd: workspace }),
      line({ type: "model_change", provider: "demo", modelId: "sample" }),
      line({ type: "thinking_level_change", thinkingLevel: "high" }),
      ...rows,
    ].join("\n") + "\n");
  }
  const adapter = await createSessionProvider().resolve(workspace, "pi");
  assert.ok(adapter);
  return { path, context, write, piObservability: adapter.observer };
}

const task = message("user", [{ type: "text", text: "[TASK] scope=test | task_id=alpha | Inspect" }]);

test("Pi locates and rechecks a worker task after a 45 KiB system message", async t => {
  const { path, context, write, piObservability } = await workerSession(t);
  write(message("system", "x".repeat(45 * 1024)), task, message("assistant", "Inspecting"));
  const location = await piObservability.locateSession(context);
  assert.ok(location);
  assert.equal(location.path, path);
  const file = readSessionFile(location);
  assert.ok(file);
  const transcript = await piObservability.parseSession({ ...context, file, limit: 60 });
  assert.equal(transcript.available, true);
  assert.equal(transcript.entries.at(-1)?.text, "Inspecting");
  const changed = { ...file, head: file.head.replace("task_id=alpha", "task_id=other") };
  const rejected = await piObservability.parseSession({ ...context, file: changed, limit: 60 });
  assert.equal(rejected.available, false);
});

test("Pi uses the first user envelope after system and developer instructions", async t => {
  const { path, context, write, piObservability } = await workerSession(t);
  const system = message("system", "[TASK] task_id=other");
  const developer = message("developer", [{ type: "text", text: "Instructions" }]);
  write(system, developer, task);
  assert.equal((await piObservability.locateSession(context))?.path, path);
  write(system, developer, message("user", "[TASK] task_id=other"), task);
  assert.equal(await piObservability.locateSession(context), null);
});

test("Pi declines incomplete or untrusted worker prefixes even with a later matching task", async t => {
  const { context, write, piObservability } = await workerSession(t);
  for (const row of [
    "{", line({ type: "message" }), message("assistant", "Started"), message("toolResult", "Output"),
    message("unexpected", "Unknown"), message("user", "Hello"), message("user", [{ type: "image" }]),
    message("system", null), message("developer", [{ type: "toolCall" }]),
    line({ type: "compaction" }), line({ type: "session" }), line({ type: "unexpected" }),
  ]) {
    write(message("system", "Instructions"), row, task);
    assert.equal(await piObservability.locateSession(context), null, row);
  }
});

test("Pi requires the complete first user record inside the 128 KiB verification window", async t => {
  const { context, write, piObservability } = await workerSession(t);
  write(message("system", "x".repeat(45 * 1024)), message("user", `[TASK] task_id=alpha | ${"y".repeat(90 * 1024)}`));
  assert.equal(await piObservability.locateSession(context), null);
});

test("Pi invocation parsing unwraps Unix and Windows launch-level env wrappers", () => {
  const envJson = JSON.stringify({ FOO: "bar", PATH: "/usr/bin" });
  const unix = [
    "env", "PATH=/usr/bin", "node", "/opt/herdr-bots/skills/herdr-bots/scripts/bots.mjs",
    "--internal-launch-env", envJson, "pi", "--provider", "demo-provider", "--session-dir", "/tmp/sessions/bot",
  ];
  assert.deepEqual(parsePiInvocation(unix), { isPi: true, sessionDir: "/tmp/sessions/bot", sessionId: null });
  const windowsScript = "Object.assign(process.env, JSON.parse(process.argv[1]));";
  const windows = [
    "node.exe", "-e", windowsScript, "--", JSON.stringify({ FOO: "bar" }),
    "node.exe", "C:\\bots\\scripts\\bots.mjs", "--internal-launch-env", envJson,
    "pi.cmd", "--provider", "demo-provider", "--session-dir", "C:\\sessions\\bot",
  ];
  assert.deepEqual(parsePiInvocation(windows), { isPi: true, sessionDir: "C:\\sessions\\bot", sessionId: null });
  assert.deepEqual(parsePiInvocation(["node", "-e", windowsScript, "--", "{}", "bash", "-lc", "true"]), { isPi: false, sessionDir: null, sessionId: null });
});

test("session dir whitelist requires canonical realpath inside a registered workspace sessions dir", t => {
  const { root, workspace, sessionDir } = sessionFixture(t);
  const invocation = parsePiInvocation(["env", "PATH=/usr/bin", "pi", "--provider", "demo-provider", "--session-dir", sessionDir]);
  assert.deepEqual(invocation, { isPi: true, sessionDir, sessionId: null });
  assert.deepEqual(parsePiInvocation(["node", "/opt/pi/cli.js", "--session-dir=/tmp/x"]), { isPi: true, sessionDir: "/tmp/x", sessionId: null });
  assert.deepEqual(parsePiInvocation(["bash", "-lc", "pi --session-dir /tmp/x"]), { isPi: false, sessionDir: null, sessionId: null });
  assert.equal(parsePiInvocation(["pi", "--session-dir"]).sessionDir, null);

  const resolved = resolveRegisteredSessionDir(sessionDir, workspace);
  assert.ok(resolved);
  assert.equal(resolved?.dir, sessionDir);
  assert.equal(resolveRegisteredSessionDir(root, workspace), null);
  const outside = join(root, "outside");
  mkdirSync(outside);
  const symlink = join(sessionDir, "escape");
  symlinkSync(outside, symlink);
  assert.equal(resolveRegisteredSessionDir(symlink, workspace), null);
  assert.equal(resolveRegisteredSessionDir(join(workspace, ".herdr-bots", "runtime", "sessions", ".."), workspace), null);

  const symlinkWorkspace = join(root, "symlink-workspace");
  mkdirSync(join(symlinkWorkspace, ".herdr-bots", "runtime"), { recursive: true });
  symlinkSync(join(workspace, ".herdr-bots", "runtime", "sessions"), join(symlinkWorkspace, ".herdr-bots", "runtime", "sessions"));
  assert.equal(resolveRegisteredSessionDir(join(symlinkWorkspace, ".herdr-bots", "runtime", "sessions", "bot"), symlinkWorkspace), null);
});
