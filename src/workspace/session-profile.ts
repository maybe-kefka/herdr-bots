import type { BotMode, SessionPromptProfile, TaskHandlerSession, TeamMember } from "../types.js";

export type { SessionPromptProfile } from "../types.js";

interface SessionFacts {
  delegated: boolean;
  ownerSession?: TaskHandlerSession;
  taskId?: string;
  mode: BotMode;
  spawnLabel: string;
  canSpawn: boolean;
  team?: Pick<TeamMember, "team" | "role" | "spawn">;
  boardEnabled: boolean;
  cli: string | null;
}

export function sessionProfile(facts: SessionFacts): SessionPromptProfile {
  const { team, taskId, ownerSession } = facts;
  const taskRole = !taskId ? "none" : !ownerSession ? "worker"
    : ownerSession === "resident" ? "owner-resident" : "owner-per-task";
  return {
    audience: facts.delegated || taskRole === "worker" ? "delegated" : "top-level",
    taskRole,
    taskId: taskRole === "owner-resident" ? null : taskId ?? null,
    mode: facts.mode,
    canSpawn: team ? team.spawn.length > 0 : facts.canSpawn,
    spawnSummary: team ? team.spawn.join(", ") || "false" : facts.spawnLabel,
    team: team ? { team: team.team, role: team.role } : null,
    boardEnabled: facts.boardEnabled,
    cli: facts.cli,
  };
}

export function sessionVisibility(profile: SessionPromptProfile) {
  const { taskRole, audience, boardEnabled, canSpawn, mode } = profile;
  const resident = taskRole === "owner-resident";
  const perTask = taskRole === "owner-per-task";
  const worker = taskRole === "worker";
  const delegated = taskRole === "none" && audience === "delegated";
  const directBoard = taskRole === "none" && audience === "top-level" && boardEnabled;
  const owner = resident || perTask;
  return {
    core: true,
    native: true,
    ask: directBoard || owner || worker,
    directBoard,
    spawn: canSpawn,
    owner,
    ownerSpawn: owner && canSpawn,
    resident, perTask, worker, delegated,
    reply: worker || delegated,
    readOnly: mode === "ro",
  };
}

export function serializeSessionProfile(profile: SessionPromptProfile): string {
  return JSON.stringify({ version: 1, ...profile });
}

/** Display hints only. Authorization must use live policy and task ownership. */
export function sessionProfileFromEnv(env: NodeJS.ProcessEnv): SessionPromptProfile | undefined {
  if (!env.BOTS_SESSION_PROFILE) return undefined;
  let value;
  try {
    value = JSON.parse(env.BOTS_SESSION_PROFILE);
  } catch {
    return undefined;
  }
  if (value?.version !== 1) return undefined;
  const { audience, taskRole, taskId, mode, canSpawn, spawnSummary, team, boardEnabled, cli } = value;
  if ((audience !== "top-level" && audience !== "delegated") ||
      !["owner-resident", "owner-per-task", "worker", "none"].includes(taskRole) ||
      (taskId !== null && typeof taskId !== "string") || (mode !== "ro" && mode !== "rw") ||
      typeof canSpawn !== "boolean" || typeof spawnSummary !== "string" ||
      (team !== null && (typeof team?.team !== "string" || typeof team?.role !== "string")) ||
      typeof boardEnabled !== "boolean" || (cli !== null && typeof cli !== "string")) return undefined;
  return {
    audience, taskRole, taskId: taskRole === "owner-resident" ? null : taskId,
    mode, canSpawn, spawnSummary, team: team && { team: team.team, role: team.role }, boardEnabled, cli,
  };
}
