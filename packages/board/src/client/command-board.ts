import { loadConfig, resolveSettingLayers, parseBotRef, getBot } from "../config/local-config.js";
import { isRecord } from "@herdr-bots/protocol/types";
import { isTaskId, type TaskActorResolution } from "@herdr-bots/protocol/tasks";
import type { BoardBridge } from "./board-client.js";
import type { BoardServerInfo } from "./types.js";
import { assertBoardProtocol } from "./health.js";

type CommandRequest = { path: string; label: string } & (
  | { method: "GET"; body?: never }
  | { method: "POST" | "DELETE"; body: Record<string, unknown> }
);


// Discovery is the only offline decision. A missing response can follow a committed write.
export async function commandRequest(bridge: BoardBridge, info: BoardServerInfo, request: CommandRequest) {
  const { method, path, label, body } = request;
  const result = await bridge.request(info, method, path, body, 60000);
  if (result.ok && isRecord(result.data)) return result.data;
  const error = result.ok ? `Invalid Board ${label} response`
    : isRecord(result.data) && typeof result.data.error === "string" ? result.data.error
    : result.error || `${label} failed (HTTP ${result.status})`;
  if (method === "POST" && (!result.status || result.ok || result.status >= 500)) {
    throw new Error(`${error}. Verify the result before retrying ${label}.`);
  }
  throw new Error(error);
}

export async function commandTaskId(
  bridge: BoardBridge, info: BoardServerInfo,
  { actor, binding, mode = "command" }: {
    actor: TaskActorResolution; binding?: string; mode?: "command" | "standalone";
  },
) {
  if (!actor.agent || !actor.hcTerminalId) return binding;
  const data = await commandRequest(bridge, info, {
    method: "POST", path: "/api/task-context/resolve", label: "task context",
    body: { actor, binding, mode },
  });
  if (data.taskId === null) return undefined;
  if (!isTaskId(data.taskId)) throw new Error("Invalid task context response");
  return data.taskId;
}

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

export async function assertBoardConnection(bridge: BoardBridge, info: BoardServerInfo): Promise<void> {
  const health = await bridge.request(info, "GET", "/api/health");
  if (!health.ok || !isRecord(health.data)) {
    const detail = health.error || `HTTP ${health.status}`;
    throw new Error(`Board health check failed (${detail}). Restart the Board and retry.`);
  }
  assertBoardProtocol(health.data);
}

export async function connectCommandBoard(options: Parameters<typeof discoverCommandBoard>[0]) {
  const board = await discoverCommandBoard(options);
  if (board.info) {
    await assertBoardConnection(options.bridge, board.info);
    if (!await options.bridge.register(board.info, options.home)) {
      throw new Error("Board workspace registration failed. Verify the connection and credentials.");
    }
  }
  return board;
}
