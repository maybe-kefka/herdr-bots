import type { Command } from "commander";
import { registerSetup } from "@herdr-bots/cli/commands/setup";
import { setupHome } from "../runner/setup.js";

export function registerSetupCommand(program: Command): void {
  registerSetup(program, {
    addTemplates(command) {
      command
        .option("--with-supervisor", "Scaffold a resident handler for delivery, coordination and review (rw, spawn=self)", false)
        .option("--with-router", "Scaffold a per-task routing handler (ro, spawn=false)", false);
    },
    setup(options, flags) {
      return setupHome({ ...options, withSupervisor: Boolean(flags.withSupervisor), withRouter: Boolean(flags.withRouter) });
    },
    print(result) {
      if (result.createdSupervisor) {
        console.log(`Created supervisor handler: ${result.botsDir}/supervisor`);
      }
      if (result.createdRouter) {
        console.log(`Created router handler: ${result.botsDir}/router`);
      }
    },
  });
}
