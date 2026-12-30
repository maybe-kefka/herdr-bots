import { loadPeers as coreLoadPeers, parseBotRef as coreParseBotRef } from "@herdr-bots/bots/workspace";
import { bindBoardConfig } from "../config/local-config.js";

export const loadPeers = bindBoardConfig(coreLoadPeers);
export const parseBotRef = bindBoardConfig(coreParseBotRef);

export { looksLikePath } from "@herdr-bots/bots/workspace";
