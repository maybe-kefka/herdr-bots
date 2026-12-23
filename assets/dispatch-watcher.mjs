// 文件监听依靠 hc 退出通知。仅投递时，成功静默，异常单独回报直接创建者。
import { spawn, spawnSync } from "node:child_process";
import { statSync, watch } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline";

const [target, task, notifyOnFailure, ...files] = process.argv.slice(2);
const blockedTimeout = files[0]?.startsWith("--blocked-timeout=")
  ? Number(files.shift().split("=")[1]) : 300;
const watchers = [];
let events;
let deadline;
let filePoll;
let finished = false;
let delivery = "failed";

function hc(...args) {
  const result = spawnSync("hc", args, { encoding: "utf8", timeout: 75000 });
  if (result.error || result.status !== 0) throw new Error(`hc ${args[0]} failed for ${target}`);
  return result.stdout;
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

function fail(error) {
  if (finished) return;
  if (delivery !== "sent") {
    try { hc("label", target, `delivery=${delivery}`); } catch { /* 目标可能已经退出 */ }
  }
  finish(`${error.message}. Inspect hc get/read ${target} before retrying.`, 1);
  if (notifyOnFailure && notifyOnFailure !== "-") {
    const note = `[DISPATCH] target=${target} watcher=${process.env.HC_TERMINAL_ID} delivery=${delivery}. Check hc get/read before retrying.`;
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

function sendTask() {
  clearTimeout(deadline);
  deadline = undefined;
  // 只有明确回执才标记成功。发送后即使回执丢失也不自动重试。
  delivery = "unknown";
  const receipt = JSON.parse(hc("send", target, task, "--if", "idle", "--json"));
  if (!receipt.started) throw new Error("Task delivery unconfirmed");
  delivery = "sent";
  hc("label", target, "delivery=sent");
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
