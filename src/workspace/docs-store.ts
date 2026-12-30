import {
  readBotMemory as coreReadBotMemory, writeBotMemory as coreWriteBotMemory,
  readBotDoc as coreReadBotDoc, writeBotDoc as coreWriteBotDoc,
} from "@herdr-bots/bots/workspace";
import { bindBoardConfig } from "../config/local-config.js";

export const readBotMemory = bindBoardConfig(coreReadBotMemory);
export const writeBotMemory = bindBoardConfig(coreWriteBotMemory);
export const readBotDoc = bindBoardConfig(coreReadBotDoc);
export const writeBotDoc = bindBoardConfig(coreWriteBotDoc);

export { assertCanWriteTracked, resolveMemoryFile } from "@herdr-bots/bots/workspace";
