import type { IncomingMessage, ServerResponse } from "node:http";
import { TaskStoreError } from "@herdr-bots/collab/errors";
import { listTasks, readTask } from "@herdr-bots/collab/storage";
import { createTaskAskEntryAsync } from "@herdr-bots/collab/asks";
import { readTaskContext, useTaskContext } from "@herdr-bots/collab/task-context";
import { readTaskAttachment, type TaskAttachmentUpload } from "@herdr-bots/collab/files";
import { isValidArtifactId } from "@herdr-bots/collab/artifacts";
import { createCollaboration, validateTaskArtifacts } from "@herdr-bots/collab/scoped";
import { isRecord } from "@herdr-bots/protocol";
import {
  createTaskEntry, doneTaskEntryAsync, followupTaskEntry, handoffTaskEntry,
  replyTaskEntryAsync, resolveTaskBinding, retryTaskOwnerEntry,
  type TaskLaunchExecutor, type TaskServiceContext,
} from "@herdr-bots/collab/task-service";
import { handlerSelection } from "@herdr-bots/collab/task-handlers";
import { boardTaskPorts } from "../runner/task-ports.js";
import { optionalStringField, parseAskBody, requireLocalCommand, stringField, stringListField } from "./command-input.js";
import { parseTaskActorBody, resolveActorFromBody } from "./actor-input.js";
import type { TaskHandlerCatalogInput } from "@herdr-bots/protocol/task-handlers";
import {
  isStoredTaskAttachmentName, TASK_CREATE_BODY_LIMIT,
} from "@herdr-bots/protocol/task-attachments";
import { isTaskId, type TaskActor, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { sessionTerminal } from "@herdr-bots/collab/launch-evidence";
import { TranscriptStore } from "@herdr-bots/collab/transcript";
import { readJsonBody, sendJson } from "./http.js";
import { taskActivity } from "@herdr-bots/collab/task-activity";
import { BoardServerWorkspaceRoutes } from "./routes-workspace.js";

function taskIdFromPath(raw: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    throw new TaskStoreError("Invalid task id", 400);
  }
  if (!decoded || decoded.includes("/") || decoded.includes("\\") || decoded.includes("\0")) {
    throw new TaskStoreError("Invalid task id", 400);
  }
  return decoded;
}

function requireTaskId(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) throw new TaskStoreError("Expected taskId", 400);
  return raw.trim();
}

function taskAttachmentNameFromPath(raw: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    throw new TaskStoreError("Invalid attachment path", 400);
  }
  if (!decoded || !isStoredTaskAttachmentName(decoded)) {
    throw new TaskStoreError("Invalid attachment path", 400);
  }
  return decoded;
}

function decodeArtifactId(raw: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    throw new TaskStoreError("Invalid artifact id", 400);
  }
  if (!isValidArtifactId(decoded)) throw new TaskStoreError("Invalid artifact id", 400);
  return decoded;
}

function parseAttachmentUploads(raw: unknown): TaskAttachmentUpload[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new TaskStoreError("attachments must be an array", 400);
  return raw.map(entry => {
    if (!isRecord(entry) || typeof entry.name !== "string" || typeof entry.mime !== "string" || typeof entry.data !== "string") {
      throw new TaskStoreError("Each attachment requires name, mime and base64 data", 400);
    }
    return { name: entry.name, mime: entry.mime, data: entry.data };
  });
}

// 任务持久事实、所有权与跟进 API：与 board task CLI 共享同一存储和状态机。
export abstract class BoardServerTaskRoutes extends BoardServerWorkspaceRoutes {
  protected readonly transcripts = new TranscriptStore(this.options.sessionProvider, this.home);

  protected taskCatalogInput(): TaskHandlerCatalogInput {
    const snapshot = this.registry.snapshot();
    return { defaultWorkspace: snapshot.defaultWorkspace, workspaces: snapshot.workspaces };
  }

