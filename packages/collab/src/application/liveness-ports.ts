import type { TerminalDelivery } from "@herdr-bots/hc/delivery";

interface LivenessPublication {
  readonly target?: string;
  readonly until?: string;
  readonly digest?: boolean;
  readonly nudgeSignal?: AbortSignal;
}

// Local terminal probing, sending, labels and delivery journals stay with the host.
export interface LivenessPorts {
  pendingDeliveries(homes: readonly string[]): { senders: ReadonlySet<string>; targets: ReadonlySet<string> };
  probeTerminal(
    target: string,
    options: { env: NodeJS.ProcessEnv; signal: AbortSignal; timeoutMs: number },
  ): Promise<Record<string, unknown> | null>;
  startPublish(home: string, env: NodeJS.ProcessEnv, options: LivenessPublication): string[];
  waitDelivery(home: string, id: string, timeoutMs?: number): Promise<TerminalDelivery>;
  readDelivery(home: string, id: string): TerminalDelivery;
  markerExists(marker: string): boolean;
  readMarker(marker: string): unknown;
  sendDirect(env: NodeJS.ProcessEnv, target: string, text: string, signal: AbortSignal): Promise<string | null>;
  writeLabel(env: NodeJS.ProcessEnv, address: string, assignment: string, signal: AbortSignal): Promise<string | null>;
}
