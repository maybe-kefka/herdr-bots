import assert from "node:assert/strict";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { bindTaskWorker } from "@herdr-bots/collab/task-workers";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { waitForTerminalDelivery } from "@herdr-bots/hc/delivery";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { inferHcErrorKind } from "@herdr-bots/hc/cli";
import { type CliResult, confirmedCollab, queuedCollabId } from "./support/collab.ts";
import { installFakeHc } from "./support/fake-hc.mjs";

const CLI = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
const BOARD = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/board.mjs");
const WATCHER = join(PACKAGE_ROOT, "assets", "dispatch-watcher.mjs");

type FakeTerminal = {
  address: string;
  name?: string;
  parent?: string | null;
  state?: string;
  draftFile?: string;
  status?: { state?: string };
  labels?: Record<string, string>;
};

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-collab-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fake = installFakeHc(root);
  function seed(terminals: FakeTerminal[]) {
    fake.writeState({
      seq: 9000,
      terminals: terminals.map(terminal => ({
        cols: 80, rows: 24, state: "live", labels: {}, ...terminal,
      })),
    });
    fake.clearLogs();
  }
  function env(base: Record<string, string> = {}) {
    const clean: NodeJS.ProcessEnv = { ...process.env };
    for (const key of Object.keys(clean)) {
      if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key) || key.startsWith("FAKE_HC_")) delete clean[key];
    }
    return fake.env({ ...clean, TMPDIR: root, TEMP: root, TMP: root, ...base });
  }
  function run(args: string[], options: { env?: NodeJS.ProcessEnv; input?: string; cwd?: string } = {}) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: options.cwd ?? root,
      env: options.env ?? env({ HC_TERMINAL_ID: "t1" }),
      encoding: "utf8",
      input: options.input,
      timeout: 20000,
    });
  }
  function runAsync(args: string[], options: { env?: NodeJS.ProcessEnv; cwd?: string } = {}) {
    return new Promise<CliResult>(resolvePromise => {
      const child = spawn(process.execPath, [CLI, ...args], {
        cwd: options.cwd ?? root,
        env: options.env ?? env({ HC_TERMINAL_ID: "t1" }),
      });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", chunk => { stdout += String(chunk); });
      child.stderr.on("data", chunk => { stderr += String(chunk); });
      child.on("close", code => resolvePromise({ status: code, stdout, stderr }));
    });
  }
  function json(result: ReturnType<typeof run>) {
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return JSON.parse(result.stdout) as Record<string, unknown>;
  }
  // Isolate standalone hc receipts and label locks without creating a workspace in cwd.
  const standaloneHome = join(root, `herdr-bots-deliveries-${process.getuid?.() ?? "user"}`);
  function confirm(result: CliResult) {
    return confirmedCollab(standaloneHome, result);
  }
  function labels(address: string) {
    const state = fake.readState() as { terminals: Array<{ address: string; labels?: Record<string, string> }> };
    return state.terminals.find(terminal => terminal.address === address)?.labels ?? {};
  }
  function delivered() {
    return fake.logs().filter((entry: { cmd: string }) => entry.cmd === "send-delivered") as Array<{ target: string; text: string }>;
  }
  function mutations() {
    return fake.logs()
      .filter((entry: { cmd: string; fake?: boolean }) => entry.fake !== true && (entry.cmd === "kill" || entry.cmd === "rm"))
      .map((entry: { cmd: string; id: string }) => `${entry.cmd}:${entry.id}`);
  }
  return { root, standaloneHome, fake, seed, env, run, runAsync, json, confirm, labels, delivered, mutations };
}

function baseReplyTerminals(): FakeTerminal[] {
  return [
    { address: "t1", name: "self", labels: { owner: "t2", scope: "s1", run: "r1", role: "developer", "bots.inbox_seq": "2" } },
    { address: "t2", name: "leader", labels: { role: "leader", scope: "s1", run: "r1" } },
    { address: "t5", name: "dead", state: "finished", labels: { owner: "t1" } },
    { address: "t6", name: "peer", labels: { role: "reviewer", scope: "s1", run: "r1" } },
  ];
}

test("queued reply and handoff acknowledge only the submitted inbox after the draft clears", t => {
  const { root, fake, seed, run, json, confirm, labels, delivered } = fixture(t);
  const draftFile = join(root, "draft");
  for (const [args, state, message] of [
    [["reply", "--blocked", "wait"], "blocked", "[BLOCKED] scope=s1 | wait"],
    [["send", "leader", "next", "--handoff"], "sent", "[HANDOFF] scope=s1 | next"],
  ] as const) {
    writeFileSync(draftFile, "typing");
    seed(baseReplyTerminals().map(term => term.address === "t2" ? { ...term, draftFile } : term));
    const result = run([...args, "--json"]);
    queuedCollabId(json(result));
    assert.equal(labels("t1")["bots.progress_seq"], undefined);
    assert.equal(labels("t1")["bots.state"], undefined);
    assert.equal(labels("t2")["bots.inbox_seq"], undefined);
    assert.deepEqual(delivered(), []);
    fake.update(data => { data.terminals[0].labels["bots.inbox_seq"] = "3"; });
    rmSync(draftFile);
    const confirmation = confirm(result);
    assert.equal(confirmation.progressSeq, 2);
    assert.equal(confirmation.targetInboxSeq, 1);
    assert.equal(labels("t1")["bots.progress_seq"], "2");
    assert.equal(labels("t1")["bots.inbox_seq"], "3");
    assert.equal(labels("t1")["bots.state"], state);
    assert.equal(labels("t2")["bots.inbox_seq"], "1");
    assert.deepEqual(delivered().map(entry => [entry.target, entry.text]), [["t2", message]]);
  }
});

