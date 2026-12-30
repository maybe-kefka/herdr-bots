// 文件监听依靠 hc 退出通知。仅投递时，成功静默，异常单独回报直接创建者。
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, rmSync, statSync, watch } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";

const [target, task, notifyOnFailure, ...watcherArgs] = process.argv.slice(2);
let blockedTimeout = 300;
let lockHome = null;
const files = [];
for (const arg of watcherArgs) {
  if (arg.startsWith("--blocked-timeout=")) {
    blockedTimeout = Number(arg.slice("--blocked-timeout=".length));
  } else if (arg.startsWith("--lock-home=")) {
    lockHome = arg.slice("--lock-home=".length);
  } else {
    files.push(arg);
  }
}
const watchers = [];
let events;
let deadline;
let filePoll;
let finished = false;
let delivery = "failed";

function hcTimed(timeout, ...args) {
  const result = spawnSync("hc", args, { encoding: "utf8", timeout });
  if (result.error || result.status !== 0) throw new Error(`hc ${args[0]} failed for ${target}`);
  return result.stdout;
}

function hc(...args) {
  return hcTimed(75000, ...args);
}

function finish(message, code = 0) {
  if (finished) return;
  finished = true;
  clearTimeout(deadline);
  clearInterval(filePoll);
  console.log(`${target} delivery=${delivery} ${message}`);
  for (const watcher of watchers) watcher.close();
  events?.kill();
  process.exitCode = code;
}

function sanitizeReason(message) {
  const text = String(message ?? "unknown error").replace(/\s+/g, " ").trim();
  return text.length > 240 ? `${text.slice(0, 237)}...` : (text || "unknown error");
}

function fail(error) {
  if (finished) return;
  if (delivery !== "sent") {
    try { hc("label", target, `delivery=${delivery}`); } catch { /* 目标可能已经退出 */ }
  }
  finish(`${error.message}. Inspect hc get/read ${target} before retrying.`, 1);
  if (notifyOnFailure && notifyOnFailure !== "-") {
    const reason = sanitizeReason(error instanceof Error ? error.message : error);
    const note = `[DISPATCH] target=${target} watcher=${process.env.HC_TERMINAL_ID} delivery=${delivery} reason=${reason}. Inspect hc get/read ${target} before retrying.`;
    try { hc("send", notifyOnFailure, note, "--json"); }
    catch { console.error("Unable to notify owner. Inspect the original target and watcher."); }
  }
}

function checkFiles() {
  try {
    const ready = files.find(file => {
      const stat = statSync(file, { throwIfNoEntry: false });
      return stat?.isFile() && stat.size > 0;
    });
    if (ready) finish(`handoff=${ready}`);
  } catch (error) { fail(error); }
}

// 订阅后立即读一次当前状态，避免错过启动、解除阻塞或文件生成。
function subscribe() {
  if (events) return;
  events = spawn("hc", ["events", "--terminal", target, "--json"], { stdio: ["ignore", "pipe", "inherit"] });
  events.on("error", fail);
  events.on("exit", () => fail(new Error("Terminal event stream closed")));
  createInterface({ input: events.stdout }).on("line", line => {
    if (deadline || /blocked|error|exited|ended|removed|lost|finished/i.test(line)) checkTarget();
  });
}

function checkTarget() {
  if (finished) return;
  try {
    if (delivery === "sent") checkFiles();
    if (finished) return;
    const current = JSON.parse(hc("get", target, "--json"));
    const state = current.status?.state;
    if (delivery === "sent") {
      if (current.state !== "live" || state === "blocked" || state === "error") {
        finish(`target=${state ?? current.state} before handoff`, 1);
      }
      return;
    }
    if (current.state !== "live" || state === "error") throw new Error(`Target unavailable (${state ?? current.state})`);
    if (current.labels.delivery !== "blocked" || current.turn > 0) {
      delivery = "unknown";
      throw new Error("Target changed during startup");
    }
    if (state === "idle") sendTask();
  } catch (error) { fail(error); }
}

function expandTilde(inputPath) {
  if (inputPath === "~") return homedir();
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) return join(homedir(), inputPath.slice(2));
  return inputPath;
}

function normalizeHomePath(inputPath) {
  const abs = resolve(expandTilde(inputPath));
  return basename(abs) === ".herdr-bots" ? dirname(abs) : abs;
}

