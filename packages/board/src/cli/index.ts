import { Command } from "commander";
import { registerArtifactCommand } from "./artifact.js";
import { registerAskCommand } from "./ask.js";
import { registerBoardCommand } from "./board.js";
import { registerInboxCommand } from "./inbox.js";
import { registerLaunchCommand } from "./launch.js";
import { registerInitCommand, registerSetupCommand } from "./setup.js";
import { registerTaskCommands } from "./task.js";
import { registerWorkerCommands } from "./workers.js";
import { runtimeEntries, withRuntimeEntries } from "../config/runtime-entries.js";

export function createBoardProgram(): Command {
  const program = new Command().name("board").showHelpAfterError("(add --help for usage information)");
  registerBoardCommand(program);
  registerSetupCommand(program);
  registerInitCommand(program);
  registerTaskCommands(program);
  registerWorkerCommands(program);
  registerLaunchCommand(program.command("launch <target>", { hidden: true }), "quick");
  registerAskCommand(program);
  registerInboxCommand(program);
  registerArtifactCommand(program);
  // Both the root service and the interactive inbox accept workspace flags. Keep
  // explicit parent options when Commander dispatches to a nested command.
  program.hook("preAction", (_, command) => {
    for (let parent = command.parent; parent; parent = parent.parent) {
      for (const key of ["home", "global", "storeHome", "json"]) {
        if (parent.getOptionValueSource(key) === "cli" && command.getOptionValueSource(key) !== "cli") {
          command.setOptionValueWithSource(key, parent.getOptionValue(key), "cli");
        }
      }
    }
  });
  return program.enablePositionalOptions();
}

export async function runBoardCli(argv = process.argv): Promise<void> {
  try {
    await withRuntimeEntries(runtimeEntries(), () => createBoardProgram().parseAsync(argv));
  } catch (error) {
    console.error(`board: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
