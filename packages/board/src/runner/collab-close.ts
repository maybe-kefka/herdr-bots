import { settleClosedWorker } from "@herdr-bots/collab/worker-close";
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
        settleClosedWorker(detail, self.address);
      },
    },
  });
}
