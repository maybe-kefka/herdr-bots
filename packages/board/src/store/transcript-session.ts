import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { sameBoardHome } from "@herdr-bots/collab/paths";
import {
  emptyTranscript, isUuidV4, TRANSCRIPT_MAX_LIMIT, truncateTranscriptText,
  type LocatedSession, type SessionObservability, type SessionTerminal,
} from "@herdr-bots/bots/types";
import { isInsidePath, readSessionFile, readSessionHead } from "@herdr-bots/bots/workspace";
import { currentTaskOwner, isTaskId, type TaskRecord, type TaskRole } from "@herdr-bots/protocol/tasks";
import { missingResidentLaunch, taskTrace } from "./task-trace.js";
import { publicTranscript } from "./transcript-public.js";
import type { BoardTranscript, BoardTranscriptEntry } from "./transcript-types.js";
import { latestResidentInbound, residentSteps } from "./transcript-resident.js";

export interface SessionObservabilityProvider {
  resolve(workspace: string, cli: string): Promise<{
    observer: SessionObservability;
    root?: string;
    allowedRoot?: string;
  } | null>;
}

interface TranscriptRequest {
  terminal: SessionTerminal;
  workspaces: readonly string[];
  limit: number;
}

interface TaskRequest extends TranscriptRequest {
  task: TaskRecord;
  role: TaskRole;
  revision: string | null;
}

interface Binding extends LocatedSession {
  context: string;
  liveCommand?: string;
  last?: { query: string; stamp: string; revision: string; updatedAt: string };
}

const CACHE_LIMIT = 256;
const TASK_OUTPUT_CHARS = 600;

export { sessionTerminal } from "./trace-session.js";

function digest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

// A pending tool may change in place. Only reuse the stable prefix of this exact task and launch.
function taskDelta(entries: BoardTranscriptEntry[], query: string, previous: string | null) {
  const [, count, prefix] = previous?.split(".") ?? [];
  const length = Number(count);
  const hash = (length: number) => digest([query, entries.slice(0, length)]);
  const keep = Number.isInteger(length) && length > 0 && length <= entries.length && hash(length) === prefix ? length : 0;
  const pending = entries.findIndex(entry => entry.kind === "tool" && entry.pending);
  const stable = pending < 0 ? entries.length : pending;
  const revision = `${hash(entries.length)}.${stable}.${hash(stable)}`;
  return { keep, entries: entries.slice(keep), revision };
}

function matchesRole(terminal: SessionTerminal, task: TaskRecord, role: TaskRole): boolean {
  const { labels } = terminal;
  if (role.terminalId !== terminal.address) {
    const node = taskTrace(task, role, terminal.address);
    return !!node && node.launchId === labels["bots.launch_id"] && node.home === labels["bots.home"] &&
      node.runId === labels.run && node.team === labels.team && node.role === labels.role &&
      node.cwd === terminal.cwd && (!labels.task || labels.task === task.id);
  }
  const resident = role.role === "owner" && role.session === "resident";
  if (missingResidentLaunch(role)) return false;
  if (!labels.task || role.trace?.[0]?.taskId === null) {
    const node = taskTrace(task, role, terminal.address);
    return !labels.task && node?.taskId === null && node.launchId === labels["bots.launch_id"] &&
      node.cli === labels["bots.cli"] && node.home === labels["bots.home"] && node.cwd === terminal.cwd &&
      node.name === labels.bot && node.role === labels.role && !labels.team && !labels.run && !labels.parent_run &&
      !labels.owner && !labels.reply_to;
  }
  if (labels.task !== task.id && !(resident && role.reused && isTaskId(labels.task))) return false;
  return !resident || (labels.bot === role.name && !!labels["bots.home"] && sameBoardHome(labels["bots.home"], role.workspace));
}

export class TranscriptStore {
  private readonly bindings = new Map<string, Binding>();

  constructor(private readonly provider?: SessionObservabilityProvider, private readonly boardHome?: string) {}

  // Re-run discovery to detect ambiguity even on a hit. Pin the first file identity across both views.
  private bind(terminal: SessionTerminal, location: LocatedSession): Binding | null {
    const { address, argv, labels, cwd, createdMs } = terminal;
    const key = digest([address, labels["bots.launch_id"]]);
    const { root, path, identity } = location;
    const context = digest([cwd, createdMs, labels["bots.home"], labels["bots.cli"], root, path, identity]);
    const binding: Binding = this.bindings.get(key) ?? { context, root, path, identity };
    if (binding.context !== context) return null;
    // The history record deliberately omits command arguments. Keep the same file pin in both views.
    if (!("historical" in terminal)) {
      const command = digest(argv);
      if (binding.liveCommand && binding.liveCommand !== command) return null;
      binding.liveCommand = command;
    }
    this.bindings.delete(key);
    this.bindings.set(key, binding);
    if (this.bindings.size > CACHE_LIMIT) this.bindings.delete(this.bindings.keys().next().value!);
    return binding;
  }

