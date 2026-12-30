import {
  loadBotFromDir as coreLoadBotFromDir, listBotsWithErrors as coreListBotsWithErrors,
  listBots as coreListBots, getBot as coreGetBot,
} from "@herdr-bots/bots/workspace";
import type { BotDefinition } from "../types.js";
import { bindBoardConfig } from "../config/local-config.js";

export const loadBotFromDir = bindBoardConfig(coreLoadBotFromDir);
export const listBotsWithErrors = bindBoardConfig(coreListBotsWithErrors);
export const listBots = bindBoardConfig(coreListBots);
export const getBot: (...args: Parameters<typeof coreGetBot>) => BotDefinition = bindBoardConfig(coreGetBot);

export { validateBotName, LOCAL_INSTRUCTIONS, migrateBotInstructions } from "@herdr-bots/bots/workspace";
export type { BotLoadFailure } from "@herdr-bots/bots/workspace";