  protected taskServiceContext(): TaskServiceContext {
    return {
      home: this.home,
      catalog: this.taskCatalogInput(),
      ports: boardTaskPorts,
      env: this.env,
      executor: this.options.launchExecutor as TaskLaunchExecutor | undefined,
      hcEnabled: this.hcEnabled,
      boardUrl: this.serverInfo.url,
      source: "board",
    };
  }

  protected async handleTaskApi(
    req: IncomingMessage, res: ServerResponse, url: URL, method: string, pathname: string,
  ): Promise<boolean> {
    if (method === "POST" && (pathname === "/api/task-context" || pathname === "/api/task-context/resolve")) {
      requireLocalCommand(req, this.token);
      const body = await readJsonBody(req);
      const { agent, hcTerminalId } = parseTaskActorBody(body.actor);
      if (!agent || !hcTerminalId) throw new TaskStoreError("Task context requires an agent terminal", 403);
      if (pathname === "/api/task-context/resolve") {
        const mode = body.mode;
        if (mode !== "command" && mode !== "standalone") throw new TaskStoreError("Invalid task context mode", 400);
        const taskId = optionalStringField(body, "binding");
        if (taskId !== undefined && !isTaskId(taskId)) throw new TaskStoreError("Invalid task binding", 400);
        const resolved = resolveTaskBinding(this.home, { taskId, terminalId: hcTerminalId }, mode);
        sendJson(res, 200, { taskId: resolved ?? null });
      } else if (body.taskId === undefined) {
        sendJson(res, 200, { ...readTaskContext(this.home, hcTerminalId), unread: [] });
      } else {
        const taskId = body.taskId === null ? null : requireTaskId(body.taskId);
        const result = await useTaskContext(this.home, hcTerminalId, taskId);
        this.syncActiveWork();
        if (result.unread.some(event => event.kind === "BOARD_REPLY")) this.broadcastItems();
        sendJson(res, 200, result);
      }
      return true;
    }
    if (pathname === "/api/task-activity" && method === "GET") {
      const activity = await taskActivity({
        home: this.home, tasks: listTasks(this.home), snapshot: this.terminalSnapshot,
        latestInbound: async (terminalId, tasks) => {
          const raw = await this.lookupUnifiedTerminalOrFallback(terminalId);
          if (raw?.state !== "live") return null;
          return this.transcripts.residentTask(sessionTerminal(terminalId, raw), this.workspaces, tasks);
        },
      });
      sendJson(res, 200, activity);
      return true;
    }
    if (pathname !== "/api/tasks" && !pathname.startsWith("/api/tasks/")) return false;
    const context = this.taskServiceContext();
    if (pathname === "/api/tasks") {
      if (method === "GET") {
        const status = url.searchParams.get("status");
        let tasks = listTasks(this.home);
        if (status && status !== "all") tasks = tasks.filter(task => task.status === status);
        sendJson(res, 200, { tasks });
        return true;
      }
      if (method === "POST") {
        const body = await readJsonBody(req, TASK_CREATE_BODY_LIMIT);
        if (body.files !== undefined) requireLocalCommand(req, this.token);
        const input = this.parseCreateTaskBody(body);
        const artifacts = validateTaskArtifacts(this.home, input.originWorkspace ?? this.home, input.artifacts);
        const created = await createTaskEntry(context, { ...input, artifacts });
        this.syncActiveWork(created);
        sendJson(res, 200, created);
        return true;
      }
      sendJson(res, 405, { error: "method not allowed" });
      return true;
    }
    const segments = pathname.slice("/api/tasks/".length).split("/");
    const first = taskIdFromPath(segments[0] ?? "");
    if (segments.length === 2 && segments[1] === "asks") {
      if (method !== "POST") {
        sendJson(res, 405, { error: "method not allowed" });
        return true;
      }
      if (!isTaskId(first)) throw new TaskStoreError(`Invalid task id "${first}"`, 400);
      const task = readTask(this.home, first);
      const body = await readJsonBody(req, TASK_CREATE_BODY_LIMIT);
      if (body.files !== undefined) requireLocalCommand(req, this.token);
      const actor = this.actorForTask(task, body);
      const created = await createTaskAskEntryAsync({ ...context }, {
        taskId: first,
        actor,
        ...parseAskBody(body),
      });
      this.syncActiveWork(created.task);
      this.broadcastItems();
      sendJson(res, 200, { item: created.item, task: created.task });
      return true;
    }
    if (await this.handleTaskArtifactRoutes(req, res, method, segments, first)) return true;
    if (segments.length === 1 && ["handoff", "reply", "done", "followup", "retry"].includes(first) && method === "POST") {
      const body = await readJsonBody(req, first === "followup" ? TASK_CREATE_BODY_LIMIT : undefined);
      const updated = await this.applyTaskAction(context, first, requireTaskId(body.taskId), body);
      this.syncActiveWork(updated);
      sendJson(res, 200, updated);
      return true;
    }
    if (segments.length === 3 && segments[1] === "files") {
      if (method !== "GET") {
        sendJson(res, 405, { error: "method not allowed" });
        return true;
      }
      const name = taskAttachmentNameFromPath(segments[2] ?? "");
      const stored = readTaskAttachment(this.home, first, name);
      const headers: Record<string, string> = {
        "Content-Type": stored.mime.startsWith("text/") ? `${stored.mime}; charset=utf-8` : stored.mime,
        "Content-Length": String(stored.data.length),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Content-Disposition": `${stored.mime.startsWith("image/") ? "inline" : "attachment"}; filename="${name}"`,
      };
      res.writeHead(200, headers);
      res.end(stored.data);
      return true;
    }
    if (segments.length === 1) {
      if (method !== "GET") {
        sendJson(res, 405, { error: "method not allowed" });
        return true;
      }
      const task = readTask(this.home, first);
      sendJson(res, 200, task);
      return true;
    }
    if (segments.length === 2) {
      const action = segments[1] ?? "";
      if (!["handoff", "reply", "done", "followup", "retry"].includes(action)) {
        sendJson(res, 404, { error: "not found" });
        return true;
      }
      if (method !== "POST") {
        sendJson(res, 405, { error: "method not allowed" });
        return true;
      }
      const body = await readJsonBody(req, action === "followup" ? TASK_CREATE_BODY_LIMIT : undefined);
      const updated = await this.applyTaskAction(context, action, first, body);
      this.syncActiveWork(updated);
      sendJson(res, 200, updated);
      return true;
    }
    sendJson(res, 404, { error: "not found" });
    return true;
  }

