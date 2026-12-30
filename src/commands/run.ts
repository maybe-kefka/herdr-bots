import type { Command } from "commander";
import pc from "picocolors";
import { registerLaunchCommands } from "@herdr-bots/cli/commands/run";
import type { LaunchPlan } from "../types.js";
import { buildLaunchPlan, executeLaunchPlan } from "../runner/index.js";

function boardReasonLabel(reason: string | undefined): string {
  if (reason === "--no-board") return "--no-board";
  if (reason === "--board") return "--board";
  if (reason === "config") return "config board=false";
  return reason ?? "disabled";
}

function printBoard(plan: LaunchPlan) {
  if (plan.board.enabled) {
    const board = plan.board;
    const parent = board.mount === "board"
      ? `parent=${board.parent ?? "bots-board"} (outlive-parent, no-notify)`
      : board.mount === "agent"
        ? `parent=${board.parent ?? "-"} (preserved)`
        : "parent=-";
    const attach = board.attach ? `attach=${board.attachCommand ?? "hc attach --history 200 <id>"}` : "attach=off";
    const mount = `mount=${board.mount ?? "-"}`;
    const state = board.action === "reuse"
      ? `reuse ${board.url}${board.hostHome ? ` (hostHome=${board.hostHome})` : ""}`
      : "offline";
    console.log(`${pc.dim("board:")}    ${state} [${parent}; ${attach}; ${mount}]`);
  } else {
    const why = boardReasonLabel(plan.board.reason);
    console.log(`${pc.dim("board:")}    disabled (${why})`);
  }
}

export function registerRunCommands(program: Command, passthrough: string[] = []): void {
  registerLaunchCommands<LaunchPlan>(program, passthrough, {
    afterMessage(command) {
      command.option("--task-id <id>", "Bind this launch to a board task (defaults to bots task use) and expose BOTS_TASK_ID/BOTS_TASK_DIR");
    },
    afterOptions(command) {
      command
        .option("--board", "Discover a running Board and expose BOTS_BOARD_URL when connected")
        .option("--no-board", "Skip Board discovery and connection for this launch and its children");
    },
    build(ref, options, flags) {
      return buildLaunchPlan(ref, {
        ...options,
        board: typeof flags.board === "boolean" ? flags.board : undefined,
        taskId: typeof flags.taskId === "string" ? flags.taskId : undefined,
      });
    },
    execute: executeLaunchPlan,
    print: printBoard,
    summary({ board }) {
      const boardAttach = board.attach ? (board.attachCommand ?? "hc attach --history 200 <id>") : "off";
      const boardText = board.enabled
        ? ` board=${board.action}${board.url ? ` ${board.url}` : ""}[parent=${board.parent ?? "-"};attach=${boardAttach};mount=${board.mount ?? "-"}]`
        : ` board=disabled(${boardReasonLabel(board.reason)})`;
      return { fields: { board }, text: boardText };
    },
  });
}
