import type { Command } from "commander";
import { registerAdaptersCommand } from "./adapters.js";
import { registerConfigCommand } from "./config.js";
import { registerDocCommand } from "./doc.js";
import { registerDoctorCommand } from "./doctor.js";
import { registerInitCommand } from "./init.js";
import { registerListCommands } from "./ls.js";
import { registerMemoryCommand } from "./memory.js";
import { registerRepoCommand } from "./repo.js";
import { registerRunCommands } from "./run.js";
import { registerSetupCommand } from "./setup.js";

export function registerCommands(program: Command): void {
  registerSetupCommand(program);
  registerConfigCommand(program);
  registerListCommands(program);
  registerAdaptersCommand(program);
  registerRunCommands(program);
  registerInitCommand(program);
  registerRepoCommand(program);
  registerMemoryCommand(program);
  registerDocCommand(program);
  registerDoctorCommand(program);
}
