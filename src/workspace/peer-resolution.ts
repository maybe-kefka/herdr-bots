import { existsSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { readJsoncFile } from "./jsonc.js";
import { expandTilde, normalizeHomePath, resolveBotsPaths } from "./paths.js";

interface PeerConfig {
  file: string;
  layers: readonly { file: string; peers?: Record<string, string> }[];
}

// Config files inside .herdr-bots use the workspace root. Other layers use their own directory.
export function configPeerBase(file: string): string {
  return normalizeHomePath(dirname(file));
}

function resolvePeerPath(target: string, baseDir: string): string {
  const expanded = expandTilde(target.trim());
  return normalizeHomePath(isAbsolute(expanded) ? expanded : resolve(baseDir, expanded));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readPeersFile(file: string, home: string): Record<string, string> {
  if (!existsSync(file)) return {};
  const raw = readJsoncFile(file);
  if (!isObject(raw)) throw new Error(`Invalid peers config (${file}): expected a JSON object.`);
  const map = isObject(raw.peers) ? raw.peers : raw;
  const peers: Record<string, string> = {};
  for (const [alias, target] of Object.entries(map)) {
    if (alias === "peers" || (map === raw && alias === "$schema")) continue;
    if (typeof target !== "string" || !target.trim()) {
      throw new Error(`Invalid peer target for "${alias}" in ${file}: expected non-empty string.`);
    }
    peers[alias] = resolvePeerPath(target, home);
  }
  return peers;
}

export function resolveConfigPeers({ file, layers }: PeerConfig): Record<string, string> {
  const { peersFile, home } = resolveBotsPaths(dirname(file));
  const peers = readPeersFile(peersFile, home);
  for (const layer of layers) {
    if (!layer.peers) continue;
    const base = configPeerBase(layer.file);
    for (const [alias, target] of Object.entries(layer.peers)) {
      peers[alias] = resolvePeerPath(target, base);
    }
  }
  return peers;
}

export function looksLikePath(spec: string): boolean {
  return spec.startsWith(".") || spec.startsWith("~") || spec.includes("/") || spec.includes("\\");
}

export function resolvePeerHome(spec: string, peers: Record<string, string>, baseDir: string): string | undefined {
  if (Object.hasOwn(peers, spec)) return peers[spec];
  return looksLikePath(spec) ? resolvePeerPath(spec, baseDir) : undefined;
}
