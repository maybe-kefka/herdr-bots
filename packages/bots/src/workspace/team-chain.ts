export interface TeamChainEntry {
  home: string;
  team: string;
}

function chainParts(raw: string): unknown[] {
  // Sessions launched before JSON encoding used comma-separated entries.
  if (!raw.startsWith("[")) return raw.split(",").map(part => part.trim()).filter(Boolean);
  try {
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value)) return value;
  } catch {
    // A broken JSON chain must never be reinterpreted as a legacy chain.
  }
  throw new Error("Invalid BOTS_TEAM_CHAIN: expected a JSON array");
}

export function parseTeamChain(raw: string | undefined, parent: TeamChainEntry): TeamChainEntry[] {
  const parts = chainParts(raw?.trim() ?? "");
  if (!parts.length) return [parent];
  return parts.map(part => {
    if (typeof part !== "string") throw new Error("Invalid BOTS_TEAM_CHAIN: expected string entries");
    const split = part.lastIndexOf("::");
    if (split <= 0 || split + 2 >= part.length) {
      throw new Error(`Invalid BOTS_TEAM_CHAIN entry "${part}": expected <workspace>::<team>`);
    }
    return { home: part.slice(0, split), team: part.slice(split + 2) };
  });
}

export function extendTeamChain(
  ancestors: TeamChainEntry[],
  target: TeamChainEntry,
  inherited: boolean,
): TeamChainEntry[] {
  const seen = ancestors.some(entry => entry.home === target.home && entry.team === target.team);
  if (!seen) return [...ancestors, target];
  if (inherited) return ancestors;
  throw new Error(`Team spawn cycle detected: ${[...ancestors.map(entry => entry.team), target.team].join(" -> ")}`);
}

export function encodeTeamChain(chain: TeamChainEntry[]): string {
  return JSON.stringify(chain.map(entry => `${entry.home}::${entry.team}`));
}