  private parseCreateTaskBody(body: Record<string, unknown>) {
    const title = stringField(body, "title");
    if (!title?.trim()) throw new TaskStoreError("Task title is required", 400);
    const prompt = stringField(body, "prompt") ?? stringField(body, "task") ?? "";
    const parentTaskId = stringField(body, "parentTaskId");
    return {
      title,
      prompt,
      summary: stringField(body, "summary") ?? "",
      scope: stringField(body, "scope"),
      handler: stringField(body, "handler") ?? "",
      handlerWorkspace: stringField(body, "workspace"),
      ...handlerSelection(body),
      originWorkspace: optionalStringField(body, "originWorkspace") ?? this.home,
      cwd: stringField(body, "cwd"),
      parentTaskId,
      files: stringListField(body, "files"),
      artifacts: stringListField(body, "artifacts"),
      attachments: parseAttachmentUploads(body.attachments),
    };
  }

  private actorForTask(task: TaskRecord, body: Record<string, unknown>): TaskActor {
    return resolveActorFromBody(task, body.actor);
  }

  private async applyTaskAction(
    context: TaskServiceContext,
    action: string,
    taskId: string,
    body: Record<string, unknown>,
  ): Promise<TaskRecord> {
    const actor = this.actorForTask(readTask(context.home, taskId), body);
    if (action === "handoff") {
      const target = stringField(body, "handler") ?? stringField(body, "target") ?? stringField(body, "to");
      if (!target?.trim()) throw new TaskStoreError("Expected handoff handler", 400);
      return handoffTaskEntry(context, {
        taskId,
        target,
        targetWorkspace: stringField(body, "workspace"),
        ...handlerSelection(body),
        cwd: stringField(body, "cwd"),
        force: body.force === true,
        actor,
      });
    }
    if (action === "reply") {
      const { ackEventIds } = body;
      if (body.message !== undefined) {
        if (body.result !== undefined || body.blocked !== undefined || body.text !== undefined) {
          throw new TaskStoreError("Choose only one of message, result or blocked", 400);
        }
        const message = stringField(body, "message");
        if (!message) throw new TaskStoreError("Expected message text", 400);
        return replyTaskEntryAsync(context, { taskId, outcome: "message", text: message, ackEventIds, actor });
      }
      const blocked = body.blocked;
      const result = body.result;
      if (blocked !== undefined && result !== undefined) {
        throw new TaskStoreError("Choose either result or blocked", 400);
      }
      const text = typeof blocked === "string" ? blocked
        : typeof result === "string" ? result
          : stringField(body, "text");
      if (!text?.trim()) throw new TaskStoreError("Expected reply result or blocked text", 400);
      return replyTaskEntryAsync(context, {
        taskId,
        outcome: blocked !== undefined ? "blocked" : "result",
        ackEventIds,
        text,
        actor,
      });
    }
    if (action === "done") {
      const text = stringField(body, "result") ?? stringField(body, "text");
      return doneTaskEntryAsync(context, { taskId, text: text ?? undefined, actor });
    }
    if (action === "retry") {
      return retryTaskOwnerEntry(context, { taskId, actor });
    }
    const message = stringField(body, "message") ?? stringField(body, "text");
    return followupTaskEntry(context, { taskId, message: message ?? "", actor, attachments: parseAttachmentUploads(body.attachments) });
  }

