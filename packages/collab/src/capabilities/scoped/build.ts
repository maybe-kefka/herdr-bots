import type { AssetScope } from "@herdr-bots/protocol/asset-scope";
import { isTaskId, type TaskRecord } from "@herdr-bots/protocol/tasks";
import type { BoardItem } from "@herdr-bots/protocol/types";
import { boardTransaction } from "../../adapters/sqlite/connection.js";
import {
  artifactReferences, listStoredArtifactsForScope, listStoredItemsForScope,
  readStoredItem, readTaskWorkspaceId, readWorkspaceLocation,
} from "../../adapters/sqlite/assets.js";
import { readTaskOrNull } from "../../adapters/storage.js";
import { workspaceIdFor } from "../../adapters/workspace-identity.js";
import { ArtifactError, TaskStoreError } from "../../model/errors.js";
import { addArtifact, compareArtifactOrder, readArtifact, removeArtifact } from "../artifacts/artifacts.js";
import { answerStoredAsk } from "../asks/answers.js";
import { compareItemOrder, createBoardItem } from "../asks/items.js";
import { prepareTaskAttachments, readTaskAttachment } from "../files/attachments.js";
import type {
  ArtifactAddInput, AskAnswerOptions, AskAnswerOutcome, AskCreateInput, ScopedArtifacts,
  ScopedAsks, TaskArtifacts, TaskAsks, TaskCapabilityBinding, TaskCapabilities,
  TaskFilesCapability, WorkspaceCapabilities, WorkspaceCapabilityBinding,
} from "./types.js";
import type { BoardArtifact } from "../../model/records.js";

function sameScope(left: AssetScope, right: AssetScope): boolean {
  if (left.kind !== right.kind) return false;
  return left.kind === "task" && right.kind === "task"
    ? left.taskId === right.taskId
    : left.kind === "workspace" && right.kind === "workspace" && left.workspaceId === right.workspaceId;
}

function requireWorkspace(home: string, workspaceId: string) {
  const location = readWorkspaceLocation(home, workspaceId);
  if (!location) throw new ArtifactError(`Workspace not found: ${workspaceId}`, 404, "not_found");
  return location;
}

function requireTask(home: string, taskId: string): TaskRecord {
  if (!isTaskId(taskId)) throw new TaskStoreError(`Invalid task id "${taskId}"`, 400);
  const task = readTaskOrNull(home, taskId);
  if (!task) throw new TaskStoreError(`Task not found: ${taskId}`, 404, "not_found");
  return task;
}

function askerEnv(base: NodeJS.ProcessEnv | undefined, name: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...(base ?? process.env), BOTS_CURRENT_BOT: name };
  delete env.BOTS_CURRENT_TEAM;
  delete env.BOTS_CURRENT_ROLE;
  delete env.BOTS_TEAM_RUN_ID;
  return env;
}

function askInput(input: AskCreateInput, home: string, env?: NodeJS.ProcessEnv) {
  return {
    home,
    title: input.title,
    summary: input.summary ?? "",
    scope: input.scope ?? null,
    replyTo: input.replyTo ?? null,
    fields: [...(input.fields ?? [])],
    files: [...(input.files ?? [])],
    cwd: input.cwd ?? home,
    env: input.env ?? env,
    ...(input.artifacts?.length ? { artifacts: [...input.artifacts] } : {}),
  };
}