test("bots reply wraps RESULT/BLOCKED envelopes, mentions files and advances labels", t => {
  const { root, seed, run, confirm, labels, delivered, env } = fixture(t);
  seed(baseReplyTerminals());
  const { receipt, progressSeq, targetInboxSeq } = confirm(run(["reply", "--result", "done here", "--file", "a.md", "--file", "sub/b.md", "--json"]));
  assert.equal(receipt.ok, true);
  assert.equal(receipt.kind, "result");
  assert.equal(receipt.from, "t1");
  assert.equal(receipt.to, "t2");
  assert.equal(receipt.scope, "s1");
  assert.deepEqual(receipt.files, [join(root, "a.md"), join(root, "sub/b.md")]);
  assert.equal(progressSeq, 2);
  assert.equal(targetInboxSeq, 1);
  const message = delivered().at(-1)!.text;
  assert.match(message, /^\[RESULT\] scope=s1 \| done here \| ref=.*a\.md \| ref=.*b\.md$/);
  assert.ok((receipt.files as string[]).every(file => message.includes(`ref=${file}`)));
  assert.equal(labels("t1")["bots.progress_seq"], "2");
  assert.equal(labels("t1")["bots.state"], "replied");
  assert.equal(labels("t2")["bots.inbox_seq"], "1");

  const blocked = confirm(run(["reply", "--blocked", "--stdin", "--json"], { env: env({ HC_TERMINAL_ID: "t1" }), input: "line one\nline two\n" }));
  assert.equal(blocked.receipt.kind, "blocked");
  assert.equal(blocked.targetInboxSeq, 2);
  assert.equal(labels("t1")["bots.state"], "blocked");
  assert.equal(labels("t2")["bots.inbox_seq"], "2");
  assert.equal(delivered().at(-1)!.text, "[BLOCKED] scope=s1 | line one\nline two");

  const positional = confirm(run(["reply", "positional blocked", "--blocked", "--json"]));
  assert.equal(positional.receipt.kind, "blocked");
  assert.match(delivered().at(-1)!.text, /^\[BLOCKED\] scope=s1 \| positional blocked$/);
  const blockedFlag = confirm(run(["reply", "--blocked", "flag value", "--json"]));
  assert.equal(blockedFlag.receipt.kind, "blocked");
  assert.equal(delivered().at(-1)!.text, "[BLOCKED] scope=s1 | flag value");
  const replyDash = confirm(run(["reply", "- leading note", "--json"]));
  assert.equal(replyDash.receipt.kind, "result");
  assert.equal(delivered().at(-1)!.text, "[RESULT] scope=s1 | - leading note");
});

test("bots reply resolves target/scope precedence and rejects invalid targets or bodies", t => {
  const { root, seed, run, confirm, labels, delivered } = fixture(t);
  seed([
    { address: "t1", name: "self", labels: { owner: "t2", reply_to: "t6", scope: "s1" } },
    { address: "t2", name: "leader", labels: { role: "leader", scope: "s1", run: "r1" } },
    { address: "t5", name: "dead", state: "finished", labels: { owner: "t1" } },
    { address: "t6", name: "peer", labels: { role: "reviewer", scope: "s1", run: "r1" } },
  ]);
  const { receipt: viaLabel } = confirm(run(["reply", "--result", "via reply_to", "--json"]));
  assert.equal(viaLabel.to, "t6");
  assert.equal(viaLabel.scope, "s1");
  assert.match(delivered().at(-1)!.text, /^\[RESULT\] scope=s1 \| via reply_to$/);
  const { receipt: viaTo } = confirm(run(["reply", "--result", "via to", "--to", "t2", "--scope", "override", "--json"]));
  assert.equal(viaTo.to, "t2");
  assert.equal(viaTo.scope, "override");

  seed([
    { address: "t1", name: "self", labels: { owner: "t2" } },
    { address: "t2", name: "leader", labels: { role: "leader" } },
  ]);
  const lockHash = createHash("sha256").update("inbox:t2").digest("hex").slice(0, 20);
  const lock = join(root, `herdr-bots-locks-${process.getuid?.() ?? "user"}`, lockHash);
  mkdirSync(lock, { recursive: true });
  const bare = run(["reply", "--result", "bare", "--json"]);
  rmSync(lock, { recursive: true });
  const { receipt: noScope, targetInboxSeq } = confirm(bare);
  assert.equal(noScope.status, "queued");
  assert.equal(targetInboxSeq, 1);
  assert.equal(labels("t2")["bots.inbox_seq"], "1");
  assert.equal(noScope.to, "t2");
  assert.equal(noScope.scope, null);
  assert.equal(delivered().at(-1)!.text, "[RESULT] bare");

  seed(baseReplyTerminals());
  assert.deepEqual(delivered(), []);
  const failures: Array<[string[], RegExp]> = [
    [["reply", "--result", "x", "--blocked", "y"], /either --result or --blocked/i],
    [["reply", "--result", "   "], /cannot be empty/i],
    [["reply", "--result", "x", "--stdin"], /provide the message once/i],
    [["reply", "pos", "--result", "x"], /provide the message once/i],
    [["reply", "--result", "x", "--to", "t1"], /self/i],
    [["reply", "--result", "x", "--to", "machine/t9"], /remote/i],
    [["reply", "--result", "x", "--to", "t5"], /not live/i],
    [["reply", "--result", "x", "--to", "t999"], /not found/i],
  ];
  for (const [args, pattern] of failures) {
    const result = run(args);
    assert.notEqual(result.status, 0, args.join(" "));
    assert.match(result.stderr, pattern, `${args.join(" ")}\n${result.stderr}`);
  }
  assert.deepEqual(delivered(), [], "invalid replies must not deliver");
  assert.equal(labels("t1")["bots.progress_seq"], undefined);
  assert.equal(labels("t2")["bots.inbox_seq"], undefined);

  seed([{ address: "t1", name: "self", labels: { scope: "s1" } }]);
  const noTarget = run(["reply", "--result", "x"]);
  assert.notEqual(noTarget.status, 0);
  assert.match(noTarget.stderr, /No reply target/i);
});

