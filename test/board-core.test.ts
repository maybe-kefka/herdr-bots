import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { boardPaths, canonicalizeFiles } from "@herdr-bots/collab/paths";
import { answersFromPairs, parseFieldSpec, validateAnswers, validateFields } from "@herdr-bots/protocol/fields";
import { tokenUrlFor } from "@herdr-bots/board/client/discovery";
import { tryDeliverBoardItem } from "@herdr-bots/collab/delivery";
import { runtimeEntries } from "@herdr-bots/board/config";
import { createBoardItem, formatBoardReply, readBoardItem, saveBoardAnswers } from "@herdr-bots/collab/asks";
import { createBoardServer } from "@herdr-bots/board/server";
import { initBot, setupHome } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-core-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  initBot("helper", { homeOpts: home, callerCwd: home });
  return { root, home };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env, path?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  if (path !== undefined) env.PATH = path;
  return env;
}

function runCli(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return spawnSync(process.execPath, [BIN, ...args], { cwd, env, encoding: "utf8", timeout: 20000 });
}

function runCliAsync(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

test("field specifications, defaults and answer validation cover all five types", () => {
  const fields = [
    parseFieldSpec("name:text:Name:required"),
    parseFieldSpec("notes:textarea:Notes:default=hello"),
    parseFieldSpec("channel:select:Channel:stable,beta:required"),
    parseFieldSpec("checks:multiselect:Checks:lint,tests:default=lint"),
    parseFieldSpec("approve:boolean:Approve:required"),
  ];
  assert.equal(fields[0].required, true);
  assert.equal(fields[1].defaultValue, "hello");
  assert.deepEqual(fields[2].options, ["stable", "beta"]);
  assert.deepEqual(fields[3].defaultValue, ["lint"]);
  assert.equal(fields[3].required, undefined);
  assert.doesNotThrow(() => validateFields(fields));
  assert.throws(() => parseFieldSpec("bad:unknown:Bad"), /Unsupported --field type/);
  assert.throws(() => parseFieldSpec("pick:select:Pick"), /requires options/);
  assert.throws(() => parseFieldSpec("pick:select:Pick:a,b:default=c"), /default value must select from options/);
  assert.throws(() => parseFieldSpec("dup:boolean:Dup:required:extra"), /Invalid --field token/);

  const answers = validateAnswers(fields, { name: "Ada", channel: "beta", approve: false });
  assert.equal(answers.name, "Ada");
  assert.equal(answers.notes, "hello");
  assert.deepEqual(answers.checks, ["lint"]);
  assert.equal(answers.approve, false);
  assert.throws(() => validateAnswers(fields, { channel: "beta", approve: true }), /Missing required field "Name"/);
  assert.throws(() => validateAnswers(fields, { name: "Ada", channel: "nightly", approve: true }), /expects one of/);
  assert.throws(() => validateAnswers(fields, { name: "Ada", channel: "stable", approve: "true" }), /expects a boolean/);
  assert.throws(() => validateAnswers(fields, { name: "Ada", channel: "stable", approve: true, checks: ["other"] }), /expects a list/);
  assert.throws(() => validateAnswers(fields, { name: "Ada", channel: "stable", approve: true, extra: "x" }), /Unknown answer field/);

  assert.deepEqual(answersFromPairs(fields, ["name=Ada", "channel=beta", "approve=false", "checks=lint,tests"]), {
    name: "Ada", channel: "beta", approve: false, checks: ["lint", "tests"],
  });
  assert.throws(() => answersFromPairs(fields, ["approve=maybe"]), /expects true or false/);

  const item = {
    id: "q-1", home: "/tmp/h", title: "Release?", summary: "", scope: "release", replyTo: "t1",
    bot: null, team: null, role: null, runId: null, status: "answered" as const, fields, files: [],
    answers: { name: "Ada", notes: "line1\nline2|pipe\\slash", channel: "beta", checks: ["lint", "tests"], approve: true },
    createdAt: new Date().toISOString(),
    delivery: { status: "pending" as const, target: "t1", attempts: 0 },
  };
  const reply = formatBoardReply(item);
  assert.equal(reply, "[BOARD_REPLY] id=q-1 scope=release | Release? | name=Ada | notes=line1\\nline2\\|pipe\\\\slash | channel=beta | checks=lint, tests | approve=true");
});

test("--field shorthand accepts omitted options with ordered required/default and colon values", () => {
  const cases: Array<[string, Partial<ReturnType<typeof parseFieldSpec>>]> = [
    ["confirm_clean:boolean:已确认:default=true", { type: "boolean", defaultValue: true, required: undefined }],
    ["confirm_clean:boolean:已确认:required:default=false", { required: true, defaultValue: false }],
    ["confirm_clean:boolean:已确认:default=true:required", { required: true, defaultValue: true }],
    ["confirm_clean:boolean:已确认::required:default=true", { required: true, defaultValue: true }],
    ["tag_note:text:备注:required:default=v1", { required: true, defaultValue: "v1" }],
    ["tag_note:text:备注:default=v1:required", { required: true, defaultValue: "v1" }],
    ["tag_note:textarea:备注:default=v1", { defaultValue: "v1" }],
    ["tag_note:textarea:备注::default=a:b:c:required", { required: true, defaultValue: "a:b:c" }],
    ["url:text:URL:default=https://example.com:8080", { defaultValue: "https://example.com:8080" }],
    ["url:text:URL:default=https://example.com:8080:required", { required: true, defaultValue: "https://example.com:8080" }],
    ["ts:text:TS:default=12:30:45", { defaultValue: "12:30:45" }],
    ["pick:select:选项:stable,beta:required:default=beta", { options: ["stable", "beta"], required: true, defaultValue: "beta" }],
    ["pick:select:选项::stable,beta:default=stable", { options: ["stable", "beta"], defaultValue: "stable" }],
    ["checks:multiselect:检查:lint,tests:default=lint,tests", { options: ["lint", "tests"], defaultValue: ["lint", "tests"] }],
  ];
  for (const [spec, expected] of cases) {
    const field = parseFieldSpec(spec);
    for (const [key, value] of Object.entries(expected)) {
      assert.deepEqual(Reflect.get(field, key), value, `${spec} -> ${key}`);
    }
  }
  assert.throws(() => parseFieldSpec("confirm_clean:boolean:已确认:default=maybe"), /default value must be boolean/);
  assert.deepEqual(parseFieldSpec("empty:text:空:default=").defaultValue, "");
  assert.deepEqual(
    validateAnswers([parseFieldSpec("confirm_clean:boolean:已确认:required:default=false")], {}),
    { confirm_clean: false },
  );
  assert.deepEqual(
    validateAnswers([parseFieldSpec("url:text:URL:default=https://example.com:8080:required")], {}),
    { url: "https://example.com:8080" },
  );
});

test("board ask --field accepts concise boolean and text shorthand end to end", t => {
  const { home } = fixture(t);
  const nodeOnly = dirname(process.execPath);
  const env = cleanEnv(process.env, nodeOnly);
  const res = runCli([
    "ask", "--home", home, "--title", "Shorthand", "--reply-to", "t-reply",
    "--field", "confirm_clean:boolean:已确认:required:default=true",
    "--field", "tag_note:text:备注:default=v1:required",
    "--field", "when:textarea:时间:default=12:30:45",
    "--field", "pick:select:选择:a,b:default=b",
    "--json",
  ], home, env);
  assert.equal(res.status, 0, res.stderr);
  const item = JSON.parse(res.stdout).item;
  assert.deepEqual(item.fields, [
    { name: "confirm_clean", type: "boolean", label: "已确认", required: true, defaultValue: true },
    { name: "tag_note", type: "text", label: "备注", required: true, defaultValue: "v1" },
    { name: "when", type: "textarea", label: "时间", defaultValue: "12:30:45" },
    { name: "pick", type: "select", label: "选择", defaultValue: "b", options: ["a", "b"] },
  ]);
});

test("file attachments require existing regular files and store canonical real paths", t => {
  const { root } = fixture(t);
  const file = join(root, "notes.md");
  writeFileSync(file, "hello");
  const link = join(root, "link.md");
  symlinkSync(file, link);
  const dir = join(root, "dir");
  mkdirSync(dir);
  const files = canonicalizeFiles([file, link], root);
  assert.deepEqual(files, [realpathSync(file)]);
  assert.throws(() => canonicalizeFiles(["missing.md"], root), /File not found/);
  assert.throws(() => canonicalizeFiles([dir], root), /Not a regular file/);
  assert.throws(() => canonicalizeFiles([file, ""], root), /non-empty strings/);
});

test("board ask creates an atomic card and explains the next step when the board is stopped", t => {
  const { root, home } = fixture(t);
  const ref = join(root, "result.md");
  writeFileSync(ref, "# Result\n");
  const nodeOnly = dirname(process.execPath);
  const run = runCli([
    "ask", "--home", home, "--title", "Approve release", "--summary", "Check the summary",
    "--scope", "release-1", "--reply-to", "t-reply",
    "--field", "name:text:Name:required",
    "--field", "notes:textarea:Notes:default=none",
    "--field", "channel:select:Channel:stable,beta:required",
    "--field", "checks:multiselect:Checks:lint,tests:required",
    "--field", "approve:boolean:Approve:required",
    "--file", ref, "--json",
  ], home, cleanEnv(process.env, nodeOnly));
  assert.equal(run.status, 0, run.stderr);
  const payload = JSON.parse(run.stdout);
  assert.equal(payload.boardRunning, false);
  assert.equal(payload.url, null);
  assert.equal(payload.replyTo, "t-reply");
  assert.match(payload.guidance, /board/);
  assert.match(payload.guidance, /\[BOARD_REPLY\]/);
  assert.equal(payload.nextStep, payload.guidance);
  assert.equal(payload.item.status, "open");
  assert.equal(payload.item.fields.length, 5);
  assert.deepEqual(payload.item.files, [realpathSync(ref)]);
  const itemFile = boardPaths(home).database;
  assert.equal(existsSync(itemFile), true);
  if (process.platform !== "win32") assert.equal(statSync(itemFile).mode & 0o777, 0o600);
  assert.equal(readBoardItem(home, payload.id).id, payload.id);

  const textRun = runCli([
    "ask", "--home", home, "--title", "Text output question", "--reply-to", "t-reply",
    "--field", "ok:boolean:OK:required",
  ], home, cleanEnv(process.env, nodeOnly));
  assert.equal(textRun.status, 0, textRun.stderr);
  assert.match(textRun.stdout, /Created board item: q-/);
  assert.match(textRun.stdout, /url: \(board not running; start it with: board\)/);
  assert.match(textRun.stdout, /boardRunning: false/);
  assert.match(textRun.stdout, /replyTo: t-reply/);
  assert.match(textRun.stdout, /Next step:.*\[BOARD_REPLY\]/);

  const missingFile = runCli([
    "ask", "--home", home, "--title", "Bad file", "--file", join(root, "missing.md"),
  ], home, cleanEnv(process.env, nodeOnly));
  assert.equal(missingFile.status, 1);
  assert.match(missingFile.stderr, /File not found/);
  const noTitle = runCli(["ask", "--home", home, "--field", "a:text:A"], home, cleanEnv(process.env, nodeOnly));
  assert.equal(noTitle.status, 1);
  assert.match(noTitle.stderr, /Missing --title/);
  const duplicate = runCli([
    "ask", "--home", home, "--title", "Dup", "--field", "a:text:A", "--field", "a:boolean:B",
  ], home, cleanEnv(process.env, nodeOnly));
  assert.equal(duplicate.status, 1);
  assert.match(duplicate.stderr, /Duplicate board field/);
});

test("board ask merges --spec files and prints a direct URL while the board is running", async t => {
  const { root, home } = fixture(t);
  const specDir = join(root, "spec");
  mkdirSync(specDir);
  writeFileSync(join(specDir, "brief.md"), "brief");
  const specFile = join(specDir, "form.json");
  writeFileSync(specFile, JSON.stringify({
    title: "Spec title", summary: "Spec summary", scope: "spec-scope", replyTo: "t-spec",
    fields: [
      { name: "choice", type: "select", label: "Choice", options: ["a", "b"], required: true },
      { name: "ok", type: "boolean", label: "OK", defaultValue: true },
    ],
    files: ["brief.md"],
  }));
  const nodeOnly = dirname(process.execPath);
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, publicUrl: "https://board.example.test",
    hcEnabled: false, env: cleanEnv(process.env, nodeOnly),
  });
  const info = await controller.start();
  try {
    const run = await runCliAsync([
      "ask", "--home", home, "--spec", specFile, "--title", "CLI title",
      "--field", "extra:text:Extra", "--json",
    ], home, cleanEnv(process.env, nodeOnly));
    assert.equal(run.status, 0, run.stderr);
    const payload = JSON.parse(run.stdout);
    assert.equal(payload.boardRunning, true);
    assert.equal(payload.replyTo, "t-spec");
    assert.equal(payload.item.title, "CLI title");
    assert.equal(payload.item.summary, "Spec summary");
    assert.equal(payload.item.scope, "spec-scope");
    assert.deepEqual(payload.item.fields.map((field: { name: string }) => field.name), ["choice", "ok", "extra"]);
    assert.deepEqual(payload.item.files, [realpathSync(join(specDir, "brief.md"))]);
    assert.equal(payload.url, `https://board.example.test/?token=${encodeURIComponent(info.token)}#item=${encodeURIComponent(payload.id)}`);
    assert.match(payload.url, /#item=q-/);
    assert.equal(tokenUrlFor(info, "abc"), `https://board.example.test/?token=${encodeURIComponent(info.token)}#item=abc`);

    const localBase = `http://127.0.0.1:${info.port}`;
    const response = await fetch(`${localBase}/api/items`, {
      headers: { Authorization: `Bearer ${info.token}` },
    });
    assert.equal(response.status, 200);
    const items = await response.json() as { items: Array<{ id: string; home: string }> };
    assert.ok(items.items.some(item => item.id === payload.id && item.home === home));
  } finally {
    await controller.stop();
  }
});