function workspaceArtifacts(home: string, workspaceId: string): ScopedArtifacts {
  const scope: AssetScope = { kind: "workspace", workspaceId };
  const readable = (): boolean => Boolean(readWorkspaceLocation(home, workspaceId))
    || workspaceId === workspaceIdFor(home);
  const scoped = (id: string): BoardArtifact => {
    requireWorkspace(home, workspaceId);
    const artifact = readArtifact(home, id);
    if (!sameScope(artifact.assetScope, scope)) throw new ArtifactError(`Artifact not found: ${id}`, 404);
    return artifact;
  };
  return {
    add(input: ArtifactAddInput) {
      return addArtifact({ ...input, home, assetScope: scope });
    },
    read: scoped,
    list() {
      if (!readable()) throw new ArtifactError(`Workspace not found: ${workspaceId}`, 404, "not_found");
      return listStoredArtifactsForScope(home, scope).sort(compareArtifactOrder);
    },
    remove(id: string) {
      const artifact = scoped(id);
      return removeArtifact(home, artifact.id);
    },
    references(id: string) {
      const artifact = scoped(id);
      const refs = artifactReferences(home, artifact.id);
      return { tasks: refs.tasks, asks: refs.asks, total: refs.total };
    },
  };
}

function workspaceAsks(home: string, workspaceId: string, env?: NodeJS.ProcessEnv): ScopedAsks {
  const scope: AssetScope = { kind: "workspace", workspaceId };
  const read = (id: string): BoardItem => {
    const item = readStoredItem(home, id);
    if (!item || !sameScope(item.assetScope, scope)) {
      throw new TaskStoreError(`Ask not found in this workspace scope: ${id}`, 404, "not_found");
    }
    return item;
  };
  return {
    create(input: AskCreateInput) {
      return createBoardItem({ ...askInput(input, home, env), workspaceId });
    },
    answer(id: string, rawAnswers: unknown, options: AskAnswerOptions = {}): AskAnswerOutcome {
      const item = answerStoredAsk(home, id, rawAnswers, options, {
        validateScope: current => {
          if (!sameScope(current.assetScope, scope)) {
            throw new TaskStoreError(`Ask not found in this workspace scope: ${id}`, 404, "not_found");
          }
        },
      });
      return { item, task: null };
    },
    list() { return listStoredItemsForScope(home, scope).sort(compareItemOrder); },
    read,
  };
}

export function buildWorkspaceCapabilities(binding: WorkspaceCapabilityBinding): WorkspaceCapabilities {
  const { home, workspaceId } = binding;
  const scope = { kind: "workspace" as const, workspaceId };
  return {
    scope,
    asks: workspaceAsks(home, workspaceId, binding.env),
    artifacts: workspaceArtifacts(home, workspaceId),
  };
}

function visibleInTask(home: string, taskId: string, artifact: BoardArtifact): boolean {
  if (artifact.assetScope.kind === "task") return artifact.assetScope.taskId === taskId;
  const workspaceId = readTaskWorkspaceId(home, taskId);
  return workspaceId !== null && artifact.assetScope.workspaceId === workspaceId;
}

function taskArtifacts(home: string, taskId: string, binding: TaskCapabilityBinding): TaskArtifacts {
  const scope: AssetScope = { kind: "task", taskId };
  const scoped = (id: string): BoardArtifact => {
    requireTask(home, taskId);
    const artifact = readArtifact(home, id);
    if (!sameScope(artifact.assetScope, scope)) throw new ArtifactError(`Artifact not found: ${id}`, 404);
    return artifact;
  };
  const referencesFor = (artifact: BoardArtifact) => {
    const refs = artifactReferences(home, artifact.id);
    return { tasks: refs.tasks, asks: refs.asks, total: refs.total };
  };
  return {
    add(input: ArtifactAddInput) {
      const task = requireTask(home, taskId);
      binding.hooks.authorizeArtifacts(task, binding.actor);
      return addArtifact({ ...input, home, assetScope: scope });
    },
    read: scoped,
    list() {
      requireTask(home, taskId);
      return listStoredArtifactsForScope(home, scope).sort(compareArtifactOrder);
    },
    remove(id: string) {
      const task = requireTask(home, taskId);
      binding.hooks.authorizeArtifacts(task, binding.actor);
      return removeArtifact(home, scoped(id).id);
    },
    references(id: string) {
      requireTask(home, taskId);
      const artifact = readArtifact(home, id);
      if (!visibleInTask(home, taskId, artifact)) throw new ArtifactError(`Artifact not found: ${id}`, 404);
      return referencesFor(artifact);
    },
    link(id: string) {
      return boardTransaction(home, () => {
        const task = requireTask(home, taskId);
        binding.hooks.authorizeArtifacts(task, binding.actor);
        const artifact = readArtifact(home, id);
        if (!visibleInTask(home, taskId, artifact)) {
          throw new TaskStoreError(`Artifact ${id} is not visible to this task`, 403, "forbidden");
        }
        if (!task.artifacts.includes(artifact.id)) {
          binding.hooks.onTaskArtifactsChanged(taskId, [...task.artifacts, artifact.id]);
        }
        return artifact;
      });
    },
    unlink(id: string) {
      return boardTransaction(home, () => {
        const task = requireTask(home, taskId);
        binding.hooks.authorizeArtifacts(task, binding.actor);
        const artifact = readArtifact(home, id);
        if (task.artifacts.includes(artifact.id)) {
          binding.hooks.onTaskArtifactsChanged(taskId, task.artifacts.filter(entry => entry !== artifact.id));
        }
        return artifact;
      });
    },
    linked() { return [...requireTask(home, taskId).artifacts]; },
  };
}

