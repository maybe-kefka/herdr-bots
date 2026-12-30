// Live terminals may take time to become removable after a successful kill.

export interface TerminalCleanupAdapter {
  resolve(address: string): Promise<{ address: string; state: string } | null>;
  kill(address: string): Promise<void>;
  rm(address: string): Promise<void>;
  sleep(ms: number): Promise<void>;
  timeoutMs: number;
  pollIntervalMs?: number;
}

export type TerminalCleanupStage = "kill" | "rm";
export type TerminalCleanupOperation = "kill+rm" | "rm";

export function cleanupErrorCode(error: unknown): string | null {
  if (error && typeof error === "object" && typeof (error as { code?: unknown }).code === "string") {
    return (error as { code: string }).code;
  }
  return null;
}

async function sleepFor(adapter: TerminalCleanupAdapter, remainingMs: number, pollMs: number): Promise<void> {
  await adapter.sleep(Math.max(1, Math.min(pollMs, remainingMs)));
}

export async function removeAfterKill(
  adapter: TerminalCleanupAdapter,
  address: string,
  timeoutMs: number,
  pollMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    let current: { address: string; state: string } | null | undefined;
    try {
      current = await adapter.resolve(address);
    } catch {
      current = undefined;
    }
    if (current === undefined || current === null || current.state !== "live") break;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw Object.assign(new Error("Terminal did not become removable after kill before timeout"), { code: "timeout" });
    }
    await sleepFor(adapter, remaining, pollMs);
  }
  while (true) {
    try {
      await adapter.rm(address);
      return;
    } catch (error) {
      const code = cleanupErrorCode(error);
      if (code === "not_found") return;
      const remaining = deadline - Date.now();
      if (code === "live" && remaining > 0) {
        await sleepFor(adapter, remaining, pollMs);
        continue;
      }
      throw error;
    }
  }
}

export async function cleanupTerminalRecord(
  adapter: TerminalCleanupAdapter,
  address: string,
  initialState: "live" | "finished" | "unknown",
  onStage?: (stage: TerminalCleanupStage) => void,
): Promise<TerminalCleanupOperation> {
  const timeoutMs = Math.max(0, Math.floor(adapter.timeoutMs));
  const pollMs = Math.max(10, Math.floor(adapter.pollIntervalMs ?? 100));
  if (initialState === "live") {
    onStage?.("kill");
    try {
      await adapter.kill(address);
    } catch (error) {
      const code = cleanupErrorCode(error);
      if (code === "not_found") return "kill+rm";
      if (code !== "finished") throw error;
    }
    onStage?.("rm");
    await removeAfterKill(adapter, address, timeoutMs, pollMs);
    return "kill+rm";
  }
  onStage?.("rm");
  try {
    await adapter.rm(address);
    return "rm";
  } catch (error) {
    if (cleanupErrorCode(error) === "not_found") return "rm";
    if (cleanupErrorCode(error) !== "live") throw error;
    onStage?.("kill");
    try {
      await adapter.kill(address);
    } catch (killError) {
      if (cleanupErrorCode(killError) !== "finished") throw killError;
    }
    onStage?.("rm");
    await removeAfterKill(adapter, address, timeoutMs, pollMs);
    return "kill+rm";
  }
}