test("board inbox reads, validates, saves and delivers answers through shared logic", t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env(cleanEnv(process.env));
  fake.update(state => {
    state.terminals.push(
      { address: "t-idle", name: "idle", cwd: root, state: "live", status: { app: "pi", state: "done" }, labels: {} },
      { address: "t-work", name: "work", cwd: root, state: "live", status: { app: "pi", state: "working" }, labels: {} },
      { address: "t-blocked", name: "blocked", cwd: root, state: "live", status: { app: "pi", state: "blocked" }, labels: {} },
      { address: "t-dead", name: "dead", cwd: root, state: "finished", status: null, labels: {} },
    );
  });
  const fields = [
    parseFieldSpec("note:text:Note:required"),
    parseFieldSpec("pick:select:Pick:a,b:required"),
    parseFieldSpec("checks:multiselect:Checks:x,y:required"),
    parseFieldSpec("ok:boolean:OK:required"),
  ];
  const item = createBoardItem({
    home, title: "CLI inbox question", summary: "summary", scope: "cli", replyTo: "t-idle",
    fields, env,
  });

  const list = runCli(["inbox", "ls", "--home", home, "--status", "open", "--json"], home, env);
  assert.equal(list.status, 0, list.stderr);
  assert.deepEqual(JSON.parse(list.stdout).map((entry: { id: string }) => entry.id), [item.id]);
  const show = runCli(["inbox", "show", item.id, "--home", home, "--json"], home, env);
  assert.equal(show.status, 0, show.stderr);
  assert.equal(JSON.parse(show.stdout).title, "CLI inbox question");
  const textShow = runCli(["inbox", "show", item.id, "--home", home], home, env);
  assert.equal(textShow.status, 0, textShow.stderr);
  assert.match(textShow.stdout, /CLI inbox question/);

  const missing = runCli(["inbox", "reply", item.id, "--home", home, "--answer", "pick=a", "--answer", "ok=true"], home, env);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Missing required field/);
  assert.equal(readBoardItem(home, item.id).status, "open");

  const reply = runCli([
    "inbox", "reply", item.id, "--home", home,
    "--answer", "note=Looks good", "--answer", "pick=a", "--answer", "checks=x,y", "--answer", "ok=true", "--json",
  ], home, env);
  assert.equal(reply.status, 0, reply.stderr);
  const answered = JSON.parse(reply.stdout);
  assert.equal(answered.status, "answered");
  assert.equal(answered.delivery.status, "delivered");
  assert.deepEqual(answered.answers, { note: "Looks good", pick: "a", checks: ["x", "y"], ok: true });
  const sends = fake.logs().filter(entry => entry.cmd === "send-delivered");
  assert.equal(sends.length, 1);
  assert.equal(sends[0].target, "t-idle");
  assert.match(sends[0].text, new RegExp(`^\\[BOARD_REPLY\\] id=${item.id} scope=cli \\| CLI inbox question \\| note=Looks good \\| pick=a \\| checks=x, y \\| ok=true$`));

  const quiet = createBoardItem({ home, title: "No send", scope: "quiet", replyTo: "t-idle", fields: [parseFieldSpec("ok:boolean:OK:required")], env });
  const noSend = runCli(["inbox", "reply", quiet.id, "--home", home, "--answers-json", '{"ok":false}', "--no-send", "--json"], home, env);
  assert.equal(noSend.status, 0, noSend.stderr);
  const quietItem = JSON.parse(noSend.stdout);
  assert.equal(quietItem.status, "answered");
  assert.equal(quietItem.delivery.status, "pending");
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered").length, 1);

  // Core queueing: a working terminal stays delivering until idle, then delivers once.
  const workingItem = createBoardItem({ home, title: "Working queue", scope: "queue", replyTo: "t-work", fields: [parseFieldSpec("ok:boolean:OK:required")], env });
  saveBoardAnswers(home, workingItem.id, { ok: true });
  let state = tryDeliverBoardItem(home, workingItem.id, { env, entry: runtimeEntries().boardEntry });
  assert.equal(state.delivery.status, "delivering");
  assert.equal(state.delivery.attempts, 0);
  state = tryDeliverBoardItem(home, workingItem.id, { env, entry: runtimeEntries().boardEntry });
  assert.equal(state.delivery.status, "delivering");
  assert.equal(state.delivery.attempts, 0, "waiting for a busy terminal must not count as an attempt");
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered").length, 1);
  fake.update(next => {
    const terminal = next.terminals.find((entry: { address: string }) => entry.address === "t-work");
    terminal.status = { app: "pi", state: "done" };
  });
  state = tryDeliverBoardItem(home, workingItem.id, { env, entry: runtimeEntries().boardEntry });
  assert.equal(state.delivery.status, "delivered");
  assert.equal(state.delivery.attempts, 1);
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered").length, 2);

  // Blocked and exited targets fail; forwarding to a live terminal succeeds.
  const blockedItem = createBoardItem({ home, title: "Blocked target", scope: "blocked", replyTo: "t-blocked", fields: [parseFieldSpec("ok:boolean:OK:required")], env });
  saveBoardAnswers(home, blockedItem.id, { ok: true });
  state = tryDeliverBoardItem(home, blockedItem.id, { env, entry: runtimeEntries().boardEntry });
  assert.equal(state.delivery.status, "delivery_failed");
  assert.equal(state.delivery.attempts, 1);
  assert.match(state.delivery.error ?? "", /blocked/);
  state = tryDeliverBoardItem(home, blockedItem.id, { env, target: "t-idle", entry: runtimeEntries().boardEntry });
  assert.equal(state.delivery.status, "delivered");
  assert.equal(state.delivery.attempts, 2);
  assert.equal(state.delivery.target, "t-idle");

  const deadItem = createBoardItem({ home, title: "Dead target", scope: "dead", replyTo: "t-dead", fields: [parseFieldSpec("ok:boolean:OK:required")], env });
  saveBoardAnswers(home, deadItem.id, { ok: true });
  state = tryDeliverBoardItem(home, deadItem.id, { env, entry: runtimeEntries().boardEntry });
  assert.equal(state.delivery.status, "delivery_failed");
  assert.match(state.delivery.error ?? "", /not live/);
});

