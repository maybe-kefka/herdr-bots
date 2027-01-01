import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { buildLaunchPlan as build, type LaunchContext, type LaunchExtension } from "@herdr-bots/bots/runner";
import type { LaunchPlan } from "../types.js";
import { boardBridge } from "../client/board-client.js";
import { resolveBoardSettings } from "../config/board-config.js";
import { runtimeEntries, withRuntimeEntries } from "../config/runtime-entries.js";
import { sessionProfile, sessionVisibility } from "../workspace/session-profile.js";
import { planSessionRules } from "../workspace/session-rules.js";
import type { LaunchPlanOptions } from "./agent-args.js";
import { isTaskOwnerLaunch, resolveLaunchTask } from "@herdr-bots/collab/task-dispatch";

type BoardPreview = Pick<LaunchPlan, "board" | "boardMount" | "config" | "sessionProfile" | "taskId" | "taskDir" | "workerTaskHome">;

async function boardExtension(context: LaunchContext, options: LaunchPlanOptions): Promise<LaunchExtension<BoardPreview>> {
  const { config, settings, env, home, callerCwd, topLevel, bot, team, launch, continuingSession, facts } = context;
  if (!("board" in settings) || (settings.board !== null && typeof settings.board !== "boolean")) {
    throw new Error("Missing Board settings extension.");
  }
  const enabled = env.BOTS_NO_BOARD !== "1" && (options.board ?? settings.board ?? true);
  const reason = env.BOTS_NO_BOARD === "1" ? "BOTS_NO_BOARD"
    : options.board !== undefined ? (options.board ? "--board" : "--no-board")
    : settings.board !== null ? "config" : "default";
  const board = await (options.boardBridge ?? boardBridge).preview({
    home, enabled, sources: settings.sources.board ?? null,
    settings: resolveBoardSettings({ config, env, home, resolveHost: enabled }),
    topLevel, bg: Boolean(options.bg), reason, env,
  });
  const task = resolveLaunchTask(home, {
    callerCwd, taskId: options.taskId, taskDir: options.taskDir, hostHome: board.hostHome,
    ...(options.storeHome ? { storeHome: options.storeHome } : {}),
  }, env);
  const ownerLaunch = isTaskOwnerLaunch(env);
  const ownerSession = ownerLaunch ? bot.taskHandler?.session ?? "per-task" : undefined;
  const profile = sessionProfile({
    ...facts, delegated: ownerLaunch ? !topLevel || Boolean(options.replyTo) : facts.delegated,
    ownerSession, taskId: task?.taskId, boardEnabled: board.enabled,
  });
  const { boardEntry, assetsRoot } = runtimeEntries();
  const useBoardCli = task || sessionVisibility(profile).directBoard;
  const transportRoot = task ? resolve(task.storeHome) : resolve(home);
  const taskPreview = task ? {
    taskId: task.taskId, taskDir: task.taskDir,
    ...("workerTaskHome" in task ? { workerTaskHome: task.workerTaskHome } : {}),
  } : undefined;
  // Dedicated Pi directories bind repeated launches to the correct transcript.
  const dedicated = task && options.bg && !team && ownerSession !== "resident" && launch.cli === "pi" && !continuingSession;
  return {
    preview: {
      board, boardMount: board.mount === "board", config: { ...settings, board: settings.board },
      sessionProfile: profile, ...taskPreview,
    },
    ...(useBoardCli && {
      extraBinShims: { board: boardEntry },
      extraSkillDirs: [join(assetsRoot, "board-cli")],
    }),
    extraEnv: {
      ...(board.running && board.url ? { BOTS_BOARD_URL: board.url } : {}),
      ...(!board.enabled ? { BOTS_NO_BOARD: "1" } : {}),
      ...(task ? { BOTS_TASK_ID: task.taskId, BOTS_TASK_DIR: task.taskDir } : {}),
      BOTS_TRANSPORT_ROOT: transportRoot,
    },
    extraLabels: task ? { task: task.taskId } : undefined,
    parentId: board.parent,
    envelopeFields: task ? [`task_id=${task.taskId}`, `task_dir=${task.taskDir}`] : undefined,
    sessionKey: task?.taskId,
    sessionSubdir: dedicated ? join("task-runs", randomUUID()) : undefined,
    sessionProfile: profile,
    planRules: (_, dir, extra) => planSessionRules(profile, dir, extra),
    adapterFields: { boardEnabled: board.enabled },
  };
}

export async function buildLaunchPlan(rawBotRef: string, options: LaunchPlanOptions = {}): Promise<LaunchPlan> {
  const { preview, ...plan } = await withRuntimeEntries(runtimeEntries(), () => build(rawBotRef, {
    ...options, extension: context => boardExtension(context, options),
  }));
  if (!preview) throw new Error("Missing Board launch preview.");
  return { ...plan, ...preview };
}