function findWorkspaceHome() {
  if (lockHome && lockHome.trim()) return normalizeHomePath(lockHome.trim());
  const envHome = process.env.HERDR_BOTS_HOME;
  if (envHome && envHome.trim()) return normalizeHomePath(envHome.trim());
  const start = resolve(process.cwd());
  const personalMeta = join(homedir(), ".herdr-bots");
  const insidePersonal = start === personalMeta || start.startsWith(`${personalMeta}${sep}`);
  let current = start;
  while (true) {
    if (existsSync(join(current, ".herdr-bots")) && (resolve(current) !== resolve(homedir()) || insidePersonal)) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

// 与 src/runner/collab-hc.ts 的 withLabelLock 共用同一目录、键哈希与超时，避免跨进程读改写丢递增。
function withLabelLock(key, fn) {
  const workspace = findWorkspaceHome();
  const uid = typeof process.getuid === "function" ? process.getuid() : "user";
  const root = workspace
    ? join(workspace, ".herdr-bots", "runtime", "locks")
    : join(tmpdir(), `herdr-bots-locks-${uid}`);
  mkdirSync(root, { recursive: true });
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 20);
  const lockDir = join(root, hash);
  const deadline = Date.now() + 12000;
  while (true) {
    try {
      mkdirSync(lockDir);
      break;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      try {
        if (Date.now() - statSync(lockDir).mtimeMs > 15000) {
          rmSync(lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() > deadline) throw new Error(`Timed out waiting for terminal label lock (${key})`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    return fn();
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}

function bumpInboxSeq() {
  try {
    withLabelLock(`inbox:${target}`, () => {
      const current = JSON.parse(hcTimed(5000, "get", target, "--json"));
      const raw = String(current.labels?.["bots.inbox_seq"] ?? "").trim();
      const parsed = /^[0-9]+$/.test(raw) ? Number(raw) : 0;
      const existing = Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
      const next = existing + 1;
      hcTimed(5000, "label", target, `bots.inbox_seq=${next}`);
    });
  } catch (error) {
    console.error(`Unable to update bots.inbox_seq: ${error instanceof Error ? error.message : error}`);
  }
}

function sendTask() {
  clearTimeout(deadline);
  deadline = undefined;
  // 只有明确回执才标记成功。发送后即使回执丢失也不自动重试。
  delivery = "unknown";
  const receipt = JSON.parse(hc("send", target, task, "--if", "idle", "--json"));
  if (!receipt.started) throw new Error("Task delivery unconfirmed");
  delivery = "sent";
  const watcher = process.env.HC_TERMINAL_ID;
  const proof = watcher ? [`bots.delivery_watcher=${watcher}`, `bots.delivery_ms=${Date.now()}`] : [];
  if (watcher && Number.isSafeInteger(receipt.turn) && receipt.turn >= 0) proof.push(`bots.delivery_turn=${receipt.turn}`);
  hc("label", target, "delivery=sent", ...proof);
  bumpInboxSeq();
  console.log(`Sent [TASK] to ${target}`);
  if (!files.length) return finish("delivery only");
  try {
    for (const dir of new Set(files.map(dirname))) {
      watchers.push(watch(dir, checkFiles).on("error", fail));
    }
  } catch (error) {
    if (error.code !== "ENOSPC") throw error;
    // 共享主机耗尽目录监听配额时，仅轮询指定的交付路径。
    for (const watcher of watchers.splice(0)) watcher.close();
    filePoll = setInterval(checkFiles, 250);
  }
  subscribe();
  checkTarget();
}

try {
  for (const file of files) {
    if (statSync(file, { throwIfNoEntry: false })) throw new Error(`Watch file already exists: ${file}`);
  }
  const ready = JSON.parse(hc("wait", target, "--timeout", "60", "--json"));
  if (ready.status === "blocked") {
    // 提示由操作者处理。原 watcher 仅等待同一终端恢复 idle。
    subscribe();
    hc("label", target, "delivery=blocked");
    console.log(`${target} delivery=blocked waiting up to ${blockedTimeout}s for idle`);
    deadline = setTimeout(() => fail(new Error("Startup blocked timeout")), blockedTimeout * 1000);
    checkTarget();
  } else if (ready.ended && ready.status === "idle") {
    sendTask();
  } else {
    throw new Error(`Target not ready (${ready.status})`);
  }
} catch (error) { fail(error); }
