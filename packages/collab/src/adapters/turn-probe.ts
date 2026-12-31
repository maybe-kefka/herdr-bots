import { hcGetTerminal, hcGetTerminalAsync } from "@herdr-bots/hc/cli";
import type { TaskActor } from "@herdr-bots/protocol/tasks";
import { isRecord } from "@herdr-bots/protocol/types";

export type Turn = { target: string; start: number; turn: number; labels: unknown } | null;

function probe(
  context: { env?: NodeJS.ProcessEnv; hcEnabled?: boolean },
  input: { actor: TaskActor; ackEventIds?: unknown },
) {
  const actor = input.actor;
  if (input.ackEventIds !== undefined || context.hcEnabled === false || actor.kind !== "owner" || !actor.terminalId) return;
  const target = actor.terminalId;
  if (target.includes("/")) return;
  const requested = Date.now();
  return {
    target, options: { env: context.env, timeout: 2000 },
    boundary(raw: Record<string, unknown> | null): Turn {
      if (raw?.address !== target || raw.state !== "live") return null;
      const status = isRecord(raw.status) ? raw.status.state : raw.status;
      const { status_ms: start, turn } = raw;
      if (status !== "working" || typeof start !== "number" || !Number.isSafeInteger(start) || start <= 0 || start > requested ||
          typeof turn !== "number" || !Number.isSafeInteger(turn) || turn < 0) return null;
      return { target, start, turn, labels: raw.labels };
    },
  };
}

// Probe before waiting for the task lock. A later working turn cannot expand this response's scope.
export function ownerTurn(
  context: { env?: NodeJS.ProcessEnv; hcEnabled?: boolean },
  input: { actor: TaskActor; ackEventIds?: unknown },
): Turn {
  const check = probe(context, input);
  return check ? check.boundary(hcGetTerminal(check.target, check.options)) : null;
}

export async function ownerTurnAsync(
  context: { env?: NodeJS.ProcessEnv; hcEnabled?: boolean },
  input: { actor: TaskActor; ackEventIds?: unknown },
): Promise<Turn> {
  const check = probe(context, input);
  return check ? check.boundary(await hcGetTerminalAsync(check.target, check.options)) : null;
}
