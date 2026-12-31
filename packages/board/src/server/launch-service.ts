import { execFile } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { isInsideDir } from "@herdr-bots/collab/paths";
import {
  catalogCliEnv, collectWorkspaceCatalog, isRecord,
  type BoardCatalogExecutor,
} from "../store/index.js";
import type { QuickLaunchPreviewResult, QuickLaunchReceipt } from "@herdr-bots/protocol/launch";
import { isTaskId } from "@herdr-bots/protocol/tasks";

export type { QuickLaunchPreviewResult, QuickLaunchReceipt } from "@herdr-bots/protocol/launch";

// 受控 Bot/Team 快捷启动：请求白名单校验、参数数组构造与安全执行。
export type LaunchPhase = "preview" | "launch";

export interface BoardLaunchCommand {
  readonly entry: string;
  readonly args: readonly string[];
  readonly home: string;
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
}

export interface BoardLaunchCommandResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly error?: string;
}

export type BoardLaunchExecutor = (
  command: BoardLaunchCommand,
) => BoardLaunchCommandResult | Promise<BoardLaunchCommandResult>;

export interface ParsedQuickLaunchBody {
  readonly kind: "bot" | "team";
  readonly home: string;
  readonly cwd: string;
  readonly target: string;
  readonly mode?: "ro" | "rw";
  readonly launch?: string;
  readonly task?: string;
  readonly taskId?: string;
  readonly scope?: string;
  readonly name?: string;
}

export interface QuickLaunchInput extends ParsedQuickLaunchBody {
  readonly home: string;
  readonly cwd: string;
}

export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly status: number; readonly error: string };

const IDENTIFIER = /^[a-z0-9][a-z0-9_-]*$/;
const SCOPE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const TERMINAL_NAME = /^[a-z0-9][a-z0-9._-]{0,31}$/;
const TERMINAL_ID_LIKE = /^t\d+$/;
const BASE_KEYS = ["kind", "home", "cwd", "mode", "launch", "task", "taskId", "scope", "name"] as const;
const MAX_TASK_LENGTH = 8000;
const PREVIEW_TIMEOUT_MS = 15000;
const LAUNCH_TIMEOUT_MS = 40000;

function invalid<T>(status: number, error: string): ValidationResult<T> {
  return { ok: false, status, error };
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function optionalIdentifier(
  body: Record<string, unknown>, key: "launch" | "scope" | "name",
): ValidationResult<string | undefined> {
  const value = body[key];
  if (value === undefined) return { ok: true, value: undefined };
  if (typeof value !== "string" || !value || value.length > 256 || value.includes("\0")) {
    return invalid(400, `Invalid ${key}`);
  }
  if (key === "launch" && !IDENTIFIER.test(value)) return invalid(400, "Invalid launch preset");
  if (key === "scope" && !SCOPE.test(value)) return invalid(400, "Invalid scope");
  if (key === "name" && (!TERMINAL_NAME.test(value) || TERMINAL_ID_LIKE.test(value))) {
    return invalid(400, "Invalid terminal name");
  }
  return { ok: true, value };
}

export function parseQuickLaunchBody(body: Record<string, unknown>): ValidationResult<ParsedQuickLaunchBody> {
  const kind = body.kind;
  if (kind !== "bot" && kind !== "team") return invalid(400, "Expected kind bot or team");
  const targetKey = kind === "bot" ? "bot" : "team";
  const allowed = new Set<string>([...BASE_KEYS, targetKey]);
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) return invalid(400, `Unsupported field: ${key}`);
  }
  const target = body[targetKey];
  if (typeof target !== "string" || !IDENTIFIER.test(target)) {
    return invalid(400, `Invalid ${targetKey}`);
  }
  const home = body.home;
  if (!isNonEmptyString(home) || home.length > 4096 || home.includes("\0")) {
    return invalid(400, "Invalid home");
  }
  const cwd = body.cwd;
  if (!isNonEmptyString(cwd) || cwd.length > 4096 || cwd.includes("\0")) {
    return invalid(400, "Invalid cwd");
  }
  const mode = body.mode;
  if (mode !== undefined && mode !== "ro" && mode !== "rw") return invalid(400, "Expected mode ro or rw");

  let task: string | undefined;
  if (body.task !== undefined) {
    if (typeof body.task !== "string") return invalid(400, "Invalid task");
    const trimmed = body.task.trim();
    if (!trimmed || trimmed.length > MAX_TASK_LENGTH || trimmed.includes("\0") || trimmed.startsWith("-")) {
      return invalid(400, "Invalid task");
    }
    task = trimmed;
  }
  let taskId: string | undefined;
  if (body.taskId !== undefined) {
    if (!isTaskId(body.taskId)) return invalid(400, "Invalid taskId");
    taskId = body.taskId;
  }
  const launch = optionalIdentifier(body, "launch");
  if (!launch.ok) return launch;
  const scope = optionalIdentifier(body, "scope");
  if (!scope.ok) return scope;
  const name = optionalIdentifier(body, "name");
  if (!name.ok) return name;

  return {
    ok: true,
    value: {
      kind,
      home: home.trim(),
      cwd: cwd.trim(),
      target,
      ...(mode !== undefined ? { mode } : {}),
      ...(launch.value !== undefined ? { launch: launch.value } : {}),
      ...(task !== undefined ? { task } : {}),
      ...(taskId !== undefined ? { taskId } : {}),
      ...(scope.value !== undefined ? { scope: scope.value } : {}),
      ...(name.value !== undefined ? { name: name.value } : {}),
    },
  };
}

