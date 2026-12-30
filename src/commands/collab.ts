import type { Command } from "commander";
import { registerCollabCommands as register } from "@herdr-bots/cli/commands/collab";
import { executeClose } from "../runner/collab-close.js";
import { executeReply, executeSend } from "../runner/collab.js";

export function registerCollabCommands(program: Command): void {
  register(program, { executeClose, executeReply, executeSend });
}
