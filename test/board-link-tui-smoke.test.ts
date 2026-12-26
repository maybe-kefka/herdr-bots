import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardItem, parseFieldSpec, readBoardItem } from "../dist/board/store/index.js";
import { createBoardServer } from "../dist/board/server/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { setupHome } from "../dist/runner/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
const HAS_REAL_HC = (() => {
  const result = spawnSync("hc", ["--version"], { encoding: "utf8", timeout: 5000 });
  return !result.error && result.status === 0;
})();
const SKIP = process.platform === "win32" ? "real hc PTY smoke is covered on POSIX shells"
  : !HAS_REAL_HC ? "hc is absent from PATH" : false;

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || /^HC_/i.test(key) || key === "HERDR_BOTS_HOME") delete env[key];
  }
  return env;
}

function stripTerminal(input: string): string {
  return input
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b./g, "")
    .replace(/\r/g, "");
}

function delay(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

async function waitFor<T>(fn: () => T | Promise<T>, predicate: (value: T) => boolean, timeoutMs: number, label: string): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = await fn();
  while (!predicate(last) && Date.now() < deadline) {
    await delay(120);
    last = await fn();
  }
  assert.ok(predicate(last), `${label} not met; last=${JSON.stringify(last)}`);
  return last;
}

interface SmokeFixture {
  root: string;
  home: string;
  env: NodeJS.ProcessEnv;
  terminalIds: string[];
}

function fixture(t: TestContext): SmokeFixture {
  const root = mkdtempSync(join(tmpdir(), "hb-tui-smoke-"));
  const home = join(root, "home");
  mkdirSync(home, { recursive: true });
  setupHome({ homeDir: home });
  const terminalIds: string[] = [];
  const env = cleanEnv();
  t.after(() => {
    for (const id of terminalIds.reverse()) {
      spawnSync("hc", ["kill", id], { env, encoding: "utf8", timeout: 5000 });
      spawnSync("hc", ["rm", id], { env, encoding: "utf8", timeout: 5000 });
    }
    rmSync(root, { recursive: true, force: true });
  });
  return { root, home, env, terminalIds };
}

function startHcTerminal(
  fixtureData: SmokeFixture,
  home: string,
  name: string,
  argv: string[],
  extraRunArgs: string[] = [],
): string {
  const result = spawnSync("hc", [
    "run", "--bg", "--json", "--name", name, "--cwd", home, ...extraRunArgs, "--", ...argv,
  ], { env: fixtureData.env, encoding: "utf8", timeout: 20000 });
  assert.equal(result.status, 0, `hc run ${name} failed: ${result.stderr}\n${result.stdout}`);
  const payload = JSON.parse(result.stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? "{}");
  assert.equal(typeof payload.address, "string", `missing address for ${name}: ${result.stdout}`);
  fixtureData.terminalIds.push(payload.address);
  return payload.address as string;
}

function hcGet(fixtureData: SmokeFixture, id: string): Record<string, unknown> | null {
  const result = spawnSync("hc", ["get", id, "--json"], { env: fixtureData.env, encoding: "utf8", timeout: 5000 });
  if (result.status !== 0) return null;
  try { return JSON.parse(result.stdout) as Record<string, unknown>; } catch { return null; }
}

function hcRead(fixtureData: SmokeFixture, id: string, lines = 0): string {
  const result = spawnSync("hc", ["read", id, "--lines", String(lines)], {
    env: fixtureData.env, encoding: "utf8", timeout: 5000,
  });
  if (result.error) return `ERR:${result.error.message}:${result.stderr ?? ""}`;
  return stripTerminal(`${result.stdout ?? ""}${result.stderr ?? ""}`);
}

function hcKeys(fixtureData: SmokeFixture, id: string, ...keys: string[]): void {
  const result = spawnSync("hc", ["keys", id, ...keys], { env: fixtureData.env, encoding: "utf8", timeout: 5000 });
  assert.equal(result.status, 0, `hc keys ${keys.join(" ")} failed: ${result.stderr}`);
}