  private async read(input: TranscriptRequest | TaskRequest) {
    const { terminal, workspaces, limit } = input;
    const { labels } = terminal;
    const cli = labels["bots.cli"];
    const home = labels["bots.home"];
    if (!this.provider || !cli || !home || !isAbsolute(home) || !terminal.argv.length) return null;
    if (labels.kind !== "agent" || !isUuidV4(labels["bots.launch_id"])) return null;
    const workspace = workspaces.find(candidate => sameBoardHome(candidate, home));
    if (!workspace) return null;
    const selected = await this.provider.resolve(workspace, cli);
    if (!selected || selected.observer.matchTerminal(terminal) !== true) return null;
    const { observer, root, allowedRoot } = selected;
    const resident = "role" in input && input.role.role === "owner" && input.role.session === "resident";
    const taskId = "task" in input && !resident ? input.task.id : undefined;
    const taskMember = "role" in input && input.role.terminalId !== terminal.address;
    const context = { terminal, workspace, root, taskId, taskMember };
    const allowed = (dir: string) => !allowedRoot || isInsidePath(dir, allowedRoot);
    const location = await observer.locateSession({
      ...context, readHead: (dir, path) => allowed(dir) ? readSessionHead(dir, path) : null,
    });
    if (!location || !allowed(location.root)) return null;
    const binding = this.bind(terminal, location);
    if (!binding) return null;
    const query = digest([binding.context, terminal.address, labels["bots.launch_id"], limit,
      "task" in input && [input.task.id, input.role.id, resident]]);
    const last = binding.last;
    if ("revision" in input && last?.query === query && last.revision === input.revision &&
        last.updatedAt === input.task.updatedAt &&
        readSessionHead(binding.root, binding.path)?.stamp === last.stamp) return { unchanged: true } as const;
    const file = readSessionFile(binding);
    if (!file) return null;
    const { stamp, truncated } = file;
    const window = resident ? TRANSCRIPT_MAX_LIMIT : limit;
    const source = await observer.parseSession({ ...context, file, limit: window });
    if (source.available !== true || source.cli !== cli || !Array.isArray(source.entries)) return null;
    if (readSessionHead(binding.root, binding.path)?.stamp !== stamp) return null;
    const transcript = publicTranscript(source, window);
    transcript.truncated ||= truncated;
    return { transcript, binding, query, stamp };
  }

  async terminal(input: TranscriptRequest | TaskRequest): Promise<BoardTranscript> {
    try {
      const result = await this.read(input);
      if (result?.transcript) return result.transcript;
    } catch { /* Unavailable sessions and adapter errors are private. */ }
    return emptyTranscript();
  }

  async residentTask(terminal: SessionTerminal, workspaces: readonly string[], tasks: TaskRecord[]): Promise<string | null> {
    const candidates = tasks.filter(task => {
      const role = currentTaskOwner(task);
      return role.session === "resident" && matchesRole(terminal, task, role)
        && !task.roles.some(other => other.terminalId === terminal.address &&
          (other.role !== "owner" || other.session !== "resident"));
    });
    if (!candidates.length) return null;
    const { entries } = await this.terminal({ terminal, workspaces, limit: TRANSCRIPT_MAX_LIMIT });
    return latestResidentInbound(entries, candidates, this.boardHome);
  }

  async task(input: TaskRequest) {
    const unavailable = { available: false, cli: null, entries: [] };
    const { task, role, terminal } = input;
    if (!matchesRole(terminal, task, role)) return unavailable;
    const resident = role.role === "owner" && role.session === "resident";
    try {
      const result = await this.read(input);
      if (!result || "unchanged" in result) return result ?? unavailable;
      const { transcript, binding, query, stamp } = result;
      const visible = resident ? residentSteps(transcript.entries, { task, role, home: this.boardHome })
        : transcript.entries.filter(entry => entry.kind === "assistant" || (entry.kind === "tool" && !entry.orphan));
      if (resident && !visible.length) return unavailable;
      const entries = visible.slice(-input.limit);
      const truncated = resident ? visible.length > input.limit || entries.some(entry => entry.truncated) : transcript.truncated;
      for (const entry of entries) {
        if (entry.kind === "tool") entry.output = truncateTranscriptText(entry.output, TASK_OUTPUT_CHARS).text;
      }
      const delta = taskDelta(entries, digest([query, truncated]), input.revision);
      binding.last = { query, stamp, revision: delta.revision, updatedAt: task.updatedAt };
      if (delta.revision === input.revision) return { unchanged: true };
      return { available: true, cli: transcript.cli, truncated, ...delta };
    } catch { return unavailable; }
  }
}