function taskAsks(home: string, taskId: string, binding: TaskCapabilityBinding): TaskAsks {
  const scope: AssetScope = { kind: "task", taskId };
  const read = (id: string): BoardItem => {
    requireTask(home, taskId);
    const item = readStoredItem(home, id);
    if (!item || !sameScope(item.assetScope, scope)) {
      throw new TaskStoreError(`Ask not found in this task scope: ${id}`, 404, "not_found");
    }
    return item;
  };
  return {
    create(input: AskCreateInput) {
      return boardTransaction(home, () => {
        const task = requireTask(home, taskId);
        const projection = binding.hooks.authorizeAsk(task, binding.actor);
        const replyTo = (input.replyTo ?? "").trim() || projection.defaultReplyTo;
        const item = createBoardItem({
          ...askInput(input, home, binding.env), taskId, replyTo,
          env: askerEnv(input.env ?? binding.env, projection.askerName),
          askerRoleId: projection.askerRoleId, askedEpoch: projection.askedEpoch,
        });
        const opened = binding.hooks.onAskOpened(task, item, projection);
        return { item, task: opened };
      });
    },
    answer(id: string, rawAnswers: unknown, options: AskAnswerOptions = {}): AskAnswerOutcome {
      let answered: TaskRecord | null = null;
      const item = answerStoredAsk(home, id, rawAnswers, options, {
        validateScope: current => {
          requireTask(home, taskId);
          if (!sameScope(current.assetScope, scope)) {
            throw new TaskStoreError(`Ask not found in this task scope: ${id}`, 404, "not_found");
          }
        },
        onAnswered: next => { answered = binding.hooks.onAskAnswered(taskId, next); },
      });
      return { item, task: answered ?? requireTask(home, taskId) };
    },
    list() {
      requireTask(home, taskId);
      return listStoredItemsForScope(home, scope).sort(compareItemOrder);
    },
    read,
  };
}

function taskFiles(home: string, taskId: string): TaskFilesCapability {
  return {
    prepare(raw: unknown, kind: "task" | "followup" = "task") {
      return prepareTaskAttachments(raw, kind);
    },
    read(storageName: string) {
      requireTask(home, taskId);
      return readTaskAttachment(home, taskId, storageName);
    },
  };
}

export function buildTaskCapabilities(binding: TaskCapabilityBinding): TaskCapabilities {
  const { home, taskId } = binding;
  requireTask(home, taskId);
  return {
    scope: { kind: "task", taskId },
    asks: taskAsks(home, taskId, binding),
    artifacts: taskArtifacts(home, taskId, binding),
    files: taskFiles(home, taskId),
  };
}
