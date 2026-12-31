import { closeTaskWorker, taskStoreHomeFromEnv } from "@herdr-bots/collab/task-workers";
import {
  executeClose as close, type CloseOutcome as Outcome, type CloseResult as Result, type CloseStage as Stage,
} from "@herdr-bots/bots/runner";
import { isInfrastructureTerminal } from "./collab-hc.js";

export type CloseStage = Stage | "task";
export type CloseResult = Result<"task">;
export type CloseOutcome = Outcome<"task">;

export async function executeClose(tokens: string[], options: { tree?: boolean } = {}): Promise<CloseOutcome> {
  return close(tokens, options, {
    isProtected: isInfrastructureTerminal,
    afterClose: {
      stage: "task",
      run(detail, self) {
        const home = taskStoreHomeFromEnv();
        const taskId = detail.labels.task || process.env.BOTS_TASK_ID;
        if (home && taskId) closeTaskWorker({ home, taskId, terminalId: detail.address }, self.address);
      },
    },
  });
}