test("the delivery holder rejects a canonical reply address that now resolves to another terminal", t => {
  const { standaloneHome, seed, run, delivered, labels } = fixture(t);
  seed([
    { address: "t1", labels: { owner: "leader", "bots.inbox_seq": "1" } },
    { address: "t9", name: "t2" },
    { address: "t2", name: "leader" },
  ]);
  const reply = run(["reply", "private report", "--json"]);
  if (reply.status === 0) {
    const receipt = JSON.parse(reply.stdout);
    assert.equal(receipt.to, "t2");
    const final = waitForTerminalDelivery(standaloneHome, queuedCollabId(receipt), 15000);
    assert.equal(final.status, "fatal");
    assert.equal(final.target, "t2");
    assert.match(final.error, /address changed/i);
  } else {
    assert.match(reply.stderr, /address changed/i);
  }
  assert.deepEqual(delivered(), []);
  assert.equal(labels("t1")["bots.progress_seq"], undefined);
  assert.equal(labels("t2")["bots.inbox_seq"], undefined);
  assert.equal(labels("t9")["bots.inbox_seq"], undefined);
});

test("bots reply serializes concurrent target inbox increments and sender progress", async t => {
  const { root, seed, runAsync, labels, env, delivered, confirm } = fixture(t);
  const draftFile = join(root, "draft");
  writeFileSync(draftFile, "typing");
  seed([
    { address: "t1", name: "parent", draftFile, labels: { role: "leader", run: "r1", "bots.inbox_seq": "2" } },
    { address: "t10", name: "child-a", labels: { owner: "t1", scope: "a", "bots.inbox_seq": "1" } },
    { address: "t11", name: "child-b", labels: { owner: "t1", scope: "b", "bots.inbox_seq": "1" } },
  ]);
  const [a, b] = await Promise.all([
    runAsync(["reply", "--result", "from a", "--json"], { env: env({ HC_TERMINAL_ID: "t10" }) }),
    runAsync(["reply", "--result", "from b", "--json"], { env: env({ HC_TERMINAL_ID: "t11" }) }),
  ]);
  rmSync(draftFile);
  const reports = [confirm(a), confirm(b)];
  assert.ok(reports.every(report => report.receipt.status === "queued" && report.progressSeq === 1));
  assert.deepEqual(reports.map(report => report.targetInboxSeq).sort(), [3, 4]);
  assert.deepEqual(delivered().map(entry => entry.text).sort(), ["[RESULT] scope=a | from a", "[RESULT] scope=b | from b"]);
  assert.equal(labels("t1")["bots.inbox_seq"], "4");
  assert.equal(labels("t10")["bots.progress_seq"], "1");
  assert.equal(labels("t10")["bots.state"], "replied");
  assert.equal(labels("t11")["bots.progress_seq"], "1");
  assert.equal(labels("t11")["bots.state"], "replied");
});

test("bots reply and send keep delivered receipts when label sync fails", t => {
  const { root, seed, run, confirm, labels, delivered, env } = fixture(t);
  const draftFile = join(root, "draft");
  seed(baseReplyTerminals().map(term => term.address === "t2" ? { ...term, draftFile } : term));
  const reply = run(["reply", "--result", "delivered despite labels", "--json"], {
    env: env({ HC_TERMINAL_ID: "t1", FAKE_HC_LABEL_FAIL: "1" }),
  });
  const replyReceipt = confirm(reply);
  assert.equal(replyReceipt.receipt.to, "t2");
  assert.equal(replyReceipt.progressSeq, 2);
  assert.equal(replyReceipt.targetInboxSeq, 1);
  assert.match(replyReceipt.warnings, /delivered.*failed/i);
  assert.equal(delivered().at(-1)!.text, "[RESULT] scope=s1 | delivered despite labels");
  assert.equal(labels("t1")["bots.progress_seq"], undefined);
  assert.equal(labels("t2")["bots.inbox_seq"], undefined);

  writeFileSync(draftFile, "typing");
  const sent = run(["send", "t2", "send after labels", "--json"], {
    env: env({ HC_TERMINAL_ID: "t1", FAKE_HC_LABEL_FAIL: "1" }),
  });
  rmSync(draftFile);
  const sendReceipt = confirm(sent);
  assert.equal(sendReceipt.receipt.status, "queued");
  assert.equal(sendReceipt.progressSeq, 2);
  assert.equal(sendReceipt.targetInboxSeq, 1);
  assert.match(sendReceipt.warnings, /delivered.*failed/i);
  assert.equal(delivered().at(-1)!.text, "send after labels");
  assert.equal(labels("t1")["bots.progress_seq"], undefined);
  assert.equal(labels("t2")["bots.inbox_seq"], undefined);
});

