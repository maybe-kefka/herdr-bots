import { join } from "node:path";
import { boardPaths } from "@herdr-bots/collab/paths";
import { DEFAULT_BOARD_PORT } from "../config/board-address.js";

export function defaultBoardPort(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.BOTS_BOARD_PORT;
  if (typeof raw !== "string" || !raw.trim()) return DEFAULT_BOARD_PORT;
  const value = Number(raw.trim());
  return Number.isInteger(value) && value >= 1 && value <= 65535 ? value : DEFAULT_BOARD_PORT;
}

export function boardServicePaths(home: string) {
  const { dir } = boardPaths(home);
  return { dir, serverFile: join(dir, "server.json"), lockFile: join(dir, "start.lock") };
}
