import type { EffectiveSettings, LocalSettings, LocalSpawnPolicy, ResolvedLaunch, RoleKey, SettingsInput, SkillSelection } from "../types.js";

export type { EffectiveSettings, LocalSettings, RoleKey, SettingsInput, SkillSelection };

export interface BoardConfigLayer {
  host?: string;
  port?: number;
  publicUrl?: string | null;
  defaultWorkspace?: string | null;
}

export interface LaunchConfig {
  cli: string;
  model?: string | null;
  provider?: string | null;
  thinking?: string | null;
  command?: string;
  env?: Record<string, string>;
  args?: string[];
  fallback?: Array<LaunchConfig | string>;
}

export interface LaunchSettings extends LocalSettings {
  launch?: LaunchConfig | string;
}

export interface BotOverride extends LaunchSettings {
  spawn?: LocalSpawnPolicy;
}

export interface RoleOverride extends LaunchSettings {
  bot?: string;
}

export interface ConfigDocument {
  trustedRoots?: string[];
  peers?: Record<string, string>;
  board?: BoardConfigLayer;
  extends?: string | string[];
  launches?: Record<string, LaunchConfig>;
  defaults?: LaunchSettings;
  bots?: Record<string, BotOverride>;
  roles?: Record<string, RoleOverride>;
}

export interface Layer extends ConfigDocument {
  file: string;
}

export interface LoadedConfig {
  file: string;
  layers: Layer[];
  launches: Map<string, ResolvedLaunch>;
  namedLaunches: Map<string, ResolvedLaunch>;
}
