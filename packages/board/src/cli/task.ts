import { boardTaskDir, sameBoardHome } from "@herdr-bots/collab/paths";
import type { Command } from "commander";
import { resolve } from "node:path";
import { boardBridge, type BoardBridge } from "../client/board-client.js";
import { commandRequest, commandTaskId, connectCommandBoard } from "../client/command-board.js";
import type { BoardServerInfo } from "../client/types.js";
import { listTasks, readTask } from "@herdr-bots/collab/storage";
import {
  createTaskEntry, doneTaskEntry, followupTaskEntry, handoffTaskEntry, replyTaskEntry,
  taskActorFromEnv, type TaskServiceContext,
} from "@herdr-bots/collab/task-service";
import { handlerSelection } from "@herdr-bots/collab/task-handlers";
import { collectTaskHandlerCatalog, createHomeWorkspaceRegistry } from "../config/handler-catalog.js";
import { defaultTaskLaunchExecutor } from "../runner/owner-launch.js";
import { boardTaskPorts } from "../runner/task-ports.js";
import { offlineTaskId } from "./task-binding.js";
import { readTaskContext, useTaskContext } from "@herdr-bots/collab/task-context";
import {
  currentTaskOwner, isTaskStatus, type TaskActor, type TaskHandlerEntry,
  type TaskOwnerRole, type TaskRecord,
} from "@herdr-bots/protocol";
import { isHandlerCatalog, isTaskContextResponse, taskResponse } from "@herdr-bots/protocol/responses";
import { registerLaunchCommand } from "./launch.js";
import { taskActorInputFromEnv } from "../workspace/agent-env.js";
import { addWorkspaceStoreOptions, requireExistingStoreHome, resolveCliHomes } from "./store-home.js";
import { validateTaskArtifacts } from "@herdr-bots/collab/scoped";
import { parseBotRef } from "../config/local-config.js";

function callerBot() {
  const ref = process.env.BOTS_CURRENT_BOT?.trim();
  if (!ref) return null;
  try {
    return parseBotRef(ref);
  } catch {
    // An unresolved bot identity can still match by terminal.
    return null;
  }
}

function ownedTasks(tasks: TaskRecord[], terminalId: string | null): TaskRecord[] {
  const bot = callerBot();
  const cwd = process.cwd();
  return tasks.filter(task => {
    const owner = currentTaskOwner(task);
    if (terminalId && owner.terminalId === terminalId) return true;
    return owner.session === "resident" && bot !== null && owner.name === bot.botName
      && sameBoardHome(owner.workspace, bot.targetHome) && sameBoardHome(task.cwd, cwd);
  });
}

function localContext(storeHome: string, enabled: boolean): TaskServiceContext {
  const snapshot = createHomeWorkspaceRegistry(storeHome).snapshot();
  return {
    home: storeHome,
    catalog: { defaultWorkspace: snapshot.defaultWorkspace, workspaces: snapshot.workspaces },
    ports: boardTaskPorts,
    env: process.env,
    source: "cli",
    // Task launches sanitize BOTS_* before invoking the nested CLI.
    executor: enabled ? undefined : command => defaultTaskLaunchExecutor({
      ...command, args: [...command.args, "--no-board"], env: { ...command.env, BOTS_NO_BOARD: "1" },
    }),
  };
}

function withActor(body: Record<string, unknown>): Record<string, unknown> {
  return { ...body, actor: taskActorInputFromEnv(process.env) };
}

const taskIdHelp = "Task id (defaults to board task use for resident Owners or $BOTS_TASK_ID for bound sessions)";

function requireLocalActor(home: string, taskId: string): TaskActor {
  return taskActorFromEnv(readTask(home, taskId), taskActorInputFromEnv(process.env));
}

