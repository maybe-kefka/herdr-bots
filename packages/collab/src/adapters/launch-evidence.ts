import { isAbsolute } from "node:path";
import { isRecord } from "@herdr-bots/protocol/types";
import {
  isUuidV4, launchMarker, parsePiInvocation,
  type SessionObservability, type SessionTerminal,
} from "@herdr-bots/bots/observability";
import type { TaskTraceNode } from "@herdr-bots/protocol/tasks";

export interface LaunchEvidencePorts {
  readonly launcherEntry: string;
  readonly adapterFor: (cli: string) => SessionObservability | null;
}

export function sessionTerminal(address: string, raw: Record<string, unknown>): SessionTerminal {
  const foreground = isRecord(raw.foreground) ? raw.foreground : null;
  const argv = Array.isArray(raw.argv) ? raw.argv : foreground?.argv;
  const labels: Record<string, string> = {};
  if (isRecord(raw.labels) && (!raw.address || raw.address === address)) {
    for (const [key, value] of Object.entries(raw.labels)) if (typeof value === "string") labels[key] = value;
  }
  const app = isRecord(raw.status) ? raw.status.app : null;
  return {
    address, labels, argv: Array.isArray(argv) && argv.every(arg => typeof arg === "string") ? argv : [],
    cwd: typeof raw.cwd === "string" ? raw.cwd : null,
    status: typeof app === "string" ? { app } : null,
    createdMs: typeof raw.created_ms === "number" && Number.isFinite(raw.created_ms) ? raw.created_ms : null,
  };
}

// Verify the original command before discarding its environment, developer instructions and prompt.
function launchEvidence(terminal: SessionTerminal, ports: LaunchEvidencePorts) {
  const cli = terminal.labels["bots.cli"];
  if (!cli) return null;
  const observer = ports.adapterFor(cli);
  if (!observer) {
    // A custom command can be replayed exactly only when it consists of the CLI name alone.
    const launchId = terminal.labels["bots.launch_id"];
    return terminal.argv.length === 1 && terminal.argv[0] === cli && terminal.status?.app === cli && isUuidV4(launchId)
      ? { cli, launchId, sessionDir: null } : null;
  }
  if (!observer.matchTerminal({ ...terminal, launcherEntry: ports.launcherEntry })) return null;
  const sessionDir = cli === "pi"
    ? parsePiInvocation(terminal.argv, terminal.labels["bots.home"], ports.launcherEntry).sessionDir : null;
  return { cli, launchId: terminal.labels["bots.launch_id"], sessionDir };
}

export function traceNode(raw: Record<string, unknown>, ports: LaunchEvidencePorts): TaskTraceNode | null {
  if (typeof raw.address !== "string" || !raw.address || raw.address.includes("/")) return null;
  const terminal = sessionTerminal(raw.address, raw);
  const { labels, cwd, createdMs } = terminal;
  const { kind } = labels;
  if (kind !== "agent" && kind !== "job") return null;
  const home = labels["bots.home"] || null;
  const evidence = kind === "agent" && home && isAbsolute(home) && cwd && isAbsolute(cwd)
    ? launchEvidence(terminal, ports) : null;
  const parent = typeof raw.parent === "string" && raw.parent ? raw.parent : labels.owner || null;
  const state = isRecord(raw.status) ? raw.status.state : raw.status;
  return {
    terminalId: raw.address, kind, parent, role: labels.role || null, scope: labels.scope || null,
    name: labels.bot || labels.job || raw.address, team: labels.team || null, runId: labels.run || null,
    parentRun: labels.parent_run || null, taskId: labels.task || null, cwd, home,
    status: raw.state === "finished" ? "finished" : typeof state === "string" && state ? state : "live",
    endedAt: raw.state === "finished" ? new Date().toISOString() : null,
    createdMs: createdMs && Number.isSafeInteger(createdMs) && createdMs > 0 ? createdMs : null,
    cli: evidence?.cli ?? null, launchId: evidence?.launchId ?? null, sessionDir: evidence?.sessionDir ?? null,
  };
}

// Reapply the adapter's command and file checks using only the verified launch fields.
export function traceTerminal(node: TaskTraceNode): (SessionTerminal & { historical: true }) | null {
  const { terminalId, kind, cli, launchId, sessionDir, home, cwd, createdMs } = node;
  if (kind !== "agent" || !cli || !launchId || !home || !cwd) return null;
  if (cli === "pi" && !sessionDir) return null;
  const argv = cli === "pi" && sessionDir ? [cli, "--session-dir", sessionDir, "--session-id", launchId]
    : cli === "codex" ? [cli, "-c", `developer_instructions="""${launchMarker(launchId)}\n"""`] : [cli];
  return {
    address: terminalId, cwd, createdMs, argv, historical: true,
    status: ["pi", "codex", "agy"].includes(cli) ? null : { app: cli },
    labels: {
      kind, bot: node.name, team: node.team ?? "", run: node.runId ?? "", role: node.role ?? "",
      scope: node.scope ?? "", task: node.taskId ?? "", "bots.home": home, "bots.cli": cli, "bots.launch_id": launchId,
    },
  };
}
