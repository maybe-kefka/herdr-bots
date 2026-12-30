import { editLaunch as edit } from "@herdr-bots/cli/commands/config";
import { bindBoardConfig } from "../config/local-config.js";

export { saveConfig, validateNewLaunch, launchOptions, registerConfigCommand } from "@herdr-bots/cli/commands/config";
export const editLaunch = bindBoardConfig(edit);
