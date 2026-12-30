import { sessionProfile as coreProfile, sessionProfileFromEnv as readProfile } from "@herdr-bots/bots/workspace";
import type { SessionPromptProfile, TaskHandlerSession } from "../types.js";

export type { SessionPromptProfile } from "../types.js";
export { serializeSessionProfile } from "@herdr-bots/bots/workspace";

type SessionFacts = Parameters<typeof coreProfile>[0] & {
  ownerSession?: TaskHandlerSession;
  taskId?: string;
  boardEnabled: boolean;
};

export function sessionProfile(facts: SessionFacts): SessionPromptProfile {
  const { taskId, ownerSession } = facts;
  const taskRole = !taskId ? "none" : !ownerSession ? "worker"
    : ownerSession === "resident" ? "owner-resident" : "owner-per-task";
  return {
    ...coreProfile({ ...facts, delegated: facts.delegated || taskRole === "worker" }),
    taskRole,
    taskId: taskRole === "owner-resident" ? null : taskId ?? null,
    boardEnabled: facts.boardEnabled,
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

export function sessionProfileFromEnv(env: NodeJS.ProcessEnv): SessionPromptProfile | undefined {
  const profile = readProfile(env);
  if (!profile || !env.BOTS_SESSION_PROFILE) return;
  const { taskRole, taskId, boardEnabled } = JSON.parse(env.BOTS_SESSION_PROFILE);
  if (!["owner-resident", "owner-per-task", "worker", "none"].includes(taskRole) ||
      (taskId !== null && typeof taskId !== "string") || typeof boardEnabled !== "boolean") return;
  return { ...profile, taskRole, taskId: taskRole === "owner-resident" ? null : taskId, boardEnabled };
}
