import type * as Core from "@herdr-bots/bots/config";

export type { LaunchConfig, RoleKey, SkillSelection } from "@herdr-bots/bots/config";
export type { EffectiveSettings, LocalSettings, SettingsInput } from "../types.js";

export interface BoardConfigLayer {
  host?: string;
  port?: number;
  publicUrl?: string | null;
  defaultWorkspace?: string | null;
}

export interface LaunchSettings extends Core.LaunchSettings { board?: boolean }
export interface BotOverride extends Core.BotOverride { board?: boolean }
export interface RoleOverride extends Core.RoleOverride { board?: boolean }

export interface ConfigDocument extends Core.ConfigDocument {
  board?: BoardConfigLayer;
  defaults?: LaunchSettings;
  bots?: Record<string, BotOverride>;
  roles?: Record<string, RoleOverride>;
}

export interface Layer extends ConfigDocument { file: string }
export interface LoadedConfig extends Core.LoadedConfig { layers: Layer[] }
