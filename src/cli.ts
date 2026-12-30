import { createBotsProgram, runBotsCli } from "@herdr-bots/cli";
import { registerCommands } from "./commands/index.js";
import { renderManual } from "./workspace/skill-manual.js";
import { sessionProfileFromEnv } from "./workspace/session-profile.js";

export { confirmCollabDelivery } from "./commands/index.js";

const options = {
  registerCommands,
  manual: (all: boolean) => renderManual(all ? undefined : sessionProfileFromEnv(process.env)),
};

export function createProgram(passthrough: string[] = []) {
  return createBotsProgram(passthrough, options);
}

export function runCli(argv: string[] = process.argv) {
  return runBotsCli(argv, options);
}
