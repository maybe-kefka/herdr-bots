import type { Command } from "commander";
import { artifactToView } from "@herdr-bots/collab/artifacts";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { readTask } from "@herdr-bots/collab/storage";
import { taskActorFromEnv } from "@herdr-bots/collab/task-service";
import { isAssetScope, type AssetScope } from "@herdr-bots/protocol/asset-scope";
import { isArtifactView, taskResponse } from "@herdr-bots/protocol/responses";
import type { BoardArtifactView } from "@herdr-bots/protocol";
import { boardBridge, type BoardBridge } from "../client/board-client.js";
import { tokenUrlFor } from "../client/discovery.js";
import { commandRequest } from "../client/command-board.js";
import { taskActorInputFromEnv } from "../workspace/agent-env.js";
import { resolveCliTaskScope, type ResolvedCliTaskScope } from "./task-scope.js";
import { addWorkspaceOption } from "./workspace.js";

function offlineScopedArtifacts(scope: ResolvedCliTaskScope) {
  const collab = createCollaboration({ home: scope.home, env: process.env });
  if (!scope.taskId) return { workspace: collab.workspace().artifacts, task: null };
  const task = readTask(scope.home, scope.taskId);
  const actor = taskActorFromEnv(task, taskActorInputFromEnv(process.env));
  return { workspace: null, task: collab.task(scope.taskId, actor) };
}

function scopeLabel(item: { assetScope: AssetScope }): string {
  return item.assetScope.kind === "task"
    ? `task:${item.assetScope.taskId}`
    : `workspace:${item.assetScope.workspaceId}`;
}

function parseLinkResponse(data: Record<string, unknown>, taskId: string, artifactId: string, linked: boolean) {
  const task = taskResponse(data.task, taskId);
  const assetScope = data.assetScope;
  if (data.taskId !== taskId || data.artifactId !== artifactId || data.linked !== linked || !isAssetScope(assetScope)) {
    throw new Error("Invalid Board response. Verify the artifact link before retrying.");
  }
  return { taskId, artifactId, assetScope, linked, task };
}

