import { opendirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import type { LocatedSession, SessionContext, SessionLookup, SessionObservability, SessionTerminal } from "../../types.js";
import { decode, fields } from "./jsonl.js";
import { parseRollout } from "./parse.js";
import { isUuidV4 } from "../../types/observability.js";
import { commandBase, launchCommand } from "../shared/launch.js";
import { emptyTranscript } from "../../types/transcript.js";

export function launchMarker(id: string): string {
  return `<launch_id>${id}</launch_id>`;
}

function matchTerminal({ launcherEntry, labels, argv, cwd, createdMs, status }: SessionTerminal): boolean {
  const id = labels["bots.launch_id"];
  if (labels.kind !== "agent" || labels["bots.cli"] !== "codex" || !labels["bots.home"]) return false;
  if (!isUuidV4(id)) return false;
  if (!cwd || !isAbsolute(cwd) || !createdMs || !Number.isSafeInteger(createdMs) || createdMs < 0) return false;
  if (!Number.isFinite(new Date(createdMs + DAY_MS).getTime())) return false;
  if (status?.app && status.app.toLowerCase() !== "codex") return false;
  const [command, ...args] = launchCommand(argv, { HERDR_BOTS_HOME: labels["bots.home"] }, launcherEntry);
  if (!/^codex(?:\.exe|\.cmd)?$/.test(commandBase(command))) return false;
  const configs = args.filter(arg => arg.startsWith("developer_instructions="));
  const [config] = configs;
  if (configs.length !== 1 || args[args.indexOf(config) - 1] !== "-c") return false;
  return config.startsWith(`developer_instructions="""${launchMarker(id)}\n`) && config.endsWith('"""')
    && config.indexOf("<launch_id>") === config.lastIndexOf("<launch_id>");
}

const MAX_CANDIDATES = 256;
const MAX_DIRECTORY_ENTRIES = 1024;
const DAY_MS = 86_400_000;
const ROLLOUT = /^rollout-.+\.jsonl$/;

function sessionRoot({ root, terminal, workspace }: SessionContext): string | null {
  if (!matchTerminal(terminal) || terminal.labels["bots.home"] !== workspace) return null;
  return root ?? join(process.env.CODEX_HOME || join(homedir(), ".codex"), "sessions");
}

function directories(root: string, createdMs: number) {
  // The UTC neighbors include the local rollout date on either side of midnight.
  return [-DAY_MS, 0, DAY_MS].map(offset => {
    const day = new Date(createdMs + offset).toISOString().slice(0, 10);
    return join(root, ...day.split("-"));
  });
}

function metadata(head: string, terminal: SessionTerminal) {
  const [first, ...rest] = head.split("\n");
  const meta = decode(first);
  if (meta?.type !== "session_meta" || meta.payload.cwd !== terminal.cwd) return null;
  const id = meta.payload.id;
  if (typeof id !== "string" || !id) return null;
  const expected = launchMarker(terminal.labels["bots.launch_id"]);
  let matched = false;
  for (const line of rest) {
    if (!line) continue;
    const record = decode(line);
    if (!record) {
      if (!matched) return null;
      continue;
    }
    const { type, payload } = record;
    if (type === "session_meta") return null;
    if (!matched && type === "event_msg" && payload.type === "task_started") continue;
    if (type !== "response_item" || payload.type !== "message" || payload.role !== "developer") {
      if (!matched) return null;
      continue;
    }
    if (!Array.isArray(payload.content)) return null;
    for (const part of payload.content) {
      if (!fields(part) || part.type !== "input_text" || typeof part.text !== "string") return null;
      if (!part.text.includes("<launch_id>")) continue;
      if (matched || part.text.indexOf("<launch_id>") !== part.text.lastIndexOf("<launch_id>")) return null;
      if (!part.text.split(/\r?\n/).includes(expected)) return null;
      matched = true;
    }
    if (!matched) return null;
  }
  const provider = meta.payload.model_provider;
  return matched ? { sessionId: id, cwd: terminal.cwd, provider: typeof provider === "string" ? provider : null } : null;
}

function* candidates(root: string, createdMs: number) {
  let remaining = MAX_DIRECTORY_ENTRIES;
  for (const day of directories(root, createdMs)) {
    try {
      if (realpathSync(day) !== day) throw new Error("Invalid rollout directory");
    } catch (error) {
      if (fields(error) && error.code === "ENOENT") continue;
      throw error;
    }
    const dir = opendirSync(day);
    try {
      for (let entry = dir.readSync(); entry; entry = dir.readSync()) {
        if (--remaining < 0) throw new Error("Rollout directory limit exceeded");
        if (entry.isFile() && ROLLOUT.test(entry.name)) yield join(day, entry.name);
      }
    } finally {
      dir.closeSync();
    }
  }
}

function locateSession(input: SessionLookup): LocatedSession | null {
  const { terminal, readHead } = input;
  const root = sessionRoot(input);
  if (!root || !terminal.createdMs) return null;
  let found: LocatedSession | null = null;
  let remaining = MAX_CANDIDATES;
  try {
    if (realpathSync(root) !== root) return null;
    for (const path of candidates(root, terminal.createdMs)) {
      if (--remaining < 0) return null;
      const file = readHead(root, path);
      if (!file || file.root !== root || file.path !== path) return null;
      if (!metadata(file.head, terminal)) continue;
      if (found) return null;
      found = { root, path, identity: file.identity };
    }
  } catch {
    return null;
  }
  return found;
}

export const observability: SessionObservability = {
  matchTerminal,
  locateSession,
  parseSession(input) {
    const { terminal, file } = input;
    const unavailable = emptyTranscript({ cli: "codex" });
    const root = sessionRoot(input);
    if (!root || root !== file.root || !terminal.createdMs) return unavailable;
    const name = basename(file.path);
    if (!ROLLOUT.test(name) || !directories(root, terminal.createdMs).some(day => join(day, name) === file.path)) return unavailable;
    const meta = metadata(file.head, terminal);
    if (!meta) return unavailable;
    return parseRollout(input, emptyTranscript({ ...meta, cli: "codex", available: true }));
  },
};
