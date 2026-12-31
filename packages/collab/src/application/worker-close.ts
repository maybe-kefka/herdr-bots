import { closeTaskWorker } from "../task/reports.js";
import { taskStoreHomeFromEnv } from "../task/workers.js";

export function settleClosedWorker(
  detail: { readonly address: string; readonly labels: Record<string, string> },
  selfTerminalId: string,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const home = taskStoreHomeFromEnv(env);
  const taskId = detail.labels.task || env.BOTS_TASK_ID;
  if (home && taskId) closeTaskWorker({ home, taskId, terminalId: detail.address }, selfTerminalId);
}
