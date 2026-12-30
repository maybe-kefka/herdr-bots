import { randomUUID } from "node:crypto";
import {
  chmodSync, copyFileSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { basename, dirname, join, resolve } from "node:path";
import type { ComposedPromptPlan, LaunchPlan, ToolIndexPlan } from "../types.js";
import { runtimeEntries } from "../config/runtime-entries.js";
import { renderComposedPrompt } from "../adapters/index.js";
import { renderAvailableTools } from "../tools/index.js";
import { launcherFiles, validateBinShims } from "./launchers.js";
import { formatCommand } from "./shell.js";

function publishTemp(temp: string, destination: string): void {
  // rename(2)/MoveFileExW(MOVEFILE_REPLACE_EXISTING) replace the target atomically without removing it first.
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSync(temp, destination);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if ((code === "EPERM" || code === "EBUSY" || code === "EACCES") && attempt < 4) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * (attempt + 1));
        continue;
      }
      throw error;
    }
  }
}

function atomicWriteText(destination: string, content: string, mode?: number): void {
  mkdirSync(dirname(destination), { recursive: true });
  const temp = `${destination}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, content, { encoding: "utf8", ...(mode !== undefined ? { mode } : {}) });
    if (mode !== undefined && process.platform !== "win32") {
      chmodSync(temp, mode);
    }
    publishTemp(temp, destination);
  } finally {
    rmSync(temp, { force: true });
  }
}

function atomicCopyFile(source: string, destination: string): void {
  mkdirSync(dirname(destination), { recursive: true });
  const temp = `${destination}.${randomUUID()}.tmp`;
  try {
    copyFileSync(source, temp);
    if (process.platform !== "win32") {
      chmodSync(temp, (statSync(source).mode & 0o777) | 0o600);
    }
    publishTemp(temp, destination);
  } finally {
    rmSync(temp, { force: true });
  }
}

const ATOMIC_TEMP_SUFFIX = /\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tmp$/i;

function pruneUnmanaged(directory: string, desired: Set<string>): void {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      pruneUnmanaged(full, desired);
      try {
        if (readdirSync(full).length === 0) rmSync(full, { recursive: true, force: true });
      } catch {
        // Leave directories that became unreadable to a concurrent writer.
      }
      continue;
    }
    if (desired.has(resolve(full))) continue;
    if (ATOMIC_TEMP_SUFFIX.test(entry.name)) continue;
    rmSync(full, { recursive: true, force: true });
  }
}

function composedPromptFiles(composed: ComposedPromptPlan): Array<{ path: string; content: string }> {
  return composed.promptLayers?.length
    ? composed.promptLayers
    : [{ path: composed.outputPath, content: renderComposedPrompt(composed) }];
}

function writeComposedFiles(composed: ComposedPromptPlan, promptFiles: Array<{ path: string; content: string }>): void {
  for (const layer of promptFiles) {
    atomicWriteText(layer.path, layer.content);
  }
  for (const file of composed.generatedFiles ?? []) {
    atomicWriteText(file.path, file.content, file.mode);
  }
  for (const copy of composed.resourceCopies ?? []) {
    atomicCopyFile(copy.source, copy.destination);
  }
}

function materializeBundleFiles(composed: ComposedPromptPlan): void {
  const bundleDir = dirname(composed.outputPath);
  const promptFiles = composedPromptFiles(composed);
  writeComposedFiles(composed, promptFiles);
  const desired = new Set<string>();
  for (const file of promptFiles) desired.add(resolve(file.path));
  for (const file of composed.generatedFiles ?? []) desired.add(resolve(file.path));
  for (const copy of composed.resourceCopies ?? []) desired.add(resolve(copy.destination));
  pruneUnmanaged(resolve(bundleDir, ".agents"), desired);
  pruneUnmanaged(resolve(bundleDir, "layers"), desired);
  pruneUnmanaged(resolve(bundleDir, "resources"), desired);
}

export function materializeComposedPrompt(composed: ComposedPromptPlan): void {
  const bundleDir = dirname(composed.outputPath);
  mkdirSync(bundleDir, { recursive: true });
  if (basename(composed.outputPath) === "AGENTS.md") {
    materializeBundleFiles(composed);
    return;
  }
  writeComposedFiles(composed, composedPromptFiles(composed));
}

export function materializeSessionRules(plan: LaunchPlan): void {
  const session = plan.cliCommand.context.promptFiles[0];
  if (session.kind !== "memory" || session.path !== plan.sessionRulesPath || !session.rendered) {
    throw new Error("Missing planned session rules.");
  }
  atomicWriteText(session.path, session.rendered, 0o600);
}

export function materializeToolIndex(plan: ToolIndexPlan): void {
  mkdirSync(dirname(plan.outputPath), { recursive: true });
  writeFileSync(plan.outputPath, renderAvailableTools(plan.tools), "utf8");
}

export function runChecked(cmd: string, args: string[], opts: SpawnSyncOptions = {}): void {
  const res = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (res.error) {
    throw new Error(`Failed to execute "${cmd}": ${res.error.message}`);
  }
  if (typeof res.status === "number" && res.status !== 0) {
    throw new Error(`Command exited with code ${res.status}: ${formatCommand(cmd, args)}`);
  }
}

export function materializeRuntimeCli(
  binDir: string,
  options: { platform?: NodeJS.Platform; nodePath?: string; entryPath?: string; extraBinShims?: LaunchPlan["extraBinShims"] } = {},
): string[] {
  // Pin Node and the selected Bots entry even when hc uses a different PATH.
  const platform = options.platform ?? process.platform;
  const nodePath = options.nodePath ?? process.execPath;
  const entry = options.entryPath ?? runtimeEntries().botsEntry;
  const shims = options.extraBinShims ?? {};
  validateBinShims(shims);
  const generated = launcherFiles({ platform, nodePath, cliPath: entry });
  for (const [name, cliPath] of Object.entries(shims)) {
    generated.push(...launcherFiles({ platform, nodePath, cliPath, name }));
  }
  // Publish the marker-tolerant helper before the launchers it serves so a refresh never pairs new launchers with an old exact-marker helper.
  const files = platform === "win32"
    ? [...generated].sort((a, b) => Number(b.name.endsWith(".ps1")) - Number(a.name.endsWith(".ps1")))
    : generated;
  mkdirSync(binDir, { recursive: true });
  const written: string[] = [];
  for (const file of files) {
    const dest = join(binDir, file.name);
    // Publish each generated file atomically; the helper-first order keeps concurrent refreshes usable.
    const temp = `${dest}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temp, file.content, { mode: 0o755, flag: "wx" });
      renameSync(temp, dest);
    } finally {
      rmSync(temp, { force: true });
    }
    written.push(dest);
  }
  return written;
}

// 仅投影调度与核验所需字段，完整预览还包含环境、提示词和本地配置。
export function launchSummary(plan: LaunchPlan) {
  const { cli, provider, model, thinking } = plan.launch;
  return {
    bot: plan.team?.bot ?? plan.childEnvVars.BOTS_CURRENT_BOT,
    role: plan.bot.role,
    mode: plan.mode,
    cwd: plan.cwd,
    trust: plan.cliCommand.trust.effective,
    launch: { cli, provider, model, thinking },
    ...(plan.preview && { preview: plan.preview }),
  };
}
