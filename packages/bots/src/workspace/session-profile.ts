import type { BotMode, SessionPromptProfile, TeamMember } from "../types.js";

export type { SessionPromptProfile } from "../types.js";

interface SessionFacts {
  delegated: boolean;
  mode: BotMode;
  spawnLabel: string;
  canSpawn: boolean;
  team?: Pick<TeamMember, "team" | "role" | "spawn">;
  cli: string | null;
}

export function sessionProfile(facts: SessionFacts): SessionPromptProfile {
  const { team } = facts;
  return {
    audience: facts.delegated ? "delegated" : "top-level",
    mode: facts.mode,
    canSpawn: team ? team.spawn.length > 0 : facts.canSpawn,
    spawnSummary: team ? team.spawn.join(", ") || "false" : facts.spawnLabel,
    team: team ? { team: team.team, role: team.role } : null,
    cli: facts.cli,
  };
}

export function sessionVisibility(profile: SessionPromptProfile) {
  const delegated = profile.audience === "delegated";
  return {
    core: true,
    native: true,
    spawn: profile.canSpawn,
    delegated,
    reply: delegated,
    readOnly: profile.mode === "ro",
  };
}

export function serializeSessionProfile(profile: SessionPromptProfile): string {
  return JSON.stringify({ version: 1, ...profile });
}

/** Display hints only. Authorization must use live policy. */
export function sessionProfileFromEnv(env: NodeJS.ProcessEnv): SessionPromptProfile | undefined {
  if (!env.BOTS_SESSION_PROFILE) return undefined;
  let value;
  try {
    value = JSON.parse(env.BOTS_SESSION_PROFILE);
  } catch {
    return undefined;
  }
  if (value?.version !== 1) return undefined;
  const { audience, mode, canSpawn, spawnSummary, team, cli } = value;
  if ((audience !== "top-level" && audience !== "delegated") ||
      (mode !== "ro" && mode !== "rw") ||
      typeof canSpawn !== "boolean" || typeof spawnSummary !== "string" ||
      (team !== null && (typeof team?.team !== "string" || typeof team?.role !== "string")) ||
      (cli !== null && typeof cli !== "string")) return undefined;
  return {
    audience, mode, canSpawn, spawnSummary, team: team && { team: team.team, role: team.role }, cli,
  };
}
