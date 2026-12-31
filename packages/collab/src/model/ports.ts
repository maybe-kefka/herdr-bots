import type { TaskHandlerEntry } from "@herdr-bots/protocol/task-handlers";
import type { TaskRecord, TaskRole, TaskTraceNode } from "@herdr-bots/protocol/tasks";

export type TaskHandlerScanPort = (workspace: string) => {
  readonly bots: readonly {
    readonly name: string;
    readonly role: string;
    readonly mode: "ro" | "rw";
    readonly description: string;
    readonly taskHandler?: { readonly session: "resident" | "per-task"; readonly capabilities: readonly string[] } | null;
  }[];
  readonly failures: readonly { readonly name: string; readonly error: unknown }[];
};

type ResidentTerminalInspection =
  | { readonly status: "fatal"; readonly target: string; readonly reason: string; readonly error: string }
  | { readonly status: "ready" | "working"; readonly target: string; readonly terminal: Record<string, unknown> };

interface TaskProbeOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly timeout: number;
}

interface TaskTerminalProbe {
  inspectTerminal(target: string, options: TaskProbeOptions): ResidentTerminalInspection;
  listTerminalsByLabel(filters: readonly string[], options?: TaskProbeOptions): readonly Record<string, unknown>[] | null;
  getTerminal(id: string, options: TaskProbeOptions): Promise<Record<string, unknown> | null>;
}

export interface ResidentProbePorts {
  readonly terminalProbe: TaskTerminalProbe;
  readonly traceNode: (raw: Record<string, unknown>) => TaskTraceNode | null;
}

export interface TaskPromptOptions {
  readonly task: Pick<TaskRecord, "id" | "title" | "prompt" | "scope"> & { readonly ownerEpoch?: number };
  readonly taskDir: string;
  readonly kind?: "task" | "followup";
  readonly message?: string;
  readonly eventId?: string;
  readonly resumeEventId?: string;
}

export interface TaskLaunchRequest extends TaskPromptOptions {
  readonly handler: Pick<TaskHandlerEntry, "name" | "workspace"> & { readonly session?: TaskHandlerEntry["session"] };
  readonly cwd: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly boardUrl?: string | null;
  readonly epoch?: number;
}

export interface TaskLaunchCommand {
  readonly entry: string;
  readonly args: readonly string[];
  readonly home: string;
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
}

export interface TaskLaunchCommandResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly error?: string;
}

export type TaskLaunchExecutor = (
  command: TaskLaunchCommand,
) => TaskLaunchCommandResult | Promise<TaskLaunchCommandResult>;

interface TaskLaunchReceipt {
  readonly terminalId: string | null;
  readonly watcher: string | null;
}

interface TaskLaunchPorts {
  readonly buildCommand: (options: TaskLaunchRequest) => TaskLaunchCommand;
  readonly execute: TaskLaunchExecutor;
  readonly parseReceipt: (stdout: string) => TaskLaunchReceipt;
}

export interface TaskServicePorts extends ResidentProbePorts {
  readonly scanBots: TaskHandlerScanPort;
  readonly observeRole: (task: TaskRecord, role: TaskRole, snapshot: ReadonlyMap<string, TaskTraceNode | null>) => TaskRole;
  readonly launch: TaskLaunchPorts;
  readonly boardEntry: () => string;
}
