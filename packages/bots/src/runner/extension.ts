import type { AdapterBuildOptions } from "../adapters/index.js";
import type { LoadedConfig } from "../config/local-config.js";
import type { BotDefinition, EffectiveSettings, ResolvedLaunch, SessionPromptProfile, TeamMember } from "../types.js";
import type { sessionProfile } from "../workspace/session-profile.js";

export interface LaunchContext {
  home: string;
  callerCwd: string;
  config: LoadedConfig;
  settings: EffectiveSettings;
  bot: BotDefinition;
  team?: TeamMember;
  launch: ResolvedLaunch;
  topLevel: boolean;
  continuingSession: boolean;
  facts: Parameters<typeof sessionProfile>[0];
  env: NodeJS.ProcessEnv;
}

/** Supplied by a trusted host after the caller's spawn, mode and passthrough checks. */
export interface LaunchExtension<Preview extends object = object>
  extends Pick<AdapterBuildOptions, "extraSessionRules" | "extraSkillDirs" | "planRules" | "adapterFields"> {
  extraEnv?: Readonly<Record<string, string>>;
  extraLabels?: Readonly<Record<string, string>>;
  /** Map command names to absolute local Node entry paths. */
  extraBinShims?: Readonly<Record<string, string>>;
  preview?: Preview;
  parentId?: string | null;
  envelopeFields?: readonly string[];
  sessionKey?: string;
  sessionSubdir?: string;
  sessionProfile?: SessionPromptProfile;
}
