import { submitTerminalDelivery, transportRootFromEnv, type TerminalDelivery } from "@herdr-bots/hc/delivery";

export interface HcPublishRequest {
  readonly home: string;
  readonly transportRoot?: string;
  readonly id: string;
  readonly entry: string;
  readonly target: string;
  readonly sender?: string;
  readonly message: string;
  readonly env: NodeJS.ProcessEnv;
  readonly pinned: boolean;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

// Publish one durable outbox attempt through hc with the caller-supplied holder entry.
export function publishHcDelivery(request: HcPublishRequest): TerminalDelivery {
  const { home, id, entry, target, sender, message, env, pinned, signal, timeoutMs } = request;
  const transportRoot = request.transportRoot ?? transportRootFromEnv(env);
  return submitTerminalDelivery({
    home, transportRoot, id, entry, target, sender, message,
    env: { ...env, HC_TERMINAL_ID: sender },
    context: { kind: "outbox", id },
    pinned, waitForReady: true, durable: true, waitMs: 0, signal, timeoutMs,
  });
}