export function registerArtifactCommand(program: Command, bridge: BoardBridge = boardBridge): void {
  const artifact = program
    .command("artifact")
    .option("--no-board", "Skip board discovery and connection")
    .description("Register local files, directories or external URLs as board artifacts and preview them in an opaque-origin sandbox");

  function resolveScope(opts: Record<string, unknown>) {
    return resolveCliTaskScope({ opts, bridge, boardEnabled: artifact.opts().board });
  }

  addWorkspaceOption(artifact.command("add <path-or-url>")
    .description("Register or update a workspace or task artifact (local file/directory or http/https URL)")
    .option("--name <slug>", "Idempotency key and readable name (^[a-z0-9][a-z0-9_-]{0,63}$)")
    .option("--title <text>", "Display title")
    .option("--scope <slug>", "Task or review scope label")
    .option("--entry <relpath>", "Directory entry file relative to the artifact directory")
    .option("--task-id <id>", "Override the task from board task use or the per-task Owner or Worker binding")
    .option("--no-task", "Register a workspace artifact independent of the resident Owner's selection")
    .option("--json", "Output JSON", false))
    .action(async (target: string, opts: Record<string, unknown>) => {
      const cwd = process.cwd();
      const scope = await resolveScope(opts);
      const input = {
        target,
        name: typeof opts.name === "string" ? opts.name : undefined,
        title: typeof opts.title === "string" ? opts.title : undefined,
        scope: typeof opts.scope === "string" ? opts.scope : undefined,
        entry: typeof opts.entry === "string" ? opts.entry : undefined,
        cwd,
      };
      const { enabled, info, taskId, home } = scope;
      let view: BoardArtifactView;
      let created: boolean;
      if (info) {
        const data = await commandRequest(bridge, info, {
          method: "POST", path: "/api/artifacts", label: "artifact add",
          body: {
            ...input, home,
            ...(taskId ? { taskId, actor: taskActorInputFromEnv(process.env) } : {}),
          },
        });
        if (!isArtifactView(data.artifact) || typeof data.created !== "boolean") {
          throw new Error("Invalid Board response. Verify the artifact before retrying.");
        }
        view = data.artifact;
        created = data.created;
      } else {
        const capabilities = offlineScopedArtifacts(scope);
        const result = capabilities.task
          ? capabilities.task.artifacts.add(input)
          : capabilities.workspace.add(input);
        view = artifactToView(result.artifact);
        created = result.created;
      }
      const boardRunning = Boolean(info);
      const url = info ? `${tokenUrlFor(info)}#artifact=${encodeURIComponent(view.id)}` : null;
      const payload = {
        id: view.id, title: view.title, kind: view.kind, sourceType: view.sourceType,
        scope: view.scope, assetScope: view.assetScope, name: view.name, source: view.source, exists: view.exists,
        sandboxPath: view.sandboxPath, sandboxUrl: view.sandboxPath ?? view.source,
        boardRunning, url, created, updated: !created,
        ...(taskId ? { taskId } : {}),
      };
      if (opts.json) {
        console.log(JSON.stringify(payload, null, 2));
        return;
      }
      console.log(`Recorded artifact: ${payload.id}`);
      console.log(`title: ${payload.title}`);
      console.log(`kind: ${payload.kind} (${payload.sourceType})`);
      console.log(`scope: ${payload.scope ?? "-"}`);
      console.log(`assetScope: ${scopeLabel(view)}`);
      console.log(`sandboxUrl: ${payload.sandboxUrl}`);
      console.log(`boardRunning: ${payload.boardRunning}`);
      console.log(`url: ${payload.url ?? (enabled ? "(board not running; start it with: board)" : "(board disabled)")}`);
      console.log(`home: ${home}`);
    });

  addWorkspaceOption(artifact.command("ls")
    .description("List scoped artifacts ordered by updatedAt descending")
    .option("--scope <slug>", "Filter by scope label")
    .option("--task-id <id>", "List artifacts of the selected task")
    .option("--no-task", "List workspace artifacts independent of the resident Owner's selection")
    .option("--json", "Output JSON", false))
    .action(async (opts: Record<string, unknown>) => {
      const scopeFilter = typeof opts.scope === "string" && opts.scope.trim() ? opts.scope.trim() : null;
      const scope = await resolveScope(opts);
      const { info, taskId, home } = scope;
      let artifacts: BoardArtifactView[];
      if (info) {
        const query = new URLSearchParams({ home });
        if (taskId) query.set("taskId", taskId);
        const data = await commandRequest(bridge, info, {
          method: "GET", path: `/api/artifacts?${query}`, label: "artifact ls",
        });
        if (!Array.isArray(data.artifacts) || !data.artifacts.every(isArtifactView)) {
          throw new Error("Invalid Board artifacts response");
        }
        artifacts = data.artifacts;
      } else {
        const capabilities = offlineScopedArtifacts(scope);
        artifacts = (capabilities.task ? capabilities.task.artifacts.list() : capabilities.workspace.list())
          .map(artifactToView);
      }
      const views = artifacts.filter(item => !scopeFilter || item.scope === scopeFilter);
      if (opts.json) {
        console.log(JSON.stringify(views, null, 2));
        return;
      }
      if (views.length === 0) {
        console.log("No artifacts.");
        return;
      }
      for (const view of views) {
        const state = view.exists ? "ok" : "missing";
        const label = view.name && view.name !== view.id ? `${view.id} (${view.name})` : view.id;
        console.log(`${label}  ${view.kind}/${view.sourceType}  ${state}  ${scopeLabel(view)}  ${view.scope ?? "-"}  ${view.updatedAt}  ${view.title}`);
      }
    });

  addWorkspaceOption(artifact.command("rm <id>")
    .description("Remove artifact metadata only; source files and directories are kept")
    .option("--task-id <id>", "Remove an artifact in the selected task scope")
    .option("--no-task", "Remove a workspace artifact independent of the resident Owner's selection")
    .option("--json", "Output JSON", false))
    .action(async (id: string, opts: Record<string, unknown>) => {
      const scope = await resolveScope(opts);
      const { info, taskId, home } = scope;
      let removed: { id: string; source: string };
      if (info) {
        const result = await commandRequest(bridge, info, {
          method: "POST", path: "/api/artifacts/remove", label: "artifact rm",
          body: {
            home, id,
            ...(taskId ? { taskId, actor: taskActorInputFromEnv(process.env) } : { noTask: true }),
          },
        });
        if (typeof result.id !== "string" || typeof result.source !== "string") {
          throw new Error("Verify artifact removal before retrying.");
        }
        removed = { id: result.id, source: result.source };
      } else {
        const capabilities = offlineScopedArtifacts(scope);
        const artifact = capabilities.task ? capabilities.task.artifacts.remove(id) : capabilities.workspace.remove(id);
        removed = { id: artifact.id, source: artifact.source };
      }
      if (removed.id !== id) throw new Error("Verify artifact removal before retrying.");
      const payload = { id, home, removed: true, source: removed.source, boardRunning: Boolean(info), ...(taskId ? { taskId } : {}) };
      if (opts.json) {
        console.log(JSON.stringify(payload, null, 2));
        return;
      }
      console.log(`Removed artifact metadata: ${removed.id} (source kept: ${removed.source})`);
    });

  function registerLinkCommand(action: "link" | "unlink"): void {
    addWorkspaceOption(artifact.command(`${action} <id>`)
      .description(`${action === "link" ? "Link a visible artifact" : "Unlink an artifact"} on the selected task`)
      .option("--task-id <id>", "Override the task from board task use or the per-task Owner or Worker binding")
      .option("--no-task", "Require an explicit task instead of a workspace scope")
      .option("--json", "Output JSON", false))
      .action(async (id: string, opts: Record<string, unknown>) => {
        const scope = await resolveScope(opts);
        const { info, taskId, home } = scope;
        if (!taskId) throw new Error("Missing task id. Run board task use <id> or pass --task-id <id>.");
        const linked = action === "link";
        let result: { taskId: string; artifactId: string; assetScope: AssetScope; linked: boolean; task: unknown };
        if (info) {
          const actor = taskActorInputFromEnv(process.env);
          const data = linked
            ? await commandRequest(bridge, info, {
              method: "POST", label: `artifact ${action}`,
              path: `/api/tasks/${encodeURIComponent(taskId)}/artifacts`,
              body: { artifactId: id, actor },
            })
            : await commandRequest(bridge, info, {
              method: "DELETE", label: `artifact ${action}`,
              path: `/api/tasks/${encodeURIComponent(taskId)}/artifacts/${encodeURIComponent(id)}`,
              body: { actor },
            });
          result = parseLinkResponse(data, taskId, id, linked);
        } else {
          const capabilities = offlineScopedArtifacts(scope);
          if (!capabilities.task) throw new Error("Task capabilities unavailable");
          const artifact = linked ? capabilities.task.artifacts.link(id) : capabilities.task.artifacts.unlink(id);
          result = {
            taskId, artifactId: artifact.id, assetScope: artifact.assetScope, linked,
            task: readTask(home, taskId),
          };
        }
        if (opts.json) {
          console.log(JSON.stringify(result, null, 2));
          return;
        }
        console.log(`${linked ? "Linked" : "Unlinked"} artifact ${result.artifactId} ${linked ? "to" : "from"} task ${taskId}`);
        console.log(`assetScope: ${scopeLabel({ assetScope: result.assetScope })}`);
      });
  }

  registerLinkCommand("link");
  registerLinkCommand("unlink");
}
