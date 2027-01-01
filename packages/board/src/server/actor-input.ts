import { TaskStoreError } from "@herdr-bots/collab/errors";
import { resolveTaskActor } from "@herdr-bots/collab/permissions";
import { isRecord } from "@herdr-bots/protocol";
import type { TaskActor, TaskActorResolution, TaskRecord } from "@herdr-bots/protocol/tasks";

const TASK_ACTOR_KEYS = new Set(["hcTerminalId", "agent", "human"]);

export function parseTaskActorBody(raw: unknown): TaskActorResolution {
  if (!isRecord(raw)) throw new TaskStoreError("Invalid actor", 400);
  for (const key of Object.keys(raw)) {
    if (!TASK_ACTOR_KEYS.has(key)) throw new TaskStoreError(`Invalid actor field: ${key}`, 400);
  }
  const agent = raw.agent;
  const human = raw.human;
  if (agent !== undefined && typeof agent !== "boolean") throw new TaskStoreError("Invalid actor.agent", 400);
  if (human !== undefined && typeof human !== "boolean") throw new TaskStoreError("Invalid actor.human", 400);
  if ((agent === true) === (human === true)) {
    throw new TaskStoreError("Actor must declare either agent or human", 400);
  }
  if (agent === true && !Object.hasOwn(raw, "hcTerminalId")) {
    throw new TaskStoreError("Agent actor requires hcTerminalId", 400);
  }
  const hcTerminalId = raw.hcTerminalId;
  if (hcTerminalId !== undefined && hcTerminalId !== null && typeof hcTerminalId !== "string") {
    throw new TaskStoreError("Invalid actor.hcTerminalId", 400);
  }
  const trimmedTerminal = typeof hcTerminalId === "string" ? hcTerminalId.trim() : null;
  if (typeof hcTerminalId === "string" && (!trimmedTerminal || trimmedTerminal.includes("\0"))) {
    throw new TaskStoreError("Invalid actor.hcTerminalId", 400);
  }
  return {
    hcTerminalId: trimmedTerminal,
    agent: agent === true,
    human: human === true,
  };
}

export function resolveActorFromBody(task: TaskRecord, raw: unknown): TaskActor {
  if (raw === undefined) return { kind: "human" };
  return resolveTaskActor(task, parseTaskActorBody(raw));
}