function hcSend(fixtureData: SmokeFixture, id: string, text: string): void {
  const result = spawnSync("hc", ["send", id, text], { env: fixtureData.env, encoding: "utf8", timeout: 15000 });
  assert.equal(result.status, 0, `hc send failed: ${result.stderr}\n${result.stdout}`);
}

function uniqueName(prefix: string): string {
  return `${prefix}-${process.pid}-${Date.now().toString(36)}`.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 32);
}

test("real hc PTY smoke: packaged board-link TUI renders tree/preview, submits all field types, delivers [BOARD_REPLY] and exits cleanly", { skip: SKIP }, async t => {
  const fx = fixture(t);
  const { root, home, env, terminalIds } = fx;
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: true, env,
    pollIntervalMs: 4000, deliveryIntervalMs: 120,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  const base = `http://127.0.0.1:${info.port}`;
  const headers = { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" };
  await fetch(`${base}/api/workspaces/register`, { method: "POST", headers, body: JSON.stringify({ home }) });

  const parentMarker = join(root, "parent.input");
  const parentScript = `const fs=require("node:fs");process.stdin.setEncoding("utf8");process.stdin.on("data",d=>fs.appendFileSync(${JSON.stringify(parentMarker)},d));setInterval(()=>{},60000);`;
  const parentId = startHcTerminal(fx, home, uniqueName("hb-smoke-parent"), [process.execPath, "-e", parentScript]);

  const replyMarker = join(root, "reply.input");
  const replyScript = `const fs=require("node:fs");process.stdin.setEncoding("utf8");process.stdin.on("data",d=>fs.appendFileSync(${JSON.stringify(replyMarker)},d));process.stdout.write("reply ready\\n");setInterval(()=>{},60000);`;
  const replyName = uniqueName("hb-smoke-reply");
  const replyId = startHcTerminal(fx, home, replyName, [process.execPath, "-e", replyScript], ["--parent", parentId]);
  await waitFor(() => hcGet(fx, replyId), value => value?.state === "live", 6000, "reply terminal live");

  const refPath = join(home, "brief.md");
  writeFileSync(refPath, "# 中文附件\n\n这里是只读附件预览内容。\n", "utf8");
  const mermaidPath = join(home, "diagram.md");
  writeFileSync(mermaidPath, "# 图表附件\n\n```mermaid\nsequenceDiagram\n  participant U as 用户\n  participant B as Bot\n  U->>B: bots ask\n  B-->>U: [BOARD_REPLY]\n```\n\n图表说明。\n", "utf8");
  const fields = [
    parseFieldSpec("name:text:姓名:required"),
    parseFieldSpec("note:textarea:备注:required"),
    parseFieldSpec("pick:select:选择:a,b:required"),
    parseFieldSpec("checks:multiselect:检查:lint,tests:required"),
    parseFieldSpec("ok:boolean:批准:required"),
  ];
  const item = createBoardItem({
    home,
    title: "TUI 冒烟卡片",
    summary: "真实 PTY 表单提交",
    replyTo: replyId,
    fields,
    files: [refPath, mermaidPath],
    env,
  });

  const linkName = uniqueName("hb-smoke-link");
  const linkId = startHcTerminal(fx, home, linkName, [
    process.execPath, BIN, "board", "--internal-link",
    "--home", home,
    "--internal-board-home", home,
    "--internal-session-id", `smoke-${process.pid}`,
    "--internal-parent-tab", parentId,
    "--internal-bot", "echoer",
  ], ["--parent", parentId, "--rm"]);

  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("herdr-bots board") && screen.includes("TUI 冒烟卡片"), 9000, "board-link TUI initial render");
  const initialScreen = hcRead(fx, linkId);
  assert.match(initialScreen, /收件箱/, "TUI top view tab renders");
  assert.match(initialScreen, /范围: 本树/, "default scope is current Bot tree");
  assert.match(initialScreen, /待决 1/, "pending count renders");
  assert.match(initialScreen, /SSE 实时/, "SSE connected state renders");
  assert.doesNotMatch(initialScreen, /TypeError|Error:|ReferenceError/, "TUI render must not contain runtime errors");

  await waitFor(async () => (hcGet(fx, linkId)?.title as string | undefined) ?? "", title => title.includes("1 待决") && title.includes("1 阻塞"), 5000, "OSC title shows pending/blocked counts");

  // Tree view shows the real hc parent/child terminals with groups and turn information.
  hcKeys(fx, linkId, "2");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("j/k 终端") && (screen.includes(replyName) || screen.includes(replyId)), 5000, "tree view renders child terminal");
  const treeScreen = hcRead(fx, linkId);
  assert.match(treeScreen, /需关注|运行中|空闲/, "tree view renders group labels");

  // Quick console actions use the real hc endpoints: p opens a scrollable peek, m sends via POST /api/terminals/send.
  hcKeys(fx, linkId, "p");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("窥屏") && screen.includes("j/k 滚动"), 5000, "peek preview modal");
  hcKeys(fx, linkId, "esc");
  await waitFor(() => hcRead(fx, linkId), screen => !screen.includes("j/k 滚动") && screen.includes("j/k 终端"), 4000, "close peek preview");
  hcKeys(fx, linkId, "m");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("快捷插话"), 4000, "quick send modal");
  hcSend(fx, linkId, "ping-from-tui");
  await waitFor(() => {
    const parentInput = existsSync(parentMarker) ? readFileSync(parentMarker, "utf8") : "";
    const replyInput = existsSync(replyMarker) ? readFileSync(replyMarker, "utf8") : "";
    return `${parentInput}${replyInput}`;
  }, text => text.includes("ping-from-tui"), 8000, "quick send reaches live terminal via /api/terminals/send");
  await waitFor(() => hcRead(fx, linkId), screen => !screen.includes("快捷插话") && screen.includes("j/k 终端"), 4000, "quick send modal closes");

  hcKeys(fx, linkId, "1");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("j/k 选卡") && screen.includes("TUI 冒烟卡片"), 4000, "return to inbox view");

  // Attachment preview overlay loads through the whitelisted file endpoint.
  hcKeys(fx, linkId, "f");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("附件预览") && screen.includes("中文附件"), 5000, "attachment preview overlay");
  hcKeys(fx, linkId, "]");
  await waitFor(() => hcRead(fx, linkId), screen =>
    screen.includes("附件预览") && screen.includes("图表附件") && /[┬┴├┤]/.test(screen) && screen.includes("bots ask"),
  6000, "markdown attachment preview renders mermaid box art");
  const mermaidPreview = hcRead(fx, linkId);
  assert.equal(/Mermaid 渲染失败/.test(mermaidPreview), false, "valid mermaid attachment must render without fallback");
  assert.doesNotMatch(mermaidPreview, /TypeError|Error:|ReferenceError/);
  hcKeys(fx, linkId, "esc");
  await waitFor(() => hcRead(fx, linkId), screen => !screen.includes("附件预览"), 4000, "close preview overlay");

  // Drive all five field types with real key/input events.
  hcKeys(fx, linkId, "enter");       // focus form
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("> 姓名"), 3000, "form focus");
  hcKeys(fx, linkId, "enter");       // edit text
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("文本输入"), 3000, "text input modal");
  hcSend(fx, linkId, "张三");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("张三") && !screen.includes("文本输入"), 4000, "text input saved");

  hcKeys(fx, linkId, "down");
  hcKeys(fx, linkId, "enter");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("多行输入"), 3000, "textarea modal");
  hcSend(fx, linkId, "中文备注");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("中文备注") && !screen.includes("多行输入"), 4000, "textarea saved");

  hcKeys(fx, linkId, "down");
  hcKeys(fx, linkId, "enter");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("单选"), 3000, "select modal");
  hcKeys(fx, linkId, "enter");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("选择* [select] = a"), 4000, "select value saved");

  hcKeys(fx, linkId, "down");
  hcKeys(fx, linkId, "enter");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("多选"), 3000, "multiselect modal");
  hcKeys(fx, linkId, "space");
  hcKeys(fx, linkId, "enter");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("检查* [multiselect] = lint"), 4000, "multiselect value saved");

  hcKeys(fx, linkId, "down");
  hcKeys(fx, linkId, "enter");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("批准* [boolean] = 是"), 3000, "boolean toggled");

  hcKeys(fx, linkId, "s");
  const saved = await waitFor(() => {
    try { return readBoardItem(home, item.id); } catch { return null; }
  }, value => value?.status === "answered", 6000, "item answered from TUI");
  assert.equal(saved && saved.status, "answered");
  assert.equal((saved!.answers as Record<string, unknown>).name, "张三");
  assert.equal((saved!.answers as Record<string, unknown>).note, "中文备注");
  assert.equal((saved!.answers as Record<string, unknown>).pick, "a");
  assert.deepEqual((saved!.answers as Record<string, unknown>).checks, ["lint"]);
  assert.equal((saved!.answers as Record<string, unknown>).ok, true);

  await waitFor(() => existsSync(replyMarker) ? readFileSync(replyMarker, "utf8") : "", text => text.includes("[BOARD_REPLY]") && text.includes(item.id), 10000, "[BOARD_REPLY] delivered to reply terminal");
  const replyText = readFileSync(replyMarker, "utf8");
  assert.match(replyText, /name=张三/);
  assert.match(replyText, /note=中文备注/);
  assert.match(replyText, /pick=a/);
  assert.match(replyText, /checks=lint/);
  assert.match(replyText, /ok=true/);
  await waitFor(async () => {
    try { const itemData = readBoardItem(home, item.id); return itemData.delivery.status; } catch { return "missing"; }
  }, status => status === "delivered", 5000, "delivery status delivered");
  await waitFor(async () => (hcGet(fx, linkId)?.title as string | undefined) ?? "", title => title === "bots-board", 5000, "OSC title restores to bots-board after counts clear");

  // Activity feed toggles to the Mermaid sequence diagram and back to the list.
  hcKeys(fx, linkId, "3");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("g 切图/列表") && screen.includes("[BOARD_REPLY]"), 5000, "feed view shows delivery events");
  hcKeys(fx, linkId, "g");
  await waitFor(() => hcRead(fx, linkId), screen =>
    screen.includes("Mermaid 时序图") && /[┬┴├┤]/.test(screen) && screen.includes("用户"),
  6000, "feed view renders mermaid diagram");
  const feedDiagram = hcRead(fx, linkId);
  assert.equal(/Mermaid 渲染失败/.test(feedDiagram), false, "feed diagram must render without fallback");
  assert.doesNotMatch(feedDiagram, /TypeError|Error:|ReferenceError/);
  hcKeys(fx, linkId, "j");
  hcKeys(fx, linkId, "g");
  await waitFor(() => hcRead(fx, linkId), screen =>
    !screen.includes("Mermaid 时序图") && screen.includes("g 切图/列表") && screen.includes("[BOARD_REPLY]"),
  5000, "feed view returns to event list");
  hcKeys(fx, linkId, "1");
  await waitFor(() => hcRead(fx, linkId), screen => screen.includes("j/k 选卡"), 4000, "return to inbox before quitting");

  // The TUI stayed alive and no longer needs a lease; q exits cleanly and releases the lease.
  assert.equal(hcGet(fx, linkId)?.state, "live");
  hcKeys(fx, linkId, "q");
  await waitFor(async () => {
    const response = await fetch(`${base}/api/health`);
    const data = await response.json() as { activeSessions?: number };
    return data.activeSessions ?? -1;
  }, count => count === 0, 6000, "q exits board-link and releases lease");
  await waitFor(() => hcGet(fx, linkId), value => value === null || value.state !== "live", 5000, "board-link terminal exits");
  assert.ok(terminalIds.length >= 3);
  const finalRead = hcRead(fx, linkId);
  assert.ok(!/ReferenceError|TypeError/.test(finalRead));

  // Explicitly clean up every test terminal and verify no test residue remains in hc.
  const cleanupIds = terminalIds.slice().reverse();
  for (const id of cleanupIds) {
    spawnSync("hc", ["kill", id], { env, encoding: "utf8", timeout: 5000 });
    spawnSync("hc", ["rm", id], { env, encoding: "utf8", timeout: 5000 });
  }
  for (const id of cleanupIds) {
    await waitFor(() => hcGet(fx, id), value => value === null || value.state !== "live", 6000, `test terminal ${id} cleaned up`);
  }
  terminalIds.length = 0;
});