  private async handleTaskArtifactRoutes(
    req: IncomingMessage, res: ServerResponse, method: string, segments: string[], first: string,
  ): Promise<boolean> {
    if (segments.length === 2 && segments[1] === "artifacts") {
      if (method !== "POST") { sendJson(res, 405, { error: "method not allowed" }); return true; }
      requireLocalCommand(req, this.token);
      if (!isTaskId(first)) throw new TaskStoreError(`Invalid task id "${first}"`, 400);
      const body = await readJsonBody(req);
      const rawId = stringField(body, "artifactId") ?? stringField(body, "id");
      if (!rawId || !isValidArtifactId(rawId)) throw new TaskStoreError("Invalid artifact id", 400);
      const task = readTask(this.home, first);
      const actor = this.actorForTask(task, body);
      const capabilities = createCollaboration({ home: this.home, env: this.env }).task(first, actor);
      const artifact = capabilities.artifacts.link(rawId);
      const updated = readTask(this.home, first);
      this.syncActiveWork(updated);
      this.broadcastItems();
      sendJson(res, 200, {
        taskId: first, artifactId: artifact.id, assetScope: artifact.assetScope, linked: true, task: updated,
      });
      return true;
    }
    if (segments.length === 3 && segments[1] === "artifacts") {
      if (method !== "DELETE") { sendJson(res, 405, { error: "method not allowed" }); return true; }
      requireLocalCommand(req, this.token);
      if (!isTaskId(first)) throw new TaskStoreError(`Invalid task id "${first}"`, 400);
      const artifactId = decodeArtifactId(segments[2] ?? "");
      const body = await readJsonBody(req);
      const task = readTask(this.home, first);
      const actor = this.actorForTask(task, body);
      const capabilities = createCollaboration({ home: this.home, env: this.env }).task(first, actor);
      const artifact = capabilities.artifacts.unlink(artifactId);
      const updated = readTask(this.home, first);
      this.syncActiveWork(updated);
      this.broadcastItems();
      sendJson(res, 200, {
        taskId: first, artifactId: artifact.id, assetScope: artifact.assetScope, linked: false, task: updated,
      });
      return true;
    }
    return false;
  }
}
