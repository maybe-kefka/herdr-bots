import { opendirSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { SessionContext, SessionObservability, SessionTerminal } from "../../types.js";
import { isUuidV4 } from "../../types/observability.js";
import { commandBase, launchCommand } from "../shared/launch.js";
import { emptyTranscript } from "../../types/transcript.js";
import { parsePiTranscript } from "./transcript.js";

const MAX_DIRECTORY_ENTRIES = 4096;

function commandIndex(argv: readonly string[]): number {
  const node = /^(node|bun|npx)(\.exe)?$/.test(commandBase(argv[0]));
  const index = node ? 1 : 0;
  if (node && /(?:^|[\\/])pi[\\/]cli\.js$/i.test(argv[index] ?? "")) return index;
  return /^pi(?:\.(?:exe|cmd|js|mjs|ts))?$/.test(commandBase(argv[index])) ? index : -1;
}

function flag(args: readonly string[], name: string): string | null {
  const flags = args.filter(token => token === name || token.startsWith(`${name}=`));
  if (flags.length !== 1) return null;
  const value = flags[0] === name ? args[args.indexOf(name) + 1] : flags[0].slice(name.length + 1);
  return value && !value.startsWith("-") ? value : null;
}

export function parsePiInvocation(raw: readonly string[], home?: string, launcherEntry?: string) {
  const argv = launchCommand(raw, home ? { HERDR_BOTS_HOME: home } : {}, launcherEntry);
  const index = commandIndex(argv);
  const args = index < 0 ? [] : argv.slice(index + 1);
  const end = args.indexOf("--");
  const options = end === -1 ? args : args.slice(0, end);
  return { isPi: index >= 0, sessionDir: flag(options, "--session-dir"), sessionId: flag(options, "--session-id") };
}

function invocation(terminal: SessionTerminal) {
  const { labels, status, argv } = terminal;
  const id = labels["bots.launch_id"];
  if (labels.kind !== "agent" || labels["bots.cli"] !== "pi" || !isUuidV4(id) || (status?.app && status.app !== "pi")) return null;
  const parsed = parsePiInvocation(argv, labels["bots.home"], terminal.launcherEntry);
  if (!parsed.sessionDir || parsed.sessionId !== id || !terminal.cwd) return null;
  if (argv.some(token => /^(?:--(?:continue|resume|session|fork|no-session)|-[cr])(?:=|$)/.test(token))) return null;
  return { dir: parsed.sessionDir, id };
}

export function resolveRegisteredSessionDir(rawDir: string, workspace: string) {
  if (!isAbsolute(rawDir) || rawDir !== resolve(rawDir)) return null;
  const root = join(realpathSync(workspace), ".herdr-bots", "runtime", "sessions");
  const rel = relative(root, rawDir);
  if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
  if (realpathSync(root) !== root || realpathSync(rawDir) !== rawDir || !statSync(rawDir).isDirectory()) return null;
  return { dir: rawDir, root };
}

function matchesHead(head: string, context: SessionContext): boolean {
  const header = JSON.parse(head.split("\n", 1)[0]);
  return header?.type === "session" && header.id === context.terminal.labels["bots.launch_id"] &&
    header.cwd === context.terminal.cwd;
}

// Pi names new files <timestamp>_<session-id>.jsonl. Require both the filename and native session header.
function uniqueFile(dir: string, id: string): string | null {
  const directory = opendirSync(dir);
  let file: string | null = null;
  try {
    for (let count = 0; count <= MAX_DIRECTORY_ENTRIES; count++) {
      const entry = directory.readSync();
      if (!entry) return file;
      if (!entry.name.endsWith(`_${id}.jsonl`)) continue;
      if (file || !entry.isFile()) return null;
      file = join(dir, entry.name);
    }
    return null;
  } finally { directory.closeSync(); }
}

/** A host may require additional evidence in both the selected file and the re-opened file. */
export type VerifyPiSession = (context: SessionContext, file: { dir: string; root: string; head: string }) => boolean;

export function createPiObservability(verify?: VerifyPiSession): SessionObservability {
  return {
    matchTerminal: terminal => invocation(terminal) !== null,
    locateSession(input) {
      try {
        const launch = invocation(input.terminal);
        if (!launch) return null;
        const resolved = resolveRegisteredSessionDir(launch.dir, input.workspace);
        if (!resolved) return null;
        const path = uniqueFile(resolved.dir, launch.id);
        const file = path && input.readHead(resolved.root, path);
        if (!file || !matchesHead(file.head, input) || (verify && !verify(input, { ...resolved, head: file.head }))) return null;
        return { root: file.root, path: file.path, identity: file.identity };
      } catch { return null; }
    },
    parseSession(input) {
      const { file, limit } = input;
      try {
        if (matchesHead(file.head, input) && (!verify || verify(input, { dir: dirname(file.path), root: file.root, head: file.head }))) {
          const result = parsePiTranscript(file.body, { limit });
          if (file.truncated && result.available && !result.sessionId) {
            result.sessionId = input.terminal.labels["bots.launch_id"];
            result.cwd = input.terminal.cwd;
            result.truncated = true;
          }
          if (result.sessionId === input.terminal.labels["bots.launch_id"] && result.cwd === input.terminal.cwd) return result;
        }
      } catch { /* Header changed or became unreadable. */ }
      return emptyTranscript({ cli: "pi" });
    },
  };
}

export const piObservability = createPiObservability();
