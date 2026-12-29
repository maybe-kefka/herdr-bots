import { hcRun } from "../hc/cli.js";
import type { BoardTerminalView } from "../shared/terminal-types.js";
import { currentTaskOwner, isTaskTerminalOutputVisible, type TaskRecord } from "../shared/tasks.js";
import { appendOwnerLaunchFailure, isRecord, listTasks } from "../store/index.js";

const ANSI_PATTERN = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

function readTerminalFailureExcerpt(terminalId: string, env: NodeJS.ProcessEnv): string {
  const res = hcRun(["read", terminalId, "--lines", "12"], { env, timeout: 1200 });
  if (res.error || res.status !== 0) return "";
  let raw = res.stdout ?? "";
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && typeof parsed.text === "string") raw = parsed.text;
  } catch { /* plain text */ }
  const cleaned = raw
    .replace(ANSI_PATTERN, "")
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .slice(-4)
    .join(" | ");
  return cleaned.length > 360 ? `${cleaned.slice(0, 357)}...` : cleaned;
}

function alreadyRecordedFailure(task: TaskRecord, epoch: number, terminalId: string): boolean {
  return task.timeline.some(event => {
    if (event.kind === "reply" && event.epoch === epoch) return true;
    if (event.kind !== "launch_failed") return false;
    if (event.epoch !== undefined && event.epoch !== epoch) return false;
    return !event.terminalId || event.terminalId === terminalId;
  });
}

function formatTerminalFailureMessage(
  terminalId: string,
  view: BoardTerminalView,
  excerpt: string,
): string {
  const reasons: string[] = [];
  if (view.labels.delivery === "failed") reasons.push("投递失败 (delivery=failed)");
  if (view.exitCode !== null && view.exitCode !== 0) reasons.push(`退出码 ${view.exitCode}`);
  const summary = reasons.length > 0 ? reasons.join("，") : "终端异常退出";
  return excerpt
    ? `Owner 终端 ${terminalId} 启动失败（${summary}）：${excerpt}`
    : `Owner 终端 ${terminalId} 启动失败（${summary}）`;
}

export function syncFailedTaskOwners(options: {
  home: string;
  terminals: readonly BoardTerminalView[];
  env: NodeJS.ProcessEnv;
  hcEnabled: boolean;
}): TaskRecord[] {
  if (options.terminals.length === 0) return [];
  const byAddress = new Map<string, BoardTerminalView>();
  for (const view of options.terminals) {
    byAddress.set(view.address, view);
  }
  const updated: TaskRecord[] = [];
  for (const task of listTasks(options.home)) {
    if (task.status === "done") continue;
    let owner;
    try {
      owner = currentTaskOwner(task);
    } catch {
      continue;
    }
    if (!owner.terminalId) continue;
    const view = byAddress.get(owner.terminalId);
    if (!view) continue;
    const deliveryFailed = view.labels.delivery === "failed";
    const nonZeroExit = view.state === "finished" && view.exitCode !== null && view.exitCode !== 0;
    if (!deliveryFailed && !nonZeroExit) continue;
    if (alreadyRecordedFailure(task, owner.epoch, owner.terminalId)) continue;
    const excerpt = options.hcEnabled && isTaskTerminalOutputVisible(owner)
      ? readTerminalFailureExcerpt(owner.terminalId, options.env)
      : "";
    const message = formatTerminalFailureMessage(owner.terminalId, view, excerpt);
    try {
      const next = appendOwnerLaunchFailure(options.home, task, message, owner.name, {
        terminalId: owner.terminalId,
        exitCode: view.exitCode,
      });
      updated.push(next);
    } catch { /* ignore transient store errors */ }
  }
  return updated;
}
