import type { Command } from "commander";
import { registerAdaptersCommand } from "./adapters.js";
import { registerArtifactCommand } from "./artifact.js";
import { registerAskCommand } from "./ask.js";
import { registerBoardCommand } from "./board.js";
import { registerCollabCommands } from "./collab.js";
import { registerConfigCommand } from "./config.js";
import { registerDocCommand } from "./doc.js";
import { registerExecCommand } from "./exec.js";
import { registerDoctorCommand } from "./doctor.js";
import { registerInboxCommand } from "./inbox.js";
import { registerInitCommand } from "./init.js";
import { registerListCommands } from "./ls.js";
import { registerMemoryCommand } from "./memory.js";
import { registerRepoCommand } from "./repo.js";
import { registerRunCommands } from "./run.js";
import { registerSetupCommand } from "./setup.js";
import { registerSkillsCommand } from "./skills.js";
import { registerTaskCommands } from "./task.js";
import { registerToolsCommand } from "./tools.js";

export { confirmCollabDelivery } from "../runner/collab-delivery.js";

export function registerCommands(program: Command, passthrough: string[] = []): void {
  registerSetupCommand(program);
  registerTaskCommands(program);
  registerConfigCommand(program);
  registerListCommands(program);
  registerAdaptersCommand(program);
  registerBoardCommand(program);
  registerAskCommand(program);
  registerArtifactCommand(program);
  registerInboxCommand(program);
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
