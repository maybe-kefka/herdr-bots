import { dirname, resolve } from "node:path";
import {
  loadConfig as load, resolveSettingLayers as layers, resolveSettings as resolveCoreSettings,
  withConfigExtension, type ConfigExtension, type SettingsContext,
} from "@herdr-bots/bots/config";
import { expandTilde, getBot as get, listBotsWithErrors as list, normalizeHomePath, parseBotRef as parse } from "@herdr-bots/bots/workspace";
import type { BotDefinition, EffectiveSettings } from "../types.js";
import type { HomeInput, RoleKey } from "@herdr-bots/bots/types";
import type { BoardConfigLayer, LoadedConfig } from "./types.js";
import { normalizeBoardHost, normalizeBoardPort, normalizeBoardPublicUrl } from "./board-address.js";

export type { BoardConfigLayer, LoadedConfig } from "./types.js";

const extension: ConfigExtension = {
  bot(raw, file) {
    if (raw.board !== undefined && typeof raw.board !== "boolean") {
      throw new Error(`Invalid board in ${file}: expected a boolean.`);
    }
    return { board: raw.board ?? null };
  },
  setting(key, value, invalid) {
    if (key !== "board") return false;
    if (typeof value !== "boolean") invalid("expected a boolean");
    return true;
  },
  section(key, value, { file, hasProtoKey, invalid }) {
    if (key !== "board") return;
    if (hasProtoKey) invalid("board.__proto__", "reserved property");
    return { board: parseBoard(value, file, invalid) };
  },
  effective: boardSettings,
};

function parseBoard(value: unknown, file: string, invalid: (key: string, reason: string) => never) {
  function boardValue<T>(key: string, read: () => T): T {
    try {
      return read();
    } catch (error) {
      invalid(key, error instanceof Error ? error.message : String(error));
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("board", "expected an object");
  const result: BoardConfigLayer = {};
  for (const [name, field] of Object.entries(value)) {
    const at = `board.${name}`;
    if (name === "host") {
      result.host = boardValue(at, () => normalizeBoardHost(field));
    } else if (name === "port") {
      result.port = boardValue(at, () => normalizeBoardPort(field));
    } else if (name === "publicUrl") {
      result.publicUrl = boardValue(at, () => normalizeBoardPublicUrl(field));
    } else if (name === "defaultWorkspace") {
      if (field === null) {
        result.defaultWorkspace = null;
      } else if (typeof field !== "string" || !field || field !== field.trim() || /[\x00-\x1f\x7f]/.test(field)) {
        invalid(at, "expected a non-empty directory path without surrounding whitespace or null");
      } else {
        result.defaultWorkspace = normalizeHomePath(resolve(dirname(file), expandTilde(field)));
      }
    } else {
      invalid(at, "unknown setting");
    }
  }
  return result;
}

function boardSettings({ config, bot, ref, role, sources }: SettingsContext) {
  const { board } = resolveSettingLayers(config, ref, role);
  if (board) sources.board = board.source;
  const fallback = "board" in bot && typeof bot.board === "boolean" ? bot.board : null;
  return { board: board ? board.value : fallback };
}

export function withBoardConfig<T>(run: () => T): T {
  return withConfigExtension(extension, run);
}

export function bindBoardConfig<Args extends unknown[], Result>(fn: (...args: Args) => Result) {
  return (...args: Args) => withBoardConfig(() => fn(...args));
}

export const getBot: (...args: Parameters<typeof get>) => BotDefinition = bindBoardConfig(get);
export const listBotsWithErrors = bindBoardConfig(list);
export const parseBotRef = bindBoardConfig(parse);

export function loadConfig(homeOpts?: HomeInput, candidate?: string): LoadedConfig {
  return withBoardConfig(() => load(homeOpts, candidate));
}

export function resolveBoardConfig(config: LoadedConfig): BoardConfigLayer {
  const result: BoardConfigLayer = {};
  for (const layer of config.layers) {
    const entry = layer.board;
    if (!entry) continue;
    if (Object.hasOwn(entry, "host")) result.host = entry.host;
    if (Object.hasOwn(entry, "port")) result.port = entry.port;
    if (Object.hasOwn(entry, "publicUrl")) result.publicUrl = entry.publicUrl;
    if (Object.hasOwn(entry, "defaultWorkspace")) result.defaultWorkspace = entry.defaultWorkspace;
  }
  return result;
}

export function resolveSettingLayers(config: LoadedConfig, ref?: string, role?: RoleKey) {
  const { overrides } = layers(config, ref, role);
  let board: { value: boolean | null; source: { file: string; key: string } } | undefined;
  for (const { entry, file, key } of overrides) {
    if (entry && "board" in entry && typeof entry.board === "boolean") {
      board = { value: entry.board, source: { file, key: `${key}.board` } };
    }
  }
  return { overrides, board };
}

export function resolveSettings(config: LoadedConfig, bot: BotDefinition, ref: string, cwd: string, role?: RoleKey): EffectiveSettings {
  const result = withBoardConfig(() => resolveCoreSettings(config, bot, ref, cwd, role));
  if ("board" in result && (typeof result.board === "boolean" || result.board === null)) {
    return { ...result, board: result.board };
  }
  throw new Error("Missing Board settings extension.");
}