function stringListOption(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function printTaskSummary(task: TaskRecord): void {
  const owner = task.roles.find((role): role is TaskOwnerRole => role.role === "owner" && role.active);
  console.log(`${task.id}  ${task.status}/e${task.ownerEpoch}  ${owner?.name ?? "-"}  ${task.title}`);
}

function printTask(task: TaskRecord, storeHome: string): void {
  const owner = task.roles.find((role): role is TaskOwnerRole => role.role === "owner" && role.active);
  console.log(`id:         ${task.id}`);
  console.log(`title:      ${task.title}`);
  console.log(`status:     ${task.status}`);
  console.log(`owner:      ${owner ? `${owner.workspace} / ${owner.name} (epoch ${owner.epoch}, terminal ${owner.terminalId ?? "-"})` : "-"}`);
  console.log(`revision:   ${task.revision}`);
  console.log(`workspace:  ${task.workspace}`);
  console.log(`cwd:        ${task.cwd}`);
  console.log(`taskDir:    ${boardTaskDir(storeHome, task.id)}`);
  if (task.scope) console.log(`scope:      ${task.scope}`);
  if (task.prompt) console.log(`prompt:     ${task.prompt}`);
  if (task.summary) console.log(`summary:    ${task.summary}`);
  console.log(`events:     ${task.timeline.length}`);
  for (const event of task.timeline.slice(-8)) {
    const text = event.kind === "message" || event.kind === "reply" || event.kind === "done"
      ? ` ${"text" in event && event.text ? event.text : ""}`
      : "";
    const delivery = (event.kind === "message" || event.kind === "owner") && event.delivery
      ? ` delivery=${event.delivery}${event.deliveryId ? ` id=${event.deliveryId}` : ""}${event.error ? ` error=${event.error}` : ""}`
      : "";
    console.log(`  - ${event.at} ${event.kind}${text}${delivery}`);
  }
}

function resolvePathOption(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  return resolve(process.cwd(), value.trim());
}

function printHandlers(label: string, entries: readonly TaskHandlerEntry[]): void {
  console.log(`  ${label}:${entries.length ? "" : " (none)"}`);
  for (const entry of entries) {
    const capabilities = entry.capabilities.join(", ") || "-";
    console.log(`    ${entry.name}  ${entry.session}  ${entry.mode}  [${capabilities}]  ${entry.workspace}`);
  }
}

async function resolveCommandTaskId(
  bridge: BoardBridge, storeHome: string, info: BoardServerInfo | null, value: unknown,
): Promise<string> {
  const id = typeof value === "string" ? value.trim() : info
    ? await commandTaskId(bridge, info, {
      actor: taskActorInputFromEnv(process.env), binding: process.env.BOTS_TASK_ID?.trim(),
    })
    : offlineTaskId(storeHome, process.env);
  if (!id) throw new Error("Missing task id. Run board task use <id> or pass --task-id <id>.");
  return id;
}

export function registerTaskCommands(program: Command, bridge: BoardBridge = boardBridge): void {
  const task = addWorkspaceStoreOptions(program.command("task")
    .description("Inspect and manage task handlers and tasks")
    .option("--no-board", "Skip board discovery and connection"));

  registerLaunchCommand(task.command("run <bot>").description("Launch a bot for the selected task"), "bot");
  registerLaunchCommand(task.command("team <team>").description("Launch a team for the selected task"), "team");

  async function findBoard(opts: { home?: string; global?: boolean; storeHome?: string }, write = true) {
    const homes = resolveCliHomes(opts);
    if (write) requireExistingStoreHome(homes);
    const board = await connectCommandBoard({
      home: homes.callerHome, storeHome: homes.storeHome,
      boardEnabled: task.opts<{ board?: boolean }>().board, bridge,
    });
    return { ...board, callerHome: homes.callerHome, storeHome: homes.storeHome };
  }

  async function resolveTaskId(storeHome: string, info: BoardServerInfo | null, value: unknown) {
    return resolveCommandTaskId(bridge, storeHome, info, value);
  }

  async function requestTask(info: BoardServerInfo, request: Parameters<typeof commandRequest>[2], taskId?: string) {
    return taskResponse(await commandRequest(bridge, info, request), taskId);
  }

  addWorkspaceStoreOptions(task.command("handlers")
    .description("List live taskHandler declarations across registered workspaces")
    .option("--json", "Output JSON", false))
    .action(async (opts: { home?: string; global?: boolean; json?: boolean }) => {
      const { storeHome, info } = await findBoard(opts, false);
      const catalog = info
        ? await commandRequest(bridge, info, { method: "GET", path: "/api/task-handlers", label: "task handlers" })
        : collectTaskHandlerCatalog(storeHome);
      if (!isHandlerCatalog(catalog)) throw new Error("Invalid Board task handlers response");
      if (opts.json) {
        console.log(JSON.stringify(catalog, null, 2));
        return;
      }
      for (const group of catalog.workspaces) {
        console.log(`${group.isDefault ? "[default] " : ""}${group.path}`);
        printHandlers("Own handlers", group.ownHandlers);
        if (!group.isDefault) printHandlers("Default fallback handlers", group.defaultFallbackHandlers);
      }
      for (const issue of catalog.issues ?? []) console.error(`${issue.workspace}: ${issue.message}`);
    });

  addWorkspaceStoreOptions(task.command("ls")
    .description("List persistent tasks (agents see their own tasks by default)")
    .option("--all", "Include tasks across all owners", false)
    .option("--status <status>", "Filter by status: working, waiting, done or all", "all")
    .option("--json", "Output JSON", false))
    .action(async (opts: { home?: string; global?: boolean; all?: boolean; status?: string; json?: boolean }) => {
      const status = String(opts.status ?? "all");
      if (status !== "all" && !isTaskStatus(status)) throw new Error(`Invalid --status "${status}"`);
      const { storeHome, info } = await findBoard(opts, false);
      let tasks: TaskRecord[];
      if (info) {
        const query = status === "all" ? "" : `?status=${encodeURIComponent(status)}`;
        const data = await commandRequest(bridge, info, { method: "GET", path: `/api/tasks${query}`, label: "task ls" });
        if (!Array.isArray(data.tasks)) throw new Error("Invalid Board task list response");
        tasks = data.tasks.map(entry => taskResponse(entry));
      } else {
        tasks = listTasks(storeHome);
        if (status !== "all") tasks = tasks.filter(entry => entry.status === status);
      }
      const actor = taskActorInputFromEnv(process.env);
      if (!opts.all && actor.agent) tasks = ownedTasks(tasks, actor.hcTerminalId);
      if (opts.json) {
        console.log(JSON.stringify(tasks, null, 2));
        return;
      }
      if (tasks.length === 0) {
        console.log("No tasks.");
        return;
      }
      for (const entry of tasks) printTaskSummary(entry);
    });

  addWorkspaceStoreOptions(task.command("use [id]")
    .description("Select a resident Owner task and read new input, or inspect the current task context")
    .option("--clear", "Clear the selection and keep read history")
    .option("--json", "Output JSON", false))
    .action(async (id: string | undefined, opts: { home?: string; global?: boolean; clear?: boolean; json?: boolean }) => {
      if (id !== undefined && opts.clear) throw new Error("Choose a task id or --clear.");
      const { hcTerminalId, agent } = taskActorInputFromEnv(process.env);
      if (!agent || !hcTerminalId) throw new Error("Task context requires a resident Owner terminal (HC_TERMINAL_ID).");
      const { storeHome, info } = await findBoard(opts);
      const taskId = opts.clear ? null : id?.trim();
      const result = info
        ? await commandRequest(bridge, info, {
          method: "POST", path: "/api/task-context", label: "task use", body: withActor({ taskId }),
        })
        : taskId !== undefined ? await useTaskContext(storeHome, hcTerminalId, taskId)
          : { ...readTaskContext(storeHome, hcTerminalId), unread: [] };
      if (!isTaskContextResponse(result, taskId)) {
        throw new Error("Invalid Board task context response. Verify the selection before retrying.");
      }
      if (opts.json) return console.log(JSON.stringify(result, null, 2));
      console.log(result.state === "none" ? "No task selected." : `${result.state}  ${result.taskId}  epoch=${result.ownerEpoch}`);
      for (const event of result.unread) {
        console.log(`[${event.kind}] event_id=${event.eventId} | ${event.text}`);
      }
    });

  addWorkspaceStoreOptions(task.command("show [id]")
    .description("Show one task with its roles and timeline")
    .option("--task-id <id>", taskIdHelp)
    .option("--json", "Output JSON", false))
    .action(async (id: string | undefined, opts: { home?: string; global?: boolean; taskId?: string; json?: boolean }) => {
      const { storeHome, info } = await findBoard(opts, false);
      const taskId = await resolveTaskId(storeHome, info, id ?? opts.taskId);
      const result = info
        ? await requestTask(info, { method: "GET", path: `/api/tasks/${encodeURIComponent(taskId)}`, label: "task show" }, taskId)
        : readTask(storeHome, taskId);
      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      printTask(result, info?.home ?? storeHome);
    });

  addWorkspaceStoreOptions(task.command("create")
    .description("Create a task and launch the selected handler")
    .option("--title <text>", "Task title (required)")
    .option("--prompt <text>", "Task instructions")
    .option("--task <text>", "Task instructions alias of --prompt")
    .option("--summary <text>", "Background summary")
    .option("--scope <slug>", "Scope label")
    .requiredOption("--handler <name>", "Task handler name")
    .option("--workspace <dir>", "Workspace that owns the explicit handler")
    .option("--cwd <dir>", "Working directory for the task owner")
    .option("--target-terminal-id <id>", "Reuse this live resident terminal or fail")
    .option("--start-new", "Launch a new handler even when a resident is available")
    .option("--parent-task-id <id>", "Parent task when splitting a cross-workspace subtask")
    .option("--file <path>", "Reference file for the task directory (repeatable)",
      (value: string, list: string[]) => [...list, value], [] as string[])
    .option("--artifact <id>", "Link a visible workspace artifact when creating the task (repeatable)",
      (value: string, list: string[]) => [...list, value], [] as string[])
    .option("--json", "Output JSON", false))
    .action(async (opts: Record<string, unknown>) => {
      const title = typeof opts.title === "string" ? opts.title.trim() : "";
      if (!title) throw new Error("Missing --title.");
      const handler = typeof opts.handler === "string" ? opts.handler.trim() : "";
      if (!handler) throw new Error("Missing --handler.");
      const prompt = typeof opts.prompt === "string" ? opts.prompt : (typeof opts.task === "string" ? opts.task : "");
      const handlerWorkspace = typeof opts.workspace === "string" ? resolve(process.cwd(), opts.workspace) : undefined;
      const cwd = resolvePathOption(opts.cwd);
      const selection = handlerSelection(opts);
      const files = stringListOption(opts.file).map(file => resolve(process.cwd(), file));
      const artifacts = stringListOption(opts.artifact);
      const { storeHome, callerHome, info, enabled } = await findBoard(opts);
      const input = {
        title, prompt, summary: typeof opts.summary === "string" ? opts.summary : "",
        scope: typeof opts.scope === "string" ? opts.scope : null, handler,
        handlerWorkspace: handlerWorkspace ?? null, ...selection, originWorkspace: callerHome,
        cwd: cwd ?? null, parentTaskId: typeof opts.parentTaskId === "string" ? opts.parentTaskId : null,
        files, artifacts,
      };
      const created = info
        ? await requestTask(info, {
          method: "POST", path: "/api/tasks", label: "task create",
          body: {
            title: input.title, prompt: input.prompt, summary: input.summary, scope: input.scope,
            handler, ...selection,
            ...(input.handlerWorkspace ? { workspace: input.handlerWorkspace } : {}),
            originWorkspace: callerHome,
            ...(input.cwd ? { cwd: input.cwd } : {}),
            ...(input.parentTaskId ? { parentTaskId: input.parentTaskId } : {}),
            ...(input.files.length ? { files: input.files } : {}),
            ...(input.artifacts.length ? { artifacts: input.artifacts } : {}),
          },
        })
        : await createTaskEntry(localContext(storeHome, enabled), {
          ...input,
          artifacts: validateTaskArtifacts(storeHome, callerHome, input.artifacts),
        });
      if (opts.json) {
        console.log(JSON.stringify(created, null, 2));
        return;
      }
      printTask(created, info?.home ?? storeHome);
    });

  addWorkspaceStoreOptions(task.command("handoff [handler]")
    .description("Transfer task ownership to another handler")
    .option("--task-id <id>", taskIdHelp)
    .option("--to <handler>", "Target handler alternative to the positional argument")
    .option("--workspace <dir>", "Workspace that owns the target handler")
    .option("--cwd <dir>", "Working directory for the new task owner")
    .option("--target-terminal-id <id>", "Reuse this live resident terminal or fail")
    .option("--start-new", "Launch a new handler even when a resident is available")
    .option("--force", "Force handoff even when the current epoch has running workers", false)
    .option("--json", "Output JSON", false))
    .action(async (handlerArg: string | undefined, opts: Record<string, unknown>) => {
      const target = handlerArg?.trim() || (typeof opts.to === "string" ? opts.to.trim() : "");
      if (!target) throw new Error("Missing target handler.");
      const targetWorkspace = typeof opts.workspace === "string" ? resolve(process.cwd(), opts.workspace) : null;
      const cwd = resolvePathOption(opts.cwd);
      const selection = handlerSelection(opts);
      if (opts.cwd !== undefined && !cwd) throw new Error("Invalid task cwd");
      const { storeHome, info, enabled } = await findBoard(opts);
      const taskId = await resolveTaskId(storeHome, info, opts.taskId);
      const updated = info
        ? await requestTask(info, {
          method: "POST", path: `/api/tasks/${encodeURIComponent(taskId)}/handoff`, label: "task handoff",
          body: withActor({
            handler: target, ...selection,
            ...(targetWorkspace ? { workspace: targetWorkspace } : {}),
            cwd,
            force: Boolean(opts.force),
          }),
        }, taskId)
        : await handoffTaskEntry(localContext(storeHome, enabled), {
          taskId, target, targetWorkspace, cwd, ...selection, force: Boolean(opts.force), actor: requireLocalActor(storeHome, taskId),
        });
      if (opts.json) {
        console.log(JSON.stringify(updated, null, 2));
        return;
      }
      printTask(updated, info?.home ?? storeHome);
    });

  addWorkspaceStoreOptions(task.command("reply")
    .description("Post one owner message, result or blocker on the task timeline")
    .option("--task-id <id>", taskIdHelp)
    .option("--message <text>", "Send an update as the current owner and keep the task status")
    .option("--result <text>", "Result text")
    .option("--blocked [text]", "Blocked reason")
    .option("--ack <eventId>", "Acknowledge specific event IDs (repeat or separate with commas)",
      (value: string, previous: string[] = []) => [...previous, ...value.split(",").map(id => id.trim())])
    .option("--json", "Output JSON", false))
    .action(async (opts: Record<string, unknown>) => {
      const choices = (["message", "result", "blocked"] as const).filter(key => opts[key] !== undefined);
      if (choices.length !== 1) throw new Error("Choose exactly one of --message, --result or --blocked.");
      const [outcome] = choices;
      const text = opts[outcome];
      if (typeof text !== "string" || !text.trim()) throw new Error(`Provide --${outcome} <text>.`);
      const { storeHome, info, enabled } = await findBoard(opts);
      const taskId = await resolveTaskId(storeHome, info, opts.taskId);
      const updated = info
        ? await requestTask(info, {
          method: "POST", path: `/api/tasks/${encodeURIComponent(taskId)}/reply`, label: "task reply",
          body: withActor({
            [outcome]: text, ackEventIds: opts.ack,
          }),
        }, taskId)
        : replyTaskEntry(localContext(storeHome, enabled), {
          taskId, outcome, text, ackEventIds: opts.ack, actor: requireLocalActor(storeHome, taskId),
        });
      if (opts.json) {
        console.log(JSON.stringify(updated, null, 2));
        return;
      }
      printTask(updated, info?.home ?? storeHome);
    });

  addWorkspaceStoreOptions(task.command("done")
    .description("Close the task with the current owner's conclusion")
    .option("--task-id <id>", taskIdHelp)
    .option("--result <text>", "Conclusion text")
    .option("--text <text>", "Conclusion text alias of --result")
    .option("--json", "Output JSON", false))
    .action(async (opts: Record<string, unknown>) => {
      const text = typeof opts.result === "string" ? opts.result : (typeof opts.text === "string" ? opts.text : undefined);
      const { storeHome, info, enabled } = await findBoard(opts);
      const taskId = await resolveTaskId(storeHome, info, opts.taskId);
      const updated = info
        ? await requestTask(info, {
          method: "POST", path: `/api/tasks/${encodeURIComponent(taskId)}/done`, label: "task done",
          body: withActor({
            ...(text !== undefined ? { result: text } : {}),
          }),
        }, taskId)
        : doneTaskEntry(localContext(storeHome, enabled), { taskId, text, actor: requireLocalActor(storeHome, taskId) });
      if (opts.json) {
        console.log(JSON.stringify(updated, null, 2));
        return;
      }
      printTask(updated, info?.home ?? storeHome);
    });

  addWorkspaceStoreOptions(task.command("followup [id]")
    .description("Send a user follow-up to the current owner, relaunching it when offline")
    .option("--task-id <id>", taskIdHelp)
    .option("--message <text>", "Follow-up message")
    .option("--json", "Output JSON", false))
    .action(async (id: string | undefined, opts: Record<string, unknown>) => {
      const message = typeof opts.message === "string" ? opts.message.trim() : "";
      if (!message) throw new Error("Missing --message.");
      const { storeHome, info, enabled } = await findBoard(opts);
      const taskId = await resolveTaskId(storeHome, info, id ?? opts.taskId);
      const updated = info
        ? await requestTask(info, {
          method: "POST", path: `/api/tasks/${encodeURIComponent(taskId)}/followup`, label: "task followup",
          body: withActor({ message }),
        }, taskId)
        : await followupTaskEntry(localContext(storeHome, enabled), {
          taskId, message, actor: requireLocalActor(storeHome, taskId),
        });
      if (opts.json) {
        console.log(JSON.stringify(updated, null, 2));
        return;
      }
      printTask(updated, info?.home ?? storeHome);
    });
}