export function validateControlledCwd(
  registeredHome: string,
  rawCwd: string,
  allowedWorkspaces: readonly string[] = [registeredHome],
): ValidationResult<string> {
  let homeReal: string;
  try {
    homeReal = realpathSync(registeredHome);
  } catch {
    return invalid(404, "Workspace directory not found");
  }
  try {
    if (!statSync(homeReal).isDirectory()) return invalid(404, "Workspace directory not found");
  } catch {
    return invalid(404, "Workspace directory not found");
  }
  if (!isAbsolute(rawCwd)) return invalid(400, "cwd must be an absolute path");
  if (rawCwd.split(/[\\/]+/).some(segment => segment === "..")) {
    return invalid(403, "Path traversal is not allowed");
  }
  const realRoots: string[] = [homeReal];
  for (const candidate of allowedWorkspaces) {
    try {
      const rootReal = realpathSync(candidate);
      if (statSync(rootReal).isDirectory() && !realRoots.includes(rootReal)) realRoots.push(rootReal);
    } catch { /* ignore stale registered workspace */ }
  }
  if (!realRoots.some(root => isInsideDir(rawCwd, root))) return invalid(403, "cwd escapes workspace root");
  let realCwd: string;
  try {
    realCwd = realpathSync(rawCwd);
  } catch (error) {
    const code = (error as { code?: string }).code;
    return invalid(code === "ENOENT" ? 404 : 403, code === "ENOENT" ? "cwd not found" : "cwd not accessible");
  }
  if (!realRoots.some(root => isInsideDir(realCwd, root))) return invalid(403, "cwd escapes workspace root");
  try {
    if (!statSync(realCwd).isDirectory()) return invalid(400, "cwd is not a directory");
  } catch {
    return invalid(404, "cwd not found");
  }
  return { ok: true, value: resolve(rawCwd) };
}

export async function resolveQuickLaunchInput(
  parsed: ParsedQuickLaunchBody,
  registeredHome: string,
  options: { env: NodeJS.ProcessEnv; catalogExecutor?: BoardCatalogExecutor; allowedWorkspaces?: readonly string[] },
): Promise<ValidationResult<QuickLaunchInput>> {
  const cwd = validateControlledCwd(registeredHome, parsed.cwd, options.allowedWorkspaces ?? [registeredHome]);
  if (!cwd.ok) return cwd;
  let catalog;
  try {
    catalog = await collectWorkspaceCatalog(registeredHome, {
      env: options.env,
      ...(options.catalogExecutor ? { executor: options.catalogExecutor } : {}),
    });
  } catch {
    return invalid(502, "workspace catalog unavailable");
  }
  let targetMode: "ro" | "rw" | null = null;
  if (parsed.kind === "bot") {
    targetMode = catalog.bots.find(bot => bot.name === parsed.target)?.mode ?? null;
  } else {
    const team = catalog.teams.find(entry => entry.name === parsed.target);
    targetMode = team?.roles.find(role => role.name === team.leader)?.mode ?? null;
  }
  if (!targetMode) {
    return invalid(400, `${parsed.kind} not declared in workspace: ${parsed.target}`);
  }
  if (parsed.mode === "rw" && targetMode === "ro") {
    return invalid(403, "Cannot widen a read-only target to rw");
  }
  if (parsed.launch !== undefined && !catalog.launches.includes(parsed.launch)) {
    return invalid(400, `Unknown launch preset: ${parsed.launch}`);
  }
  return { ok: true, value: { ...parsed, home: registeredHome, cwd: cwd.value } };
}

