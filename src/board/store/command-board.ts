import { loadConfig, resolveSettingLayers } from "../../config/local-config.js";
import { parseBotRef } from "../../workspace/peers.js";
import { getBot } from "../../workspace/registry.js";
import type { BoardBridge } from "./board-client.js";

function enabledForCaller(home: string, env: NodeJS.ProcessEnv): boolean {
  const config = loadConfig(home);
  const ref = env.BOTS_CURRENT_BOT_REF?.trim() || env.BOTS_CURRENT_BOT?.trim();
  const team = env.BOTS_CURRENT_TEAM;
  const role = env.BOTS_CURRENT_ROLE;
  const { board } = resolveSettingLayers(config, ref, team && role ? { team, role } : undefined);
  if (board) return board.value !== false;
  if (!ref) return true;
  try {
    const bot = parseBotRef(env.BOTS_CURRENT_BOT || ref, { homeOpts: home });
    return getBot(bot.botName, bot.targetHome).board !== false;
  } catch {
    // A bound terminal can outlive its Bot definition or use another task store.
    return true;
  }
}

// A bound Handler can store its Task in another workspace. Connection policy stays with the caller.
export async function discoverCommandBoard(options: {
  home: string;
  storeHome?: string;
  boardEnabled?: boolean;
  bridge: BoardBridge;
}) {
  const { home, storeHome = home, boardEnabled, bridge } = options;
  const env = process.env;
  const enabled = boardEnabled !== false && env.BOTS_NO_BOARD !== "1" && enabledForCaller(home, env);
  const discovery = enabled ? await bridge.discover(storeHome, { env }) : null;
  const info = discovery?.running ? discovery.info ?? null : null;
  return { enabled, info };
}
