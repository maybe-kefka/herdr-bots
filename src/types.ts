import type * as Core from "@herdr-bots/bots/types";

export type * from "@herdr-bots/bots/types";
export type { SessionContext, SessionLookup, SessionParseInput } from "./types/observability.js";

export interface BotDefinition extends Core.BotDefinition {
  board?: boolean | null;
}

export interface LocalSettings extends Core.LocalSettings {
  board?: boolean | null;
}

export interface EffectiveSettings extends Core.EffectiveSettings {
  board: boolean | null;
}

export type SettingsInput = LocalSettings | EffectiveSettings;

export type BoardPlanReason = "default" | "--board" | "--no-board" | "config" | "BOTS_NO_BOARD";
export type BoardMountMode = "board" | "agent" | null;

export interface BoardPlanState {
  enabled: boolean;
  action: "disabled" | "reuse" | "offline";
  running: boolean;
  url: string | null;
  hostHome: string | null;
  host: string;
  port: number;
  publicUrl: string | null;
  pid?: number;
  hcTerminal?: string | null;
  source?: string;
  sources?: { file: string; key: string } | null;
  reason?: BoardPlanReason;
  topLevel?: boolean;
  mount?: BoardMountMode;
  parent?: string | null;
  attach?: boolean;
  attachCommand?: string | null;
}

export interface SessionPromptProfile extends Core.SessionPromptProfile {
  taskRole: "owner-resident" | "owner-per-task" | "worker" | "none";
  taskId: string | null;
  boardEnabled: boolean;
}

export interface AdapterBuildInput extends Core.AdapterBuildInput {
  bot: BotDefinition;
  sessionProfile: SessionPromptProfile;
  boardEnabled?: boolean;
}

export interface LaunchPlan extends Core.LaunchPlan {
  sessionProfile: SessionPromptProfile;
  config: EffectiveSettings;
  bot: BotDefinition;
  board: BoardPlanState;
  boardMount: boolean;
  taskId?: string;
  taskDir?: string;
  workerTaskHome?: string;
}
