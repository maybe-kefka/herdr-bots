import { randomUUID } from "node:crypto";
import {
  chmodSync, copyFileSync, mkdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { basename, dirname, join } from "node:path";
import type { ComposedPromptPlan, LaunchPlan, ToolIndexPlan } from "../types.js";
import { renderComposedPrompt } from "../adapters/index.js";
import { renderAvailableTools } from "../tools/index.js";
import { launcherFiles, WINDOWS_LAUNCHER_HELPER } from "./launchers.js";
import { formatCommand } from "./shell.js";

function atomicWriteText(destination: string, content: string, mode?: number): void {
  mkdirSync(dirname(destination), { recursive: true });
  const temp = `${destination}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, content, { encoding: "utf8", ...(mode !== undefined ? { mode } : {}) });
    if (mode !== undefined && process.platform !== "win32") {
      chmodSync(temp, mode);
    }
    rmSync(destination, { force: true });
    renameSync(temp, destination);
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
    rmSync(destination, { force: true });
    renameSync(temp, destination);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function materializeComposedPrompt(composed: ComposedPromptPlan): void {
  const bundleDir = dirname(composed.outputPath);
  mkdirSync(bundleDir, { recursive: true });
  if (basename(composed.outputPath) === "AGENTS.md") {
    rmSync(join(bundleDir, ".agents"), { recursive: true, force: true });
    rmSync(join(bundleDir, "layers"), { recursive: true, force: true });
    rmSync(join(bundleDir, "resources"), { recursive: true, force: true });
  }
  if (composed.promptLayers?.length) {
    for (const layer of composed.promptLayers) {
      atomicWriteText(layer.path, layer.content);
    }
  } else {
    atomicWriteText(composed.outputPath, renderComposedPrompt(composed));
  }
  for (const file of composed.generatedFiles ?? []) {
    atomicWriteText(file.path, file.content, file.mode);
  }
  for (const copy of composed.resourceCopies ?? []) {
    atomicCopyFile(copy.source, copy.destination);
  }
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
  options: { platform?: NodeJS.Platform; nodePath?: string; entryPath?: string } = {},
): string[] {
  // Resolve the install symlink and pin Node even when hc uses a different PATH.
  const platform = options.platform ?? process.platform;
  const nodePath = options.nodePath ?? process.execPath;
  const entry = options.entryPath ?? realpathSync(process.argv[1]);
  const generated = launcherFiles(platform, nodePath, entry);
  // Publish the marker-tolerant helper before the launchers it serves so a refresh never pairs new launchers with an old exact-marker helper.
  const files = platform === "win32"
    ? [...generated].sort((a, b) => Number(b.name === WINDOWS_LAUNCHER_HELPER) - Number(a.name === WINDOWS_LAUNCHER_HELPER))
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
    board: plan.board,
  };
}
