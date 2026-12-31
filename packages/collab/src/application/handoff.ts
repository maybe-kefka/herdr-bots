import { sameBoardHome } from "../adapters/paths.js";
import { TaskStoreError } from "../model/errors.js";
import { resolveTaskHandler } from "../registry/handlers.js";
import { newEventId, ownerLaunchFailure, planHandoffTaskRecord } from "../task/records.js";
import { currentTaskOwner, type TaskActor, type TaskRecord } from "@herdr-bots/protocol/tasks";
import type { TaskHandlerSelection } from "@herdr-bots/protocol/task-handlers";
import { launchTaskOwner, selectedResident } from "./launch.js";
import {
  assertPermission, assertTaskCwdSafe, planAssignment, validateTaskCwd, type TaskServiceContext,
} from "./context.js";
import { changeTaskOwner, commitOwnerChange } from "./owner-change.js";

export interface HandoffTaskEntryInput extends TaskHandlerSelection {
  readonly taskId: string;
  readonly target: string;
  readonly targetWorkspace?: string | null;
  readonly cwd?: string | null;
  readonly force?: boolean;
  readonly actor: TaskActor;
}

export async function handoffTaskEntry(
  context: TaskServiceContext,
  input: HandoffTaskEntryInput,
): Promise<TaskRecord> {
  return changeTaskOwner(context.home, input.taskId, async original => {
    assertPermission(original, input.actor, "handoff");
    const target = resolveTaskHandler(context.catalog, input.target, input.targetWorkspace, context.ports.scanBots);
    const targetSeed = {
      name: target.name, workspace: target.workspace, session: target.session, terminalId: null,
    };
    const force = input.force === true;
    // Validate the handoff policy before spawning anything; no persisted ownership changes yet.
    const roots = [original.workspace, target.workspace, ...context.catalog.workspaces];
    let targetCwd: string;
    if (input.cwd == null) {
      const previousOwner = currentTaskOwner(original);
      targetCwd = sameBoardHome(original.cwd, previousOwner.workspace) ? target.workspace : original.cwd;
      assertTaskCwdSafe(targetCwd, roots);
    } else {
      targetCwd = validateTaskCwd(input.cwd, roots);
    }
    const eventId = newEventId();
    planHandoffTaskRecord({ task: original, target: targetSeed, cwd: targetCwd, force, eventId });
    const selected = selectedResident(
      context, target, { cwd: targetCwd, targetTerminalId: input.targetTerminalId }, context.ports,
    );
    const launch = await launchTaskOwner({
      home: context.home, env: context.env, executor: context.executor, hcEnabled: context.hcEnabled, boardUrl: context.boardUrl,
      task: original, skipReuse: input.startNew,
      handler: target,
      cwd: targetCwd,
      epoch: original.ownerEpoch + 1, eventId,
    }, context.ports, selected);
    const { terminalId, reused, watcher } = launch;
    if (!launch.ok || !terminalId) {
      const message = `Handoff launch failed: ${launch.error ?? "unknown error"}`;
      await commitOwnerChange(context.home, original, current => {
        assertPermission(current, input.actor, "handoff");
        return { task: ownerLaunchFailure(current, message, target.name) };
      }, { entry: context.ports.boardEntry() });
      throw new TaskStoreError(message, 502, "launch_failed");
    }
    return commitOwnerChange(context.home, original, current => {
      assertPermission(current, input.actor, "handoff");
      const next = planHandoffTaskRecord({
        task: current, target: { ...targetSeed, terminalId }, cwd: targetCwd, force, eventId,
      });
      return planAssignment(context, next, { terminalId, reused, watcher, managed: launch.managed, node: launch.node });
    }, { entry: context.ports.boardEntry() });
  });
}
