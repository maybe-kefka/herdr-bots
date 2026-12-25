import { existsSync } from "node:fs";
import { basename, dirname, isAbsolute, resolve } from "node:path";
import type { HomeInput, ParsedBotRef } from "../types.js";
import { readJsoncFile } from "./jsonc.js";
import { loadConfig } from "../config/local-config.js";
import { expandTilde, normalizeHomePath, resolveBotsPaths } from "./paths.js";

function pathsForRef(homeOpts: HomeInput, callerCwd: string) {
  if (typeof homeOpts === "string") return resolveBotsPaths({ homeDir: homeOpts, callerCwd });
  if (homeOpts && typeof homeOpts === "object") return resolveBotsPaths({ callerCwd, ...homeOpts });
  return resolveBotsPaths({ callerCwd });
}

function resolvePeerTarget(target: string, baseDir: string): string {
  const expanded = expandTilde(target.trim());
  const abs = isAbsolute(expanded) ? expanded : resolve(baseDir, expanded);
  return normalizeHomePath(abs);
}

function readPeersFile(filePath: string, baseHome: string): Record<string, string> {
  if (!existsSync(filePath)) return {};
  const raw = readJsoncFile<Record<string, unknown>>(filePath);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Invalid peers config (${filePath}): expected a JSON object.`);
  }
  const map =
    raw.peers && typeof raw.peers === "object" && !Array.isArray(raw.peers)
      ? (raw.peers as Record<string, unknown>)
      : raw;

  const out: Record<string, string> = {};
  for (const [alias, target] of Object.entries(map)) {
    if (alias === "peers" || (map === raw && alias === "$schema")) continue;
    if (typeof target !== "string" || !target.trim()) {
      throw new Error(`Invalid peer target for "${alias}" in ${filePath}: expected non-empty string.`);
    }
    out[alias] = resolvePeerTarget(target, baseHome);
  }
  return out;
}

function configPeerBase(file: string): string {
  const dir = dirname(file);
  return basename(dir) === ".herdr-bots" ? dirname(dir) : dir;
}

function readConfigPeers(peers: Record<string, string> | undefined, file: string): Record<string, string> {
  if (!peers) return {};
  const base = configPeerBase(file);
  const out: Record<string, string> = {};
  for (const [alias, target] of Object.entries(peers)) {
    out[alias] = resolvePeerTarget(target, base);
  }
  return out;
}

export function loadPeers(homeOpts?: HomeInput): Record<string, string> {
  const paths = resolveBotsPaths(homeOpts);
  const config = loadConfig(homeOpts);
  const out = readPeersFile(paths.peersFile, paths.home);
  for (const layer of config.layers) {
    Object.assign(out, readConfigPeers(layer.peers, layer.file));
  }
  return out;
}

export function looksLikePath(spec: string): boolean {
  return (
    spec.startsWith(".") ||
    spec.startsWith("/") ||
    spec.startsWith("~") ||
    spec.includes("/") ||
    spec.includes("\\") ||
    /^[A-Za-z]:[\\/]/.test(spec)
  );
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
    peers = loadPeers(homeOpts ?? { callerCwd });
  } catch (err) {
    if (!looksLikePath(targetSpec)) {
      throw err;
    }
  }

  if (peers[targetSpec]) {
    const peerHome = peers[targetSpec];
    return {
      raw: rawRef,
      botName,
      peerLabel: targetSpec,
      targetHome: peerHome,
      callerHome: callerHome ?? peerHome,
      isExternalPeer: callerHome ? peerHome !== callerHome : false,
    };
  }

  if (looksLikePath(targetSpec)) {
    const expanded = expandTilde(targetSpec);
    const abs = isAbsolute(expanded) ? expanded : resolve(callerCwd, expanded);
    const peerHome = normalizeHomePath(abs);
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
