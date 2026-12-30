import { createHash } from "node:crypto";
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { TASK_RUNS_DIR_NAME } from "../../workspace/paths.js";
import type { TaskRecord, TaskRole } from "../shared/tasks.js";
import type { BoardTranscript, BoardTranscriptEntry, TranscriptLimits } from "./transcript-types.js";
import { emptyTranscript, truncateTranscriptText } from "./transcript-types.js";
import { piSessionTaskId, readPiTranscriptFile } from "./transcript-parse.js";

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

function sessionFiles(sessionDir: string): string[] {
  let entries: Array<{ name: string; isFile: () => boolean }>;
  try {
    entries = readdirSync(sessionDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files: Array<{ path: string; mtimeMs: number; name: string }> = [];
  let realDir: string;
  try { realDir = realpathSync(sessionDir); } catch { return []; }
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
    files.push({ path: realFile, mtimeMs: stat.mtimeMs, name: entry.name });
  }
  return files.sort((a, b) => b.mtimeMs - a.mtimeMs || (a.name < b.name ? 1 : -1)).map(file => file.path);
}

export function findLatestSessionFile(sessionDir: string): string | null {
  return sessionFiles(sessionDir)[0] ?? null;
}

// A bot directory can contain simultaneous sessions from different tasks.
const TASK_SESSION_CANDIDATES = 8;
const TASK_OUTPUT_CHARS = 600;

function digest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

// Pending tools are updated in place. Only reuse a verified prefix before the first pending call.
function taskDelta(entries: BoardTranscriptEntry[], stamp: string, previous: string | null) {
  const [, count, prefix] = previous?.split(".") ?? [];
  const length = Number(count);
  const keep = Number.isInteger(length) && length > 0 && length <= entries.length
    && digest(entries.slice(0, length)) === prefix ? length : 0;
  const pending = entries.findIndex(entry => entry.kind === "tool" && entry.pending);
  const stable = pending < 0 ? entries.length : pending;
  const revision = `${stamp}.${stable}.${digest(entries.slice(0, stable))}`;
  return { keep, entries: entries.slice(keep), revision };
}

function hasDistinctSessionDir(dir: string, task: TaskRecord, role: TaskRole): boolean {
  if (basename(dirname(dir)) === TASK_RUNS_DIR_NAME && /^[0-9a-f-]{36}$/.test(basename(dir))) return true;
  if (role.role === "worker" && role.kind === "team") return true; // Already separated by team run and role.
  // A resume replaces the terminal on the same role, leaving the prior launch only in the timeline.
  if (role.role === "owner" && task.timeline.some(event =>
    event.kind === "owner" && event.action === "resumed" && event.epoch === role.epoch)) return false;
  return !task.roles.some(other => other.id !== role.id && other.name === role.name && other.workspace === role.workspace);
}

export function readTaskTranscript(argv: unknown, workspaces: string[], options: {
  task: TaskRecord; role: TaskRole; revision: string | null; limit: number;
}) {
  const invocation = parsePiInvocation(argv);
  const unavailable = { available: false, cli: invocation.isPi ? "pi" : null, entries: [] };
  if (!invocation.sessionDir) return unavailable;
  const resolved = resolveRegisteredSessionDir(invocation.sessionDir, workspaces);
  if (!resolved || !hasDistinctSessionDir(resolved.dir, options.task, options.role)) return unavailable;
  const candidates = sessionFiles(resolved.dir).slice(0, TASK_SESSION_CANDIDATES);
  const { task, role } = options;
  for (const path of candidates) {
    const stat = statSync(path);
    const stamp = digest([task.id, role.terminalId, options.limit, path, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs]);
    if (options.revision?.startsWith(`${stamp}.`)) return { unchanged: true };
    if (piSessionTaskId(path) !== task.id) continue;
    const transcript = readPiTranscriptFile(path, options);
    const entries = transcript.entries.filter(entry => entry.kind === "assistant" || entry.kind === "tool");
    for (const entry of entries) {
      if (entry.kind === "tool") entry.output = truncateTranscriptText(entry.output, TASK_OUTPUT_CHARS).text;
    }
    return {
      available: transcript.available, cli: "pi", truncated: transcript.truncated,
      ...taskDelta(entries, stamp, options.revision),
    };
  }
  return unavailable;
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
