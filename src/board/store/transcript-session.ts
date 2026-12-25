import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import type { BoardTranscript, TranscriptLimits } from "./transcript-types.js";
import { emptyTranscript } from "./transcript-types.js";
import { readPiTranscriptFile } from "./transcript-parse.js";

export interface PiInvocation {
  isPi: boolean;
  sessionDir: string | null;
}

function commandBase(token: string): string {
  return basename(token.replace(/\\/g, "/")).toLowerCase();
}

function isPiExecutable(token: string): boolean {
  const base = commandBase(token);
  return base === "pi" || base === "pi.exe" || base === "pi.cmd" || base === "pi.js" || base === "pi.mjs" || base === "pi.ts";
}

export function parsePiInvocation(argv: unknown): PiInvocation {
  if (!Array.isArray(argv)) return { isPi: false, sessionDir: null };
  const tokens = argv.filter((entry): entry is string => typeof entry === "string");
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === "--") break;
    if (token === "env" || commandBase(token) === "env") {
      index += 1;
      while (index < tokens.length) {
        const next = tokens[index];
        if (next === "--") { index += 1; break; }
        if (next.startsWith("-")) { index += 1; continue; }
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(next)) { index += 1; continue; }
        break;
      }
      continue;
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) {
      index += 1;
      continue;
    }
    break;
  }
  const nodeLike = (token: string): boolean => {
    const base = commandBase(token).replace(/\.exe$/, "");
    return base === "node" || base === "npx" || base === "bun";
  };
  const isPiScript = (token: string): boolean => isPiExecutable(token) ||
    /(?:^|[\\/])pi(?:[\\/]|[-_.])/i.test(token);
  let isPi = false;
  let commandIndex = -1;
  for (let guard = 0; guard < 8 && index < tokens.length; guard += 1) {
    const token = tokens[index];
    if (!token) break;
    if (isPiExecutable(token)) {
      isPi = true;
      commandIndex = index;
      break;
    }
    if (!nodeLike(token)) break;
    let probe = index + 1;
    while (probe < tokens.length) {
      const arg = tokens[probe];
      if (arg === "--") { probe += 1; break; }
      if (arg === "-e" || arg === "--eval" || arg === "-p" || arg === "--print") { probe += 2; continue; }
      if (arg.startsWith("-")) { probe += 1; continue; }
      break;
    }
    if (probe >= tokens.length) break;
    const script = tokens[probe];
    if (isPiScript(script)) {
      isPi = true;
      commandIndex = probe;
      break;
    }
    // Wrapper process (bots launch-env shim or inline -e env shim): skip its payload and keep unwrapping.
    probe += 1;
    while (probe < tokens.length) {
      const arg = tokens[probe];
      if (arg === "--internal-launch-env") { probe += 2; continue; }
      if (arg === "--") {
        probe += 1;
        if (probe < tokens.length && tokens[probe].startsWith("{")) probe += 1;
        continue;
      }
      if (arg.startsWith("-") || arg.startsWith("{")) { probe += 1; continue; }
      break;
    }
    index = probe;
  }
  if (!isPi || commandIndex < 0) return { isPi: false, sessionDir: null };
  let sessionDir: string | null = null;
  for (let probe = commandIndex + 1; probe < tokens.length; probe += 1) {
    const token = tokens[probe];
    if (token === "--") break;
    if (token === "--session-dir") {
      const value = tokens[probe + 1];
      if (value && !value.startsWith("-")) sessionDir = value;
      probe += 1;
      continue;
    }
    if (token.startsWith("--session-dir=")) {
      const value = token.slice("--session-dir=".length);
      if (value) sessionDir = value;
    }
  }
  return { isPi: true, sessionDir };
}

export function isPathInside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

export function workspaceSessionsDir(workspace: string): string {
  return join(resolve(workspace), ".herdr-bots", "runtime", "sessions");
}

export function resolveRegisteredSessionDir(rawDir: string, workspaces: string[]): { dir: string; workspace: string } | null {
  let realDir: string;
  try {
    realDir = realpathSync(resolve(rawDir));
    if (!statSync(realDir).isDirectory()) return null;
  } catch {
    return null;
  }
  for (const workspace of workspaces) {
    if (typeof workspace !== "string" || !workspace.trim()) continue;
    let realWorkspace: string;
    try {
      realWorkspace = realpathSync(resolve(workspace));
    } catch {
      continue;
    }
    const root = workspaceSessionsDir(realWorkspace);
    let realRoot: string;
    try {
      if (!existsSync(root)) continue;
      realRoot = realpathSync(root);
    } catch {
      continue;
    }
    // Reject a sessions root that escapes its registered workspace (for example via symlink).
    if (!isPathInside(realWorkspace, realRoot)) continue;
    if (isPathInside(realRoot, realDir)) return { dir: realDir, workspace: realWorkspace };
  }
  return null;
}

export function findLatestSessionFile(sessionDir: string): string | null {
  let entries: Array<{ name: string; isFile: () => boolean }>;
  try {
    entries = readdirSync(sessionDir, { withFileTypes: true });
  } catch {
    return null;
  }
  let best: { path: string; mtimeMs: number; name: string } | null = null;
  let realDir: string;
  try { realDir = realpathSync(sessionDir); } catch { return null; }
  for (const entry of entries) {
    if (!entry.name.endsWith(".jsonl")) continue;
    const candidate = join(sessionDir, entry.name);
    let realFile: string;
    let stat;
    try {
      realFile = realpathSync(candidate);
      stat = statSync(realFile);
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    if (!isPathInside(realDir, realFile)) continue;
    if (!best || stat.mtimeMs > best.mtimeMs || (stat.mtimeMs === best.mtimeMs && entry.name > best.name)) {
      best = { path: candidate, mtimeMs: stat.mtimeMs, name: entry.name };
    }
  }
  return best?.path ?? null;
}

export function readTerminalTranscript(argv: unknown, workspaces: string[], options: TranscriptLimits = {}): BoardTranscript {
  const invocation = parsePiInvocation(argv);
  if (!invocation.isPi) return emptyTranscript();
  if (!invocation.sessionDir) return emptyTranscript({ cli: "pi" });
  const resolved = resolveRegisteredSessionDir(invocation.sessionDir, workspaces);
  if (!resolved) return emptyTranscript({ cli: "pi" });
  const file = findLatestSessionFile(resolved.dir);
  if (!file) return emptyTranscript({ cli: "pi" });
  const transcript = readPiTranscriptFile(file, options);
  transcript.cli = "pi";
  return transcript;
}
