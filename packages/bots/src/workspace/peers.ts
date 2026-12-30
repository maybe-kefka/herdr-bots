import type { HomeInput, ParsedBotRef } from "../types.js";
import { loadConfig } from "../config/local-config.js";
import { resolveBotsPaths } from "./paths.js";
import { looksLikePath, resolveConfigPeers, resolvePeerHome } from "./peer-resolution.js";

export { looksLikePath };

function pathsForRef(homeOpts: HomeInput, callerCwd: string) {
  if (typeof homeOpts === "string") return resolveBotsPaths({ homeDir: homeOpts, callerCwd });
  if (homeOpts && typeof homeOpts === "object") return resolveBotsPaths({ callerCwd, ...homeOpts });
  return resolveBotsPaths({ callerCwd });
}

export function loadPeers(homeOpts?: HomeInput): Record<string, string> {
  return resolveConfigPeers(loadConfig(homeOpts));
}

export function parseBotRef(
  rawRef: string,
  { homeOpts, callerCwd = process.cwd() }: { homeOpts?: HomeInput; callerCwd?: string } = {}
): ParsedBotRef {
  if (!rawRef || typeof rawRef !== "string") {
    throw new Error("Expected a non-empty bot reference.");
  }

  const colonIdx = rawRef.lastIndexOf(":");
  if (colonIdx === -1) {
    const current = pathsForRef(homeOpts, callerCwd);
    return {
      raw: rawRef,
      botName: rawRef,
      peerLabel: null,
      targetHome: current.home,
      callerHome: current.home,
      isExternalPeer: false,
    };
  }

  const targetSpec = rawRef.slice(0, colonIdx).trim();
  const botName = rawRef.slice(colonIdx + 1).trim();
  if (!targetSpec || !botName) {
    throw new Error(`Invalid bot reference "${rawRef}": expected "<bot>" or "<peer-or-path>:<bot>".`);
  }

  let callerHome: string | null = null;
  let peers: Record<string, string> = {};
  try {
    const current = pathsForRef(homeOpts, callerCwd);
    callerHome = current.home;
    peers = loadPeers(current.home);
  } catch (err) {
    if (!looksLikePath(targetSpec)) {
      throw err;
    }
  }

  const peerHome = resolvePeerHome(targetSpec, peers, callerCwd);
  if (peerHome !== undefined) {
    return {
      raw: rawRef,
      botName,
      peerLabel: targetSpec,
      targetHome: peerHome,
      callerHome: callerHome ?? peerHome,
      isExternalPeer: callerHome ? peerHome !== callerHome : false,
    };
  }

  const availablePeers = Object.keys(peers).join(", ") || "(none)";
  throw new Error(
    `Unknown peer alias "${targetSpec}" in "${rawRef}". Available peers: ${availablePeers}. ` +
      `Define aliases in .herdr-bots/peers.jsonc or peers in .herdr-bots/config.local.jsonc, or pass a path like "../other-repo:${botName}".`
  );
}
