import { executeLaunchPlan as execute, hcGetDetail } from "@herdr-bots/bots/runner";
import { hcAvailable } from "@herdr-bots/hc/cli";
import type { LaunchPlan } from "../types.js";
import { runtimeEntries, withRuntimeEntries } from "../config/runtime-entries.js";
import { boardBridge, type BoardBridge } from "../client/board-client.js";
import { prepareTaskWorkerDispatch } from "@herdr-bots/collab/task-dispatch";
import { recordTaskWorkerDispatch } from "./task-dispatch.js";
import { acquireForegroundBoardLease, acquireManagedBoardLease, connectBoard, executeForegroundAttach } from "./mount.js";

export interface LaunchRuntime {
  isTTY?: boolean;
  env?: NodeJS.ProcessEnv;
  boardBridge?: BoardBridge;
}

export function executeLaunchPlan(plan: LaunchPlan, jsonReceipt = false, runtime: LaunchRuntime = {}): number {
  const env = runtime.env ?? process.env;
  let dispatch: ReturnType<typeof prepareTaskWorkerDispatch>;
  let connection: ReturnType<typeof connectBoard>;
  let release: ReturnType<typeof acquireForegroundBoardLease>;
  return withRuntimeEntries(runtimeEntries(), () => execute(plan, jsonReceipt, {
    isTTY: runtime.isTTY,
    beforeLaunch() {
      dispatch = prepareTaskWorkerDispatch(plan, env);
      connection = connectBoard(plan, runtime.boardBridge ?? boardBridge, env);
    },
    prepareChildEnv(childEnv) {
      // Nested commands use the same discovery settings. Session identity comes from the plan.
      for (const key of ["BOTS_BOARD_HOST", "BOTS_BOARD_PORT", "BOTS_BOARD_PUBLIC_URL", "BOTS_BOARD_NO_OPEN",
        "BOTS_BOARD_DELIVERY_TIMEOUT_MS"]) {
        if (env[key] !== undefined) childEnv[key] = env[key];
      }
    },
    foreground(childEnv, interactive) {
      if (connection && plan.board.attach && interactive && hcAvailable({ env: childEnv })) {
        return executeForegroundAttach(plan, childEnv, connection);
      }
      release = acquireForegroundBoardLease(connection);
    },
    afterLaunch() { release?.(); },
    terminalStarted(terminalRef, childEnv) {
      acquireManagedBoardLease({ connection, terminalRef, env: childEnv });
    },
    backgroundReady(address) {
      if (dispatch) recordTaskWorkerDispatch(dispatch, address ?? hcGetDetail(plan.terminalName)?.address ?? null);
    },
    receiptFields: () => ({ board: plan.board }),
  }));
}