export function buildLaunchCliArgs(input: QuickLaunchInput, phase: LaunchPhase): string[] {
  const args = ["launch", input.target, "--home", input.home, "--cwd", input.cwd, "--bg"];
  if (input.kind === "team") args.push("--team");
  if (phase === "preview") args.push("--preview");
  if (input.task !== undefined) args.push("--async", "--task", input.task);
  if (input.mode !== undefined) args.push("--mode", input.mode);
  if (input.launch !== undefined) args.push("--launch", input.launch);
  if (input.taskId !== undefined) args.push("--task-id", input.taskId);
  if (input.scope !== undefined) args.push("--scope", input.scope);
  if (input.name !== undefined) args.push("--name", input.name);
  args.push("--json");
  return args;
}

export function buildLaunchEnv(baseEnv: NodeJS.ProcessEnv, boardUrl: string | null): NodeJS.ProcessEnv {
  const env = catalogCliEnv(baseEnv);
  if (boardUrl) env.BOTS_BOARD_URL = boardUrl;
  return env;
}

export function launchTimeoutMs(phase: LaunchPhase): number {
  return phase === "preview" ? PREVIEW_TIMEOUT_MS : LAUNCH_TIMEOUT_MS;
}

export const defaultLaunchExecutor: BoardLaunchExecutor = (command) => {
  return new Promise<BoardLaunchCommandResult>((resolvePromise) => {
    execFile(process.execPath, [command.entry, ...command.args], {
      cwd: command.cwd,
      env: command.env,
      timeout: command.timeoutMs,
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
      shell: false,
      windowsHide: true,
    }, (error, stdout, stderr) => {
      const numericCode = error && typeof error.code === "number" ? error.code : null;
      resolvePromise({
        status: error ? numericCode : 0,
        stdout: typeof stdout === "string" ? stdout : "",
        stderr: typeof stderr === "string" ? stderr : "",
        ...(error && numericCode === null ? { error: "command failed" } : {}),
      });
    });
  });
};

function safeString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function parseJsonRecord(stdout: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(stdout);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function parseLaunchPreview(stdout: string): QuickLaunchPreviewResult | null {
  const parsed = parseJsonRecord(stdout);
  if (!parsed) return null;
  const launch = isRecord(parsed.launch) ? parsed.launch : null;
  const bot = isRecord(parsed.bot) ? parsed.bot : null;
  const team = isRecord(parsed.team) ? parsed.team : null;
  const cliCommand = isRecord(parsed.cliCommand) ? parsed.cliCommand : null;
  const trust = cliCommand && isRecord(cliCommand.trust) ? cliCommand.trust : null;
  const cli = safeString(launch?.cli);
  const mode = parsed.mode === "ro" || parsed.mode === "rw" ? parsed.mode : null;
  const cwd = safeString(parsed.cwd);
  const effectiveTrust = safeString(trust?.effective);
  if (!cli || !mode || !cwd || !effectiveTrust) return null;
  const teamName = safeString(team?.team);
  const botName = safeString(team?.bot) ?? safeString(bot?.name);
  return {
    ok: true,
    kind: teamName ? "team" : "bot",
    bot: botName,
    team: teamName,
    role: safeString(team?.role) ?? safeString(bot?.role),
    cli,
    provider: safeString(launch?.provider),
    model: safeString(launch?.model),
    thinking: safeString(launch?.thinking),
    mode,
    trust: effectiveTrust,
    cwd,
    launchPreset: safeString(launch?.name),
    matchedBy: safeString(launch?.matchedBy),
    name: safeString(parsed.terminalName),
    scope: safeString(parsed.scope),
    taskId: safeString(parsed.taskId),
  };
}

export function parseLaunchReceipt(stdout: string): QuickLaunchReceipt | null {
  const parsed = parseJsonRecord(stdout);
  if (!parsed || parsed.ok !== true) return null;
  const terminal = safeString(parsed.target);
  const name = safeString(parsed.name);
  const mode = parsed.mode === "ro" || parsed.mode === "rw" ? parsed.mode : null;
  const cwd = safeString(parsed.cwd);
  const launch = isRecord(parsed.launch) ? parsed.launch : null;
  const cli = safeString(launch?.cli);
  if (!terminal || !name || !mode || !cwd || !cli) return null;
  const watcher = safeString(parsed.watcher);
  const team = safeString(parsed.team);
  const runId = safeString(parsed.runId);
  return {
    ok: true,
    terminal,
    name,
    mode,
    cwd,
    launch: {
      cli,
      provider: safeString(launch?.provider),
      model: safeString(launch?.model),
      thinking: safeString(launch?.thinking),
    },
    ...(team ? { team } : {}),
    ...(runId ? { runId } : {}),
    ...(watcher ? { watcher } : {}),
  };
}