test("real hc PTY smoke: interactive bots inbox renders online and offline cards and exits cleanly", { skip: SKIP }, async t => {
  const fx = fixture(t);
  const { root, home, env } = fx;
  const parentId = startHcTerminal(fx, home, uniqueName("hb-smoke-inbox-parent"), [
    process.execPath, "-e", "setInterval(()=>{},60000)",
  ]);
  const item = createBoardItem({
    home,
    title: "Inbox 冒烟卡片",
    replyTo: parentId,
    fields: [parseFieldSpec("note:text:备注:required")],
    env,
  });

  const isolatedPort = process.env.BOTS_BOARD_PORT && process.env.BOTS_BOARD_PORT !== "4317"
    ? process.env.BOTS_BOARD_PORT
    : String(20000 + (process.pid % 40000));
  const isolatedBoardEnv = [`BOTS_BOARD_HOST=127.0.0.1`, `BOTS_BOARD_PORT=${isolatedPort}`];
  // Online mode: discover the isolated board from workspace server.json.
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: false, env,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  const onlineId = startHcTerminal(fx, home, uniqueName("hb-smoke-inbox"), [
    "/usr/bin/env", `HC_TERMINAL_ID=${parentId}`, ...isolatedBoardEnv, process.execPath, BIN, "inbox", "--home", home,
  ], ["--rm"]);
  await waitFor(() => hcRead(fx, onlineId), screen => screen.includes("herdr-bots inbox") && screen.includes("Inbox 冒烟卡片"), 8000, "online inbox TUI renders card");
  const onlineScreen = hcRead(fx, onlineId);
  assert.match(onlineScreen, /收件箱/);
  assert.match(onlineScreen, /SSE 实时/);
  assert.doesNotMatch(onlineScreen, /TypeError|ReferenceError/);
  hcKeys(fx, onlineId, "w");
  await waitFor(() => hcRead(fx, onlineId), screen => screen.includes("范围: 本工作区") && screen.includes("Inbox 冒烟卡片"), 4000, "online inbox workspace scope");
  hcKeys(fx, onlineId, "q");
  await waitFor(() => hcGet(fx, onlineId), value => value === null || value.state !== "live", 5000, "online inbox exits on q");
  await controller.stop();

  // Offline mode: no running board; read/write directly under the workspace items directory.
  const offlineHome = join(root, "offline-home");
  mkdirSync(offlineHome, { recursive: true });
  setupHome({ homeDir: offlineHome });
  const fake = installFakeHc(root);
  const offlineEnv = fake.env(env);
  const offlineItem = createBoardItem({
    home: offlineHome,
    title: "离线 Inbox 卡片",
    replyTo: parentId,
    fields: [parseFieldSpec("note:text:备注:required")],
    env: offlineEnv,
  });
  const offlineId = startHcTerminal(fx, offlineHome, uniqueName("hb-smoke-offline"), [
    "/usr/bin/env", `HC_TERMINAL_ID=${parentId}`, ...isolatedBoardEnv,
    `PATH=${fake.binDir}:/usr/bin:/bin`,
    `FAKE_HC_STATE=${join(root, "fake-hc-state.json")}`,
    `FAKE_HC_LOG=${join(root, "fake-hc-log.jsonl")}`,
    process.execPath, BIN, "inbox", "--home", offlineHome,
  ], ["--rm"]);
  await waitFor(() => hcRead(fx, offlineId), screen => screen.includes("herdr-bots inbox") && screen.includes("离线 Inbox 卡片") && screen.includes("离线模式"), 8000, "offline inbox TUI renders card");
  const offlineScreen = hcRead(fx, offlineId);
  assert.match(offlineScreen, /收件箱/);
  assert.doesNotMatch(offlineScreen, /TypeError|ReferenceError/);
  hcKeys(fx, offlineId, "q");
  await waitFor(() => hcGet(fx, offlineId), value => value === null || value.state !== "live", 5000, "offline inbox exits on q");
  assert.equal(item.id.length > 0 && offlineItem.id.length > 0, true);
});
