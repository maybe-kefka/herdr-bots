import type { Command } from "commander";
import { registerAdaptersCommand } from "./adapters.js";
import { registerCollabCommands } from "./collab.js";
import { registerConfigCommand } from "./config.js";
import { registerDocCommand } from "./doc.js";
import { registerExecCommand } from "./exec.js";
import { registerDoctorCommand } from "./doctor.js";
import { registerInitCommand } from "./init.js";
import { registerListCommands } from "./ls.js";
import { registerMemoryCommand } from "./memory.js";
import { registerRepoCommand } from "./repo.js";
import { registerRunCommands } from "./run.js";
import { registerSetupCommand } from "./setup.js";
import { registerSkillsCommand } from "./skills.js";
import { registerToolsCommand } from "./tools.js";

export function registerCommands(program: Command, passthrough: string[] = []): void {
  registerSetupCommand(program);
  registerConfigCommand(program);
  registerListCommands(program);
  registerAdaptersCommand(program);
  registerRunCommands(program, passthrough);
  registerExecCommand(program, passthrough);
  registerCollabCommands(program);
  registerInitCommand(program);
  registerRepoCommand(program);
  registerMemoryCommand(program);
  registerDocCommand(program);
  registerDoctorCommand(program);
  registerSkillsCommand(program);
  registerToolsCommand(program);
}
