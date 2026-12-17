// 文件监听依靠 hc 退出通知。仅投递时，成功静默，异常单独回报直接创建者。
import { spawn, spawnSync } from "node:child_process";
import { statSync, watch } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline";

const [target, task, notifyOnFailure, ...files] = process.argv.slice(2);
const watchers = [];
let events;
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

function monitor() {
  for (const dir of new Set(files.map(dirname))) {
    watchers.push(watch(dir, checkFiles).on("error", fail));
  }
  // 订阅后再检查当前状态，覆盖投递与开始监听之间已写入的文件。
  events = spawn("hc", ["events", "--terminal", target, "--json"], { stdio: ["ignore", "pipe", "inherit"] });
  events.on("error", fail);
  events.on("exit", () => fail(new Error("Terminal event stream closed")));
  function checkTarget() {
    if (finished) return;
    checkFiles();
    if (finished) return;
    try {
      const current = JSON.parse(hc("get", target, "--json"));
      if (current.state !== "live" || ["blocked", "error"].includes(current.status?.state)) {
        finish(`target=${current.status?.state ?? current.state} before handoff`, 1);
      }
    } catch (error) { fail(error); }
  }
  createInterface({ input: events.stdout }).on("line", line => {
    if (/blocked|error|exited|ended|removed|lost|finished/i.test(line)) checkTarget();
  });
  checkTarget();
}

try {
  for (const file of files) {
    if (statSync(file, { throwIfNoEntry: false })) throw new Error(`Watch file already exists: ${file}`);
  }
  const ready = JSON.parse(hc("wait", target, "--timeout", "60", "--json"));
  if (!ready.ended || ready.status !== "idle") throw new Error(`Target not ready (${ready.status})`);
  delivery = "unknown";
  const receipt = JSON.parse(hc("send", target, task, "--if", "idle", "--json"));
  if (!receipt.started) throw new Error("Task delivery unconfirmed");
  delivery = "sent";
  hc("label", target, "delivery=sent");
  console.log(`Sent [TASK] to ${target}`);
  if (files.length) monitor();
  else finish("delivery only");
} catch (error) { fail(error); }
