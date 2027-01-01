import { resolve } from "node:path";
import type { TaskActor } from "@herdr-bots/protocol/tasks";
import { workspaceIdFor } from "../adapters/workspace-identity.js";
import { buildTaskCapabilities, buildWorkspaceCapabilities } from "../capabilities/scoped/build.js";
import type { Collaboration, TaskCapabilities, WorkspaceCapabilities } from "../capabilities/scoped/types.js";
import { taskCapabilityHooks as buildTaskHooks } from "./task-hooks.js";

export {
  buildTaskCapabilities as taskCapabilities, buildWorkspaceCapabilities as workspaceCapabilities,
} from "../capabilities/scoped/build.js";
export { taskCapabilityHooks } from "./task-hooks.js";
export { validateTaskArtifacts } from "../capabilities/scoped/validate-artifacts.js";
export type {
  ArtifactAddInput, ArtifactAddOutcome, AskAnswerOptions, AskAnswerOutcome, AskCreateInput, AskProjection,
  Collaboration, ScopedArtifacts, ScopedAsks, TaskArtifacts, TaskAsks, TaskCapabilityBinding,
  TaskCapabilityHooks, TaskCapabilities, TaskFileRead, TaskFilesCapability, WorkspaceCapabilities,
  WorkspaceCapabilityBinding,
} from "../capabilities/scoped/types.js";

export function createCollaboration(options: { home: string; env?: NodeJS.ProcessEnv }): Collaboration {
  const home = resolve(options.home);
  const hooks = buildTaskHooks(home);
  return {
    home,
    workspace(workspaceId?: string): WorkspaceCapabilities {
      return buildWorkspaceCapabilities({ home, workspaceId: workspaceId ?? workspaceIdFor(home), env: options.env });
    },
    task(taskId: string, actor: TaskActor): TaskCapabilities {
      return buildTaskCapabilities({ home, taskId, actor, env: options.env, hooks });
    },
  };
}