test("bots send resolves exact address, role, scope/name inside the collaboration boundary", t => {
  const { seed, run, confirm, labels, delivered } = fixture(t);
  seed([
    { address: "t1", name: "self", labels: { owner: "t2", run: "r1", scope: "s1", role: "developer", "bots.inbox_seq": "3" } },
    { address: "t2", name: "leader", labels: { role: "leader", run: "r1" } },
    { address: "t3", name: "rev-a", labels: { role: "reviewer", run: "r1", scope: "review-a" } },
    { address: "t4", name: "rev-b", labels: { role: "reviewer", run: "r1", scope: "review-b" } },
    { address: "t5", name: "dev-peer", labels: { role: "developer", run: "r1", scope: "peer-scope" } },
    { address: "t6", name: "stranger", labels: { role: "qa", run: "r9", scope: "other" } },
    { address: "t7", name: "named-peer", labels: { run: "r1", scope: "another-scope" } },
    { address: "t8", name: "board", labels: { kind: "board" } },
    { address: "t9", name: "finished-child", state: "finished", labels: { owner: "t1", scope: "s1" } },
  ]);
  const { receipt: exact, progressSeq, targetInboxSeq } = confirm(run(["send", "t2", "hello", "--json"]));
  assert.equal(exact.to, "t2");
  assert.equal(exact.kind, "message");
  assert.equal(exact.message, "hello");
  assert.equal(progressSeq, 3);
  assert.equal(targetInboxSeq, 1);
  assert.equal(labels("t2")["bots.inbox_seq"], "1");
  assert.equal(labels("t1")["bots.state"], "sent");
  assert.equal(labels("t1")["bots.progress_seq"], "3");
  assert.equal(delivered().at(-1)!.text, "hello");

  const { receipt: role } = confirm(run(["send", "developer", "peer body", "--handoff", "--scope", "x", "--file", "f.md", "--json"]));
  assert.equal(role.to, "t5");
  assert.equal(role.kind, "handoff");
  assert.match(String(role.message), /^\[HANDOFF\] scope=x \| peer body \| ref=.*f\.md$/);
  assert.equal(labels("t5")["bots.inbox_seq"], "1");

  const { receipt: name } = confirm(run(["send", "peer-scope", "to scope", "--json"]));
  assert.equal(name.to, "t5");
  assert.equal(name.message, "to scope");
  const { receipt: named } = confirm(run(["send", "named-peer", "by name", "--json"]));
  assert.equal(named.to, "t7");
  assert.equal(named.message, "by name");

  const { receipt: clean } = confirm(run(["send", "t2", "clean", "--file", "g.md", "--json"]));
  assert.match(String(clean.message), /^clean \| ref=.*g\.md$/);
  assert.doesNotMatch(String(clean.message), /scope=/);

  const { receipt: option } = confirm(run(["send", "t2", "--message", "option body", "--handoff", "--json"]));
  assert.match(String(option.message), /^\[HANDOFF\] scope=s1 \| option body$/);
  const { receipt: dash } = confirm(run(["send", "t2", "--message", "- item from markdown", "--json"]));
  assert.equal(dash.message, "- item from markdown");
  assert.equal(delivered().at(-1)!.text, "- item from markdown");
  const { receipt: positionalDash } = confirm(run(["send", "t2", "- positional item", "--json"]));
  assert.equal(positionalDash.message, "- positional item");
  assert.equal(delivered().at(-1)!.text, "- positional item");
  const { receipt: stdin } = confirm(run(["send", "t2", "--stdin", "--json"], { input: "multi\nline\n" }));
  assert.equal(stdin.message, "multi\nline");

  const failures: Array<[string[], RegExp]> = [
    [["send", "reviewer", "hi"], /Ambiguous target "reviewer" matches multiple live terminals: t3 \(rev-a, scope=review-a\), t4 \(rev-b, scope=review-b\)/],
    [["send", "t6", "hi"], /Permission denied/],
    [["send", "other", "hi"], /Permission denied/],
    [["send", "qa", "hi"], /Permission denied/],
    [["send", "t9", "hi"], /not live/i],
    [["send", "t999", "hi"], /No local terminal matches/i],
    [["send", "t1", "hi"], /self/i],
    [["send", "machine/t1", "hi"], /remote/i],
    [["send", "t8", "hi"], /Permission denied/],
    [["send", "board", "hi"], /Permission denied/],
    [["send", "t2", "x", "--message", "y"], /provide the message once/i],
    [["send", "t2", "x", "--stdin"], /provide the message once/i],
    [["send", "t2", "  "], /cannot be empty/i],
  ];
  const before = delivered();
  const senderLabels = labels("t1");
  const targetLabels = labels("t2");
  for (const [args, pattern] of failures) {
    const result = run(args);
    assert.notEqual(result.status, 0, args.join(" "));
    assert.match(result.stderr, pattern, `${args.join(" ")}\n${result.stderr}`);
  }
  assert.deepEqual(delivered(), before);
  assert.deepEqual(labels("t1"), senderLabels);
  assert.deepEqual(labels("t2"), targetLabels);
});

test("bots send allows same-run mesh, top-level direct children and skips unmanaged progress", t => {
  const { seed, run, confirm, labels, delivered, env } = fixture(t);
  seed([
    { address: "t1", name: "self", labels: { owner: "t2", run: "r1", role: "developer" } },
    { address: "t2", name: "leader", labels: { role: "leader", run: "r1" } },
    { address: "t3", name: "mesh-a", labels: { owner: "t2", run: "r1", role: "reviewer" } },
    { address: "t4", name: "mesh-b", labels: { owner: "t2", run: "r1", role: "reviewer" } },
    { address: "t20", name: "user-shell" },
    { address: "t21", name: "child-owner", labels: { owner: "t20" } },
    { address: "t22", name: "child-parent", parent: "t20" },
    { address: "t23", name: "unrelated", labels: { owner: "t99" } },
  ]);
  // Same run mesh sibling is reachable by exact address and share-run role is ambiguous only among live peers.
  const { receipt: mesh } = confirm(run(["send", "t4", "mesh note", "--json"]));
  assert.equal(mesh.to, "t4");
  assert.equal(labels("t4")["bots.inbox_seq"], "1");

  const childOwner = confirm(run(["send", "t21", "child owner", "--json"], { env: env({ HC_TERMINAL_ID: "t20" }) }));
  assert.equal(childOwner.receipt.to, "t21");
  assert.equal(childOwner.progressSeq, null);
  assert.equal(labels("t20")["bots.progress_seq"], undefined);
  const { receipt: childParent } = confirm(run(["send", "t22", "child parent", "--json"], { env: env({ HC_TERMINAL_ID: "t20" }) }));
  assert.equal(childParent.to, "t22");
  const forbidden = run(["send", "t23", "no", "--json"], { env: env({ HC_TERMINAL_ID: "t20" }) });
  assert.notEqual(forbidden.status, 0);
  assert.match(forbidden.stderr, /Permission denied/);
  assert.equal(delivered().filter(entry => entry.target === "t23").length, 0);
});