test("offline inbox exits while a draft waits and Board keeps the same claim through lock expiry", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env(cleanEnv());
  const draftFile = join(root, "draft");
  writeFileSync(draftFile, "unfinished");
  fake.update(state => state.terminals.push(
    { address: "t1", name: "writer", state: "live", status: "idle", draftFile },
    { address: "t2", state: "live", status: "idle" },
  ));
  const ask = (replyTo: string) => createBoardItem({
    home, title: "Approve?", replyTo, fields: [parseFieldSpec("ok:boolean:OK:required")], env,
  });
  const first = ask("writer");
  const cli = runCli(["inbox", "reply", first.id, "--home", home, "--answer", "ok=true", "--json"], home, env);
  assert.equal(cli.status, 0, cli.stderr);
  const queued = JSON.parse(cli.stdout).delivery;
  assert.equal(queued.status, "delivering");
  assert.ok(queued.id);
  assert.equal(queued.attempts, 0);
  const second = ask("t2");
  saveBoardAnswers(home, second.id, { ok: true });
  const oldLock = join(home, ".herdr-bots", "runtime", "board", "items", first.id + ".deliver.lock");
  writeFileSync(oldLock, JSON.stringify({ pid: 2147483647, at: Date.now() - 360_000 }));
  const server = createBoardServer({ home, host: "127.0.0.1", port: 0, env, hcEnabled: true, deliveryIntervalMs: 50 });
  const info = await server.start();
  t.after(() => server.stop());
  const waitDelivered = async (id: string) => {
    for (let i = 0; i < 100; i++) {
      const delivery = readBoardItem(home, id).delivery;
      if (delivery.status === "delivered") return delivery;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.fail("delivery timeout");
  };
  assert.equal((await waitDelivered(second.id)).attempts, 1);
  const response = await fetch(info.url + "/api/items/deliver", {
    method: "POST", headers: { Authorization: "Bearer " + info.token, "Content-Type": "application/json" },
    body: JSON.stringify({ home, id: first.id }),
  });
  assert.equal(response.status, 200);
  const current = tryDeliverBoardItem(home, first.id, { env, entry: runtimeEntries().boardEntry });
  assert.equal(current.delivery.id, queued.id);
  assert.equal(current.delivery.attempts, 0);
  rmSync(draftFile);
  assert.equal((await waitDelivered(first.id)).attempts, 1);
  const sends = fake.logs().filter(entry => entry.cmd === "send" && entry.args.includes("t1"));
  assert.equal(sends.length, 1);
});

