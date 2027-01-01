import { statSync } from "node:fs";
import { basename } from "node:path";
import type { Command } from "commander";
import { normalizeHomePath, resolveBotsPaths } from "@herdr-bots/bots/workspace";
import { boardTaskDir, sameBoardHome } from "@herdr-bots/collab/paths";
import { readTaskOrNull } from "@herdr-bots/collab/storage";
import { taskStoreHomeFromEnv } from "@herdr-bots/collab/task-workers";
import { isTaskId } from "@herdr-bots/protocol";
import { addWorkspaceOption, workspaceHomeOpts } from "./workspace.js";

export interface StoreHomeFlags {
  home?: string;
  global?: boolean;
  storeHome?: string;
}

export interface ResolvedCliHomes {
  readonly callerHome: string;
  readonly storeHome: string;
  readonly explicitStoreHome: string | null;
}

export interface ResolveCliHomesOptions {
  // Migration can target an explicit or bound store from outside any workspace.
  readonly allowUnresolvedCaller?: boolean;
}

function addStoreHomeOption(command: Command, description: string): Command {
  return command.option("--store-home <dir>", description);
}

export function addWorkspaceStoreOptions(
  command: Command,
  storeHomeDescription = "Explicit collaboration store workspace directory (defaults to the task binding or workspace home)",
): Command {
  return addStoreHomeOption(addWorkspaceOption(command), storeHomeDescription);
}

export function normalizeStoreHomeOption(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.includes("\0")) {
    throw new Error("Invalid --store-home: expected a directory path.");
  }
  return normalizeHomePath(value.trim());
}

function boundTaskStoreHome(env: NodeJS.ProcessEnv = process.env): string | null {
  if (!env.BOTS_TASK_DIR?.trim()) return null;
  const binding = taskStoreHomeFromEnv(env);
  return binding ? normalizeHomePath(binding) : null;
}

// Shared by CLI commands and board migrate so bound sessions always validate the same store.
function validateTaskBinding(storeHome: string, env: NodeJS.ProcessEnv = process.env): void {
  // A launched task session carries BOTS_TASK_DIR; that directory pins the store.
  const taskDir = env.BOTS_TASK_DIR?.trim();
  const taskId = env.BOTS_TASK_ID?.trim();
  if (!taskDir) return;
  if (taskId !== undefined && !isTaskId(taskId)) throw new Error(`Invalid task id "${taskId}"`);
  const bindingStore = taskStoreHomeFromEnv(env);
  const normalizedBinding = bindingStore ? normalizeHomePath(bindingStore) : null;
  if (normalizedBinding && !sameBoardHome(normalizedBinding, storeHome)) {
    throw new Error(
      `Bound task store is ${normalizedBinding}, not ${storeHome}. Pass --store-home ${normalizedBinding} or omit it.`,
    );
  }
  const dirTaskId = taskId ?? basename(taskDir);
  if (!isTaskId(dirTaskId) || !sameBoardHome(taskDir, boardTaskDir(storeHome, dirTaskId))) {
    throw new Error(`Task directory ${taskDir} does not belong to store ${storeHome}.`);
  }
  if (taskId && !readTaskOrNull(storeHome, taskId)) {
    throw new Error(`Bound task ${taskId} not found in store ${storeHome}.`);
  }
}

// callerHome keeps workspace identity; storeHome locates the single collaboration store.
export function resolveCliHomes(
  opts: StoreHomeFlags, env: NodeJS.ProcessEnv = process.env, options: ResolveCliHomesOptions = {},
): ResolvedCliHomes {
  const homeOpts = workspaceHomeOpts(opts);
  const explicit = opts.storeHome === undefined ? null : normalizeStoreHomeOption(opts.storeHome);
  const boundStore = boundTaskStoreHome(env);
  let callerHome: string;
  try {
    callerHome = resolveBotsPaths(homeOpts).home;
  } catch (error) {
    const fallback = explicit ?? boundStore;
    if (!options.allowUnresolvedCaller || !fallback) throw error;
    callerHome = fallback;
  }
  const storeHome = explicit ?? boundStore ?? callerHome;
  const homes: ResolvedCliHomes = { callerHome, storeHome, explicitStoreHome: explicit };
  validateTaskBinding(storeHome, env);
  return homes;
}

// Migrate may create a missing explicit target; an existing non-directory path is still rejected.
export function requireMigratableStoreHome(storeHome: string, explicitStoreHome: string | null): void {
  if (explicitStoreHome === null) return;
  let isDirectory = true;
  try { isDirectory = statSync(storeHome).isDirectory(); }
  catch { /* A missing target is allowed for migrate. */ return; }
  if (!isDirectory) throw new Error(`Store home is not a directory: ${storeHome} (--store-home).`);
}

// Write and startup commands fail clearly for a missing explicit store; read-only
// enumeration keeps the empty-store read semantics of the collaboration layer.
export function requireExistingStoreHome(homes: ResolvedCliHomes): void {
  if (homes.explicitStoreHome === null) return;
  let isDirectory = false;
  try {
    isDirectory = statSync(homes.storeHome).isDirectory();
  } catch {
    throw new Error(`Store home directory not found: ${homes.storeHome} (--store-home).`);
  }
  if (!isDirectory) throw new Error(`Store home is not a directory: ${homes.storeHome} (--store-home).`);
}
