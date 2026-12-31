import { ensureTmpdir } from "../../scripts/tmpdir.mjs";

export function isInheritedEnvKey(key) {
  return /^BOTS_/i.test(key) || key.toUpperCase() === "HERDR_BOTS_HOME";
}

export function cleanInheritedEnv(env = process.env) {
  const removed = [];
  for (const key of Object.keys(env)) {
    if (!isInheritedEnvKey(key)) continue;
    delete env[key];
    removed.push(key);
  }
  return removed;
}

cleanInheritedEnv();
ensureTmpdir();
// Node reads NODE_V8_COVERAGE at startup, so this worker keeps reporting its own coverage.
// Clear the inherited value so spawned test children never write into the reporter's directory.
delete process.env.NODE_V8_COVERAGE;
// 隔离宿主终端身份与默认看板端口，使 Bot 会话内和宿主已有真实看板时的单测保持确定性。
delete process.env.HC_TERMINAL_ID;
delete process.env.HC_SCOPE;
// A test runner gives concurrent workers distinct slots. Stay below the usual ephemeral range.
const slot = Number(process.env.NODE_TEST_WORKER_ID);
const seed = slot ? process.ppid + slot : process.pid;
process.env.BOTS_BOARD_PORT = String(20000 + (seed % 12000));