test("an old live lock protects claim publication and an uncertain Ask stays closed to resubmission", t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({ ...cleanEnv(), BOTS_BOARD_DELIVERY_TIMEOUT_MS: "600" });
  const draftFile = join(root, "typing");
  writeFileSync(draftFile, "draft");
  fake.update(state => state.terminals.push({ address: "t1", state: "live", status: "idle", draftFile }));
  const item = createBoardItem({ home, title: "Test", replyTo: "t1", fields: [parseFieldSpec("ok:boolean:OK")], env });
  saveBoardAnswers(home, item.id, { ok: true });
  mkdirSync(boardPaths(home).itemsDir, { recursive: true });
  const lock = join(boardPaths(home).itemsDir, item.id + ".deliver.lock");
  writeFileSync(lock, JSON.stringify({ pid: process.pid, at: Date.now() - 360_000 }));
  assert.equal(tryDeliverBoardItem(home, item.id, { env, entry: runtimeEntries().boardEntry }).delivery.id, undefined);
  assert.equal(fake.logs().length, 0);
  rmSync(lock);
  const failed = tryDeliverBoardItem(home, item.id, { env, waitMs: 2000, entry: runtimeEntries().boardEntry });
  assert.equal(failed.delivery.outcome, "unknown");
  assert.equal(failed.delivery.status, "delivery_failed");
  assert.equal(failed.delivery.attempts, 1);
  rmSync(draftFile);
  assert.equal(tryDeliverBoardItem(home, item.id, {
    env, retry: true, entry: runtimeEntries().boardEntry,
  }).delivery.id, failed.delivery.id);
  assert.equal(fake.logs().filter(entry => entry.cmd === "send").length, 1);
});