test("Board rejects reports, messages and cleanup targeting its service terminal", t => {
  const { root, seed, env, delivered, mutations } = fixture(t);
  seed([
    { address: "t1", name: "worker", labels: { owner: "t2" } },
    { address: "t2", name: "starter" },
    { address: "t3", name: "board", labels: { kind: "board", owner: "t1" } },
  ]);
  const task = createTaskRecord({
    home: root, workspace: root, cwd: root, title: "Guard service", source: "cli",
    owner: { name: "starter", workspace: root, session: "per-task", terminalId: "t2" },
  });
  bindTaskWorker({
    home: root, taskId: task.id, ownerEpoch: task.ownerEpoch, kind: "bot", name: "worker",
    workspace: root, terminalId: "t1", reportToTerminalId: "t2",
  });
  const options = {
    cwd: root, encoding: "utf8" as const, timeout: 10000,
    env: env({ HC_TERMINAL_ID: "t1", HERDR_BOTS_HOME: root, BOTS_TASK_ID: task.id }),
  };
  for (const args of [["reply", "--result", "x", "--to", "t3"], ["close", "t3"]]) {
    const result = spawnSync(process.execPath, [BOARD, ...args], options);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Refusing to (reply to|close) board terminal/);
  }
  const runner = import.meta.resolve("@herdr-bots/board/runner");
  for (const target of ["t3", "board"]) {
    const send = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import { executeSend } from ${JSON.stringify(runner)};
      executeSend({ target: process.argv[1], message: "hi" });
    `, target], options);
    assert.equal(send.status, 1);
    assert.match(send.stderr, /Refusing to send to board terminal/);
  }
  assert.deepEqual(delivered(), []);
  assert.deepEqual(mutations(), []);
});

test("bots close guards protected and unrelated terminals and reports partial failures", t => {
  const { seed, run, json, mutations } = fixture(t);
  seed([
    { address: "t0", name: "owner", labels: { role: "leader", run: "r1" } },
    { address: "t1", name: "self", parent: "t0", labels: { owner: "t0", run: "r1", role: "leader" } },
    { address: "tU", name: "unrelated", labels: { owner: "tZ", run: "r9" } },
    { address: "tF", name: "finished-child", state: "finished", labels: { owner: "t1", scope: "scope-fin" } },
    { address: "tA", name: "live-child", labels: { owner: "t1", parent: "t1", scope: "scope-live" } },
    { address: "tS", name: "sibling", labels: { owner: "t0", run: "r1" } },
  ]);
  const guarded = run(["close", "tU", "t1", "t0", "machine/t2", "--json"]);
  assert.equal(guarded.status, 1);
  const guardedResults = JSON.parse(guarded.stdout) as Array<Record<string, unknown>>;
  assert.equal(guardedResults.length, 4);
  assert.ok(guardedResults.every(entry => entry.ok === false && entry.stage === "guard"));
  assert.match(String(guardedResults[0].error), /Permission denied/);
  assert.match(String(guardedResults[1].error), /current terminal/i);
  assert.match(String(guardedResults[2].error), /ancestor|owner/i);
  assert.match(String(guardedResults[3].error), /remote/i);
  assert.deepEqual(mutations(), []);

  const partial = run(["close", "tF", "tU", "--json"]);
  assert.equal(partial.status, 1);
  const partialResults = JSON.parse(partial.stdout) as Array<Record<string, unknown>>;
  assert.equal(partialResults[0].ok, true);
  assert.equal(partialResults[0].operation, "rm");
  assert.equal(partialResults[1].ok, false);
  assert.deepEqual(mutations(), ["rm:tF"]);

  const byName = run(["close", "scope-live", "--json"]);
  assert.equal(byName.status, 0, byName.stderr);
  assert.deepEqual(mutations(), ["rm:tF", "kill:tA", "rm:tA"]);

  const sibling = json(run(["close", "tS", "--json"]));
  assert.ok(Array.isArray(sibling));
  assert.equal(sibling.length, 1);
});

test("bots close protects active descendants, closes --tree bottom-up and handles races", t => {
  const { seed, run, fake, mutations, env } = fixture(t);
  const tree: FakeTerminal[] = [
    { address: "t1", name: "self", labels: { run: "r1", role: "leader" } },
    { address: "tA", name: "parent", parent: "t1", labels: { owner: "t1" } },
    { address: "tA1", name: "child-one", parent: "tA", labels: { owner: "tA" } },
    { address: "tA2", name: "child-two", parent: "tA", labels: { owner: "tA" } },
    { address: "tA1a", name: "grandchild", parent: "tA1", labels: { owner: "tA1" } },
    { address: "tRace", name: "race", labels: { owner: "t1" } },
    { address: "tEnd", name: "kill-race", labels: { owner: "t1" } },
    { address: "tOther", name: "keep", labels: { owner: "tZ" } },
  ];
  seed(tree);
  const blocked = run(["close", "tA", "--json"]);
  assert.equal(blocked.status, 1);
  const blockedResults = JSON.parse(blocked.stdout) as Array<Record<string, unknown>>;
  assert.equal(blockedResults[0].stage, "guard");
  assert.match(String(blockedResults[0].error), /active descendant|--tree/i);
  assert.deepEqual(mutations(), []);

  const both = run(["close", "tA", "tA1", "tA2", "tA1a", "--json"]);
  assert.equal(both.status, 0, both.stderr);
  assert.deepEqual(mutations(), [
    "kill:tA1a", "rm:tA1a", "kill:tA1", "rm:tA1", "kill:tA2", "rm:tA2", "kill:tA", "rm:tA",
  ]);

  seed(tree);
  const treeClose = run(["close", "tA", "--tree", "--json"]);
  assert.equal(treeClose.status, 0, treeClose.stderr);
  const treeResults = JSON.parse(treeClose.stdout) as Array<Record<string, unknown>>;
  assert.equal(treeResults.length, 4);
  assert.deepEqual(mutations().slice(-2), ["kill:tA", "rm:tA"]);
  assert.ok(mutations().indexOf("rm:tA1a") < mutations().indexOf("kill:tA1"));
  assert.equal((fake.readState() as { terminals: unknown[] }).terminals.some((entry: { address: string }) => ["tA", "tA1", "tA2", "tA1a"].includes(entry.address)), false);

  const shapes: Array<[string, Record<string, string>]> = [
    ["kind", {}],
    ["data-kind", { FAKE_HC_ERROR_DATA_KIND: "1" }],
    ["text", { FAKE_HC_ERROR_TEXT: "1" }],
  ];
  for (const [label, shape] of shapes) {
    seed([
      { address: "t1", name: "self", labels: { run: "r1", role: "leader" } },
      { address: "tRace", name: "race", labels: { owner: "t1" } },
    ]);
    const raced = run(["close", "tRace", "--json"], {
      env: env({ HC_TERMINAL_ID: "t1", FAKE_HC_RM_LIVE_ADDRESS: "tRace", ...shape }),
    });
    assert.equal(raced.status, 0, `${label}: ${raced.stderr || raced.stdout}`);
    const rms = fake.logs().filter((entry: { cmd: string; id?: string }) => entry.cmd === "rm" && entry.id === "tRace");
    assert.equal(rms.length, 2, label);

    seed([
      { address: "t1", name: "self", labels: { run: "r1", role: "leader" } },
      { address: "tEnd", name: "kill-race", labels: { owner: "t1" } },
    ]);
    const ended = run(["close", "tEnd", "--json"], {
      env: env({ HC_TERMINAL_ID: "t1", FAKE_HC_KILL_FINISHED: "1", ...shape }),
    });
    assert.equal(ended.status, 0, `${label}: ${ended.stderr || ended.stdout}`);
    assert.deepEqual(mutations(), ["kill:tEnd", "rm:tEnd"], label);
  }
});

test("bots close reports ambiguity/missing items and restricts same-run cleanup to the leader", t => {
  const { seed, run, env } = fixture(t);
  seed([
    { address: "t1", name: "dev", labels: { run: "r1", role: "developer" } },
    { address: "t2", name: "peer", labels: { run: "r1", role: "reviewer" } },
    { address: "t3", name: "dup-a", labels: { run: "r1", role: "reviewer" } },
    { address: "t4", name: "dup-b", labels: { run: "r1", role: "reviewer" } },
    { address: "tD1", name: "name-one", labels: { owner: "t1", scope: "dup-scope" } },
    { address: "tD2", name: "name-two", labels: { owner: "t1", scope: "dup-scope" } },
  ]);
  const devClose = run(["close", "t2", "--json"]);
  assert.equal(devClose.status, 1);
  assert.match(devClose.stdout, /Permission denied/);

  const leaderClose = run(["close", "t2", "--json"], { env: env({ HC_TERMINAL_ID: "t1" }) });
  assert.equal(leaderClose.status, 1);
  // The leader role is required for same-run non-descendant cleanup.
  seed([
    { address: "t1", name: "leader", labels: { run: "r1", role: "leader" } },
    { address: "t2", name: "peer", labels: { owner: "t0", run: "r1", role: "reviewer" } },
  ]);
  const leaderOk = run(["close", "t2", "--json"], { env: env({ HC_TERMINAL_ID: "t1" }) });
  assert.equal(leaderOk.status, 0, leaderOk.stderr);

  seed([
    { address: "t1", name: "self", labels: { role: "leader", run: "r1" } },
    { address: "tD1", name: "name-one", labels: { owner: "t1", scope: "dup-scope" } },
    { address: "tD2", name: "name-two", labels: { owner: "t1", scope: "dup-scope" } },
  ]);
  const ambiguous = run(["close", "dup-scope", "--json"]);
  assert.equal(ambiguous.status, 1);
  const ambiguousResults = JSON.parse(ambiguous.stdout) as Array<Record<string, unknown>>;
  assert.equal(ambiguousResults[0].stage, "resolve");
  assert.match(String(ambiguousResults[0].error), /Ambiguous target/);
  assert.match(String(ambiguousResults[0].error), /tD1/);
  assert.match(String(ambiguousResults[0].error), /tD2/);

  const missing = run(["close", "nope", "tD1", "--json"]);
  assert.equal(missing.status, 1);
  const missingResults = JSON.parse(missing.stdout) as Array<Record<string, unknown>>;
  assert.equal(missingResults[0].stage, "resolve");
  assert.match(String(missingResults[0].error), /not found/i);
  assert.equal(missingResults[1].ok, true);

  seed([
    { address: "t1", name: "self", labels: { role: "leader", run: "r1" } },
    { address: "tOwn", name: "shared-name", labels: { owner: "t1", scope: "own-scope" } },
    { address: "tOther", name: "shared-name", labels: { owner: "tZ", scope: "other-scope" } },
  ]);
  const resolvedOwn = run(["close", "shared-name", "--json"]);
  assert.equal(resolvedOwn.status, 0, resolvedOwn.stderr);
  const ownResults = JSON.parse(resolvedOwn.stdout) as Array<Record<string, unknown>>;
  assert.equal(ownResults[0].address, "tOwn");
  assert.equal(ownResults[0].ok, true);

  seed([
    { address: "t1", name: "self", labels: { role: "leader", run: "r1" } },
    { address: "tOwn", name: "only-mine", labels: { owner: "t1" } },
  ]);
  const selfByName = run(["close", "self", "--json"]);
  assert.equal(selfByName.status, 1);
  assert.match(selfByName.stdout, /current terminal/i);
});

test("sync --bg task delivery stays successful when post-delivery label sync fails", t => {
  const { root, seed, run, env, delivered } = fixture(t);
  run(["setup", "--ignore-repos", "--json"]);
  run(["init", "helper", "--mode", "rw", "--spawn", "true"]);
  writeFileSync(join(root, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "smoke" } },
  }));
  mkdirSync(join(root, ".herdr-bots", "adapters"), { recursive: true });
  writeFileSync(join(root, ".herdr-bots", "adapters", "smoke.mjs"), `export default {
    name: "smoke", binary: process.execPath, capabilities: [],
    build: ({ context }) => ({ args: ["-e", "process.exit(0)", context.promptFiles[0].path] })
  }`);
  seed([{ address: "t1", name: "owner", labels: {} }]);
  const result = run(["run", "helper", "--cwd", root, "--bg", "--name", "sync-agent", "--task", "sync body"], {
    env: env({ HC_TERMINAL_ID: "t1", FAKE_HC_LABEL_FAIL: "1", FAKE_HC_RUN_SKIP_EXEC: "1" }),
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stderr, /delivered.*failed/i);
  const sent = delivered().find(entry => entry.target === "sync-agent");
  assert.ok(sent, JSON.stringify(delivered()));
  assert.match(sent.text, /\[TASK\] sync body/);
});

test("inferHcErrorKind uses precise keywords for board and CLI error mapping", () => {
  assert.equal(inferHcErrorKind("unexpected provider output"), null);
  assert.equal(inferHcErrorKind("invalid terminal id"), "invalid_params");
  assert.equal(inferHcErrorKind("terminal is still live"), "live");
  assert.equal(inferHcErrorKind("terminal is finished"), "finished");
  assert.equal(inferHcErrorKind("no terminal named x"), "not_found");
  assert.equal(inferHcErrorKind("hc unavailable"), "unavailable");
});

test("sync --bg delivery from an external cwd locks against plan home with concurrent send", async t => {
  const { root, fake, run, env, labels, delivered, runAsync } = fixture(t);
  const workspace = join(root, "sync-workspace");
  mkdirSync(workspace, { recursive: true });
  run(["setup", "--home", workspace, "--ignore-repos", "--json"], { cwd: workspace });
  run(["init", "helper", "--home", workspace, "--mode", "rw", "--spawn", "true"], { cwd: workspace });
  writeFileSync(join(workspace, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "smoke" } },
  }));
  mkdirSync(join(workspace, ".herdr-bots", "adapters"), { recursive: true });
  writeFileSync(join(workspace, ".herdr-bots", "adapters", "smoke.mjs"), `export default {
    name: "smoke", binary: process.execPath, capabilities: [],
    build: ({ context }) => ({ args: ["-e", "process.exit(0)", context.promptFiles[0].path] })
  }`);
  const targetAddress = "t9001";
  fake.writeState({
    seq: 9000,
    terminals: [
      { address: "t1", name: "parent", state: "live", status: { state: "idle" }, cols: 80, rows: 24,
        labels: { kind: "agent", role: "leader", scope: "ext" } },
    ],
  });
  fake.clearLogs();
  const lockHash = createHash("sha256").update(`inbox:${targetAddress}`).digest("hex").slice(0, 20);
  const lockDir = join(workspace, ".herdr-bots", "runtime", "locks", lockHash);
  mkdirSync(lockDir, { recursive: true });
  let syncExit: number | null | undefined;
  let syncStderr = "";
  const syncProc = spawn(process.execPath, [
    CLI, "run", "helper", "--home", workspace, "--bg",
    "--name", "ext-agent", "--scope", "ext", "--task", "external sync",
  ], {
    cwd: root,
    env: env({ HC_TERMINAL_ID: "t1", FAKE_HC_RUN_SKIP_EXEC: "1" }),
  });
  syncProc.stderr.on("data", chunk => { syncStderr += String(chunk); });
  syncProc.on("close", code => { syncExit = code; });
  let sendPromise: ReturnType<typeof runAsync> | null = null;
  try {
    const createdDeadline = Date.now() + 8000;
    while (Date.now() < createdDeadline && !fake.readState().terminals.some((entry: { address: string }) => entry.address === targetAddress)) {
      await new Promise(resolvePromise => setTimeout(resolvePromise, 25));
    }
    assert.ok(fake.readState().terminals.some((entry: { address: string }) => entry.address === targetAddress), `sync target created (exit=${String(syncExit)} stderr=${syncStderr})`);
    sendPromise = runAsync(["send", targetAddress, "--message", "from external", "--json"], {
      env: env({ HC_TERMINAL_ID: "t1", HERDR_BOTS_HOME: workspace }),
    });
    const sentDeadline = Date.now() + 8000;
    while (Date.now() < sentDeadline) {
      const logs = delivered();
      if (logs.some(entry => entry.target === "ext-agent") && logs.some(entry => entry.target === targetAddress)) break;
      await new Promise(resolvePromise => setTimeout(resolvePromise, 25));
    }
    assert.ok(delivered().some(entry => entry.target === "ext-agent"), "sync task delivered");
    assert.ok(delivered().some(entry => entry.target === targetAddress), "concurrent send delivered");
    const sendResult = await sendPromise;
    assert.equal(sendResult.status, 0, sendResult.stderr || sendResult.stdout);
    queuedCollabId(JSON.parse(sendResult.stdout));
    assert.equal(labels(targetAddress)["bots.inbox_seq"], undefined, "sync increment must use the workspace lock");
    rmSync(lockDir, { recursive: true, force: true });
    confirmedCollab(workspace, sendResult);
    const exitDeadline = Date.now() + 8000;
    while (Date.now() < exitDeadline && syncExit === undefined) {
      await new Promise(resolvePromise => setTimeout(resolvePromise, 25));
    }
    assert.equal(syncExit, 0, syncStderr);
    assert.equal(labels(targetAddress)["bots.inbox_seq"], "2");
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
    if (syncExit === undefined) syncProc.kill();
  }
});

test("dispatch-watcher failure notices carry a single-line reason and original target", t => {
  const { root, fake, seed, env } = fixture(t);
  seed([
    { address: "t1", name: "target", labels: { delivery: "pending" } },
    { address: "t2", name: "owner", labels: {} },
  ]);
  const result = spawnSync(process.execPath, [WATCHER, "t1", "[TASK] do work", "t2"], {
    cwd: root,
    env: env({ HC_TERMINAL_ID: "watch-test" }),
    encoding: "utf8",
    timeout: 15000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /Inspect hc get\/read t1 before retrying/);
  const note = fake.logs().find((entry: { cmd: string; target?: string }) => entry.cmd === "send-delivered" && entry.target === "t2");
  assert.ok(note, "owner must receive [DISPATCH]");
  const text = String((note as { text: string }).text);
  assert.match(text, /^\[DISPATCH\] target=t1 watcher=watch-test delivery=failed reason=Target not ready \(undefined\)\. Inspect hc get\/read t1 before retrying\.$/);
  assert.equal(text.split("\n").length, 1);
});

test("dispatch-watcher uses explicit lock-home from an external cwd and serializes with reply", async t => {
  const { root, fake, env, labels, delivered, runAsync } = fixture(t);
  const workspace = join(root, "external-workspace");
  const lockHash = createHash("sha256").update("inbox:t1").digest("hex").slice(0, 20);
  const lockDir = join(workspace, ".herdr-bots", "runtime", "locks", lockHash);
  mkdirSync(lockDir, { recursive: true });
  fake.writeState({
    seq: 9000,
    terminals: [
      { address: "t1", name: "target", state: "live", status: { state: "idle" }, cols: 80, rows: 24,
        labels: { delivery: "pending", "bots.inbox_seq": "4" } },
      { address: "t2", name: "sender", state: "live", status: { state: "idle" }, cols: 80, rows: 24,
        labels: { owner: "t1", scope: "s1" } },
    ],
  });
  fake.clearLogs();
  const watcher = spawn(process.execPath, [
    WATCHER, "t1", "[TASK] lock alignment", "-", "--blocked-timeout=300", `--lock-home=${workspace}`,
  ], {
    cwd: root,
    env: env({ HC_TERMINAL_ID: "watch-lock", FAKE_HC_WAIT_IDLE: "1", FAKE_HC_SEND_STARTED: "1" }),
  });
  let watcherExit: number | null | undefined;
  watcher.on("close", code => { watcherExit = code; });
  const replyPromise = runAsync(["reply", "--result", "locked reply", "--json"], {
    env: env({ HC_TERMINAL_ID: "t2", HERDR_BOTS_HOME: workspace }),
  });
  try {
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline && delivered().filter(entry => entry.target === "t1").length < 2) {
      await new Promise(resolvePromise => setTimeout(resolvePromise, 25));
    }
    assert.ok(delivered().filter(entry => entry.target === "t1").length >= 2, "both sends reached the target");
    const replyResult = await replyPromise;
    assert.equal(replyResult.status, 0, replyResult.stderr || replyResult.stdout);
    queuedCollabId(JSON.parse(replyResult.stdout));
    assert.equal(labels("t1")["bots.inbox_seq"], "4", "watcher and reply must block on the shared workspace lock");
    rmSync(lockDir, { recursive: true, force: true });
    confirmedCollab(workspace, replyResult);
    const exitDeadline = Date.now() + 8000;
    while (Date.now() < exitDeadline && watcherExit === undefined) {
      await new Promise(resolvePromise => setTimeout(resolvePromise, 25));
    }
    assert.equal(watcherExit, 0);
    assert.equal(labels("t1")["bots.inbox_seq"], "6");
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
    if (watcherExit === undefined) watcher.kill();
  }
});

test("dispatch-watcher success initializes inbox_seq through the shared label lock", t => {
  const { root, fake, env } = fixture(t);
  fake.writeState({
    seq: 9000,
    terminals: [{
      address: "t1", name: "target", state: "live", status: { state: "idle" },
      cols: 80, rows: 24, labels: { delivery: "pending", "bots.inbox_seq": "4" },
    }],
  });
  const result = spawnSync(process.execPath, [WATCHER, "t1", "[TASK] do work", "-"], {
    cwd: root,
    env: env({ HC_TERMINAL_ID: "watch-test", FAKE_HC_WAIT_IDLE: "1", FAKE_HC_SEND_STARTED: "1" }),
    encoding: "utf8",
    timeout: 15000,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Sent \[TASK\] to t1/);
  const target = (fake.readState() as { terminals: Array<{ address: string; labels: Record<string, string> }> })
    .terminals.find(entry => entry.address === "t1")!;
  assert.equal(target.labels.delivery, "sent");
  assert.equal(target.labels["bots.inbox_seq"], "5");
});
