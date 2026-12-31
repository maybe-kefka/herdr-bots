import { boardTaskDir } from "../adapters/paths.js";
import { prepareTaskAttachments, withFollowupAttachments, type TaskAttachmentUpload } from "../capabilities/files/attachments.js";
import { TaskStoreError } from "../model/errors.js";
import { resolveTaskHandler } from "../registry/handlers.js";
import {
  addUserFollowup, newEventId, ownerLaunchFailure, reopenTaskRecord, resumeOwnerRecord,
} from "../task/records.js";
import { currentTaskOwner, type TaskActor, type TaskRecord } from "@herdr-bots/protocol/tasks";
import type { TaskHandlerCatalogInput, TaskHandlerEntry } from "@herdr-bots/protocol/task-handlers";
import { launchTaskOwner, taskPromptText } from "./launch.js";
import { assertPermission, observeOwner, type TaskServiceContext } from "./context.js";
import { changeTaskOwner, commitOwnerChange, inspectOwnerTarget } from "./owner-change.js";

const MAX_FOLLOWUP_LENGTH = 10_000;

export async function followupTaskEntry(
  context: TaskServiceContext,
  input: { taskId: string; message?: string; actor: TaskActor; attachments?: readonly TaskAttachmentUpload[] },
): Promise<TaskRecord & { followupEventId?: string }> {
  const env = context.env ?? process.env;
  let followupEventId: string | undefined;
  const updated = await changeTaskOwner(context.home, input.taskId, async task => {
    assertPermission(task, input.actor, "followup");
    const message = input.message?.trim() ?? "";
    const uploads = prepareTaskAttachments(input.attachments, "followup");
    if ((!message && !uploads.length) || message.length > MAX_FOLLOWUP_LENGTH || message.includes("\0")) {
      throw new TaskStoreError("Invalid follow-up message", 400);
    }
    const owner = currentTaskOwner(task);
    const inspection = owner.terminalId ? inspectOwnerTarget(owner.terminalId, context) : null;
    return withFollowupAttachments(context.home, task.id, message, uploads, async (attachments, prompt) => {
      const eventId = newEventId();
      const resumeEventId = !inspection || inspection.status === "offline" ? newEventId() : undefined;
      const launch = resumeEventId
        ? await launchTaskOwner({
          home: context.home, env: context.env, executor: context.executor, hcEnabled: context.hcEnabled, boardUrl: context.boardUrl,
          task: reopenTaskRecord(task),
          handler: resolveOwnerHandler(context.catalog, owner, context.ports.scanBots),
          kind: "followup", message: prompt, eventId, resumeEventId,
        }, context.ports)
        : null;
      return commitOwnerChange(context.home, task, current => {
        assertPermission(current, input.actor, "followup");
        const active = reopenTaskRecord(current);
        const target = launch ? (launch.ok ? launch.terminalId : null) : owner.terminalId;
        if (inspection?.status === "failed" || !target) {
          const error = inspection?.status === "failed" ? inspection.error : launch?.error ?? "resume failed";
          const failed = addUserFollowup(active, message, { delivery: "failed", error, attachments, eventId });
          followupEventId = failed.eventId;
          return { task: launch ? ownerLaunchFailure(failed.task, error, owner.name) : failed.task };
        }
        const followup = addUserFollowup(active, message, {
          delivery: launch ? "resumed" : "queued", attachments, eventId, terminalId: target, deliveryId: launch?.watcher ?? undefined,
        });
        followupEventId = followup.eventId;
        const next = launch
          ? observeOwner(resumeOwnerRecord(followup.task, target, {
            reused: launch.reused, eventId: resumeEventId, deliveryId: launch.watcher ?? undefined,
          }).task, launch.node, context.ports) : followup.task;
        if (launch && !launch.reused) return { task: next };
        return {
          task: next,
          delivery: {
            eventId: followup.eventId, resumeEventId, target, env, source: context.source,
            managed: launch?.managed ?? inspection?.managed,
            message: taskPromptText({
              task: next, taskDir: boardTaskDir(context.home, task.id), kind: "followup", message: prompt, eventId, resumeEventId,
            }),
          },
        };
      }, { entry: context.ports.boardEntry() });
    });
  });
  // Concurrent attachment-only follow-ups have identical text. Identify this receipt without persisting extra fields.
  return input.attachments?.length ? { ...updated, followupEventId } : updated;
}

export async function retryTaskOwnerEntry(
  context: TaskServiceContext,
  input: { taskId: string; actor: TaskActor },
): Promise<TaskRecord> {
  return changeTaskOwner(context.home, input.taskId, async task => {
    assertPermission(task, input.actor, "followup");
    const owner = currentTaskOwner(task);
    if (owner.terminalId && inspectOwnerTarget(owner.terminalId, context).status !== "offline") {
      throw new TaskStoreError("Retry requires a confirmed offline Owner", 409);
    }
    const handler = resolveOwnerHandler(context.catalog, owner, context.ports.scanBots);
    const eventId = newEventId();
    const launch = await launchTaskOwner({
      home: context.home, env: context.env, executor: context.executor, hcEnabled: context.hcEnabled, boardUrl: context.boardUrl,
      task, eventId,
      handler,
      skipReuse: true,
      kind: "task",
    }, context.ports);
    return commitOwnerChange(context.home, task, current => {
      assertPermission(current, input.actor, "followup");
      if (launch.ok && launch.terminalId) {
        return { task: observeOwner(resumeOwnerRecord(current, launch.terminalId, {
          reused: launch.reused, eventId, deliveryId: launch.watcher ?? undefined,
        }).task, launch.node, context.ports) };
      }
      return { task: ownerLaunchFailure(current, launch.error ?? "Task owner retry failed", owner.name) };
    }, { entry: context.ports.boardEntry() });
  });
}

function resolveOwnerHandler(
  catalog: TaskHandlerCatalogInput,
  owner: { name: string; workspace: string; session: TaskHandlerEntry["session"] },
  scanBots: TaskServiceContext["ports"]["scanBots"],
): Pick<TaskHandlerEntry, "name" | "workspace" | "session"> {
  try {
    const found = resolveTaskHandler(catalog, owner.name, owner.workspace, scanBots);
    return found;
  } catch {
    return { name: owner.name, workspace: owner.workspace, session: owner.session };
  }
}
