import { join } from "node:path";
import type { BotMode, SkillSelection } from "../types.js";
import { loadToolPath, scanToolDirectory, toolPathExists, type LoadedTool } from "./loader.js";
import { assertControlledToolPath } from "../workspace/tool-paths.js";
import {
  assertNever,
  buildContextSubjectStack,
  toolSourceSpec,
  type AutoToolSourceSpec,
  type ContextSubject,
  type ContextSubjectStack,
  type TeamContextSubject,
} from "../workspace/context-subjects.js";
import type { ResolveToolsOptions, ResolvedToolsView, ToolDefinition, ToolDescriptor, ToolResolution, ToolSource } from "./types.js";

interface Candidate {
  definition: ToolDefinition;
  source: ToolSource;
  sourcePath: string;
  local: boolean;
}

interface Layer {
  source: ToolSource;
  candidates: Candidate[];
}

function descriptor(candidate: Candidate, status: ToolDescriptor["status"], reason?: string): ToolDescriptor {
  return {
    name: candidate.definition.name,
    description: candidate.definition.description,
    mode: candidate.definition.mode,
    source: candidate.source,
    sourcePath: candidate.sourcePath,
    status,
    ...(reason ? { reason } : {}),
  };
}

function selectionAllows(selection: SkillSelection | undefined, name: string): {
  enabled: boolean;
  allowed: boolean;
} {
  if (selection === undefined || selection === true) return { enabled: true, allowed: true };
  if (selection === false) return { enabled: false, allowed: false };
  if (selection.length === 0) return { enabled: false, allowed: false };
  return { enabled: true, allowed: selection.includes(name) };
}

function addLayerCandidate(
  layer: Map<string, Candidate>,
  candidate: Candidate,
  filtered: ToolDescriptor[],
): void {
  const existing = layer.get(candidate.definition.name);
  if (!existing) {
    layer.set(candidate.definition.name, candidate);
    return;
  }
  if (candidate.local && !existing.local) {
    filtered.push(descriptor(existing, "filtered", `Overridden by local tool ${candidate.sourcePath}`));
    layer.set(candidate.definition.name, candidate);
    return;
  }
  if (!candidate.local && existing.local) {
    filtered.push(descriptor(candidate, "filtered", `Overridden by local tool ${existing.sourcePath}`));
    return;
  }
  throw new Error(
    `Duplicate tool "${candidate.definition.name}" in ${candidate.source} layer: ${existing.sourcePath} and ${candidate.sourcePath}`,
  );
}

function withSource(tool: LoadedTool, source: ToolSource): Candidate {
  return { definition: tool.definition, source, sourcePath: tool.sourcePath, local: tool.local };
}

async function loadAutoLayer(options: {
  source: Exclude<ToolSource, "team">;
  spec: AutoToolSourceSpec;
  baseDir: string;
  pathLabel: string;
  filterReason: string | null;
  filtered: ToolDescriptor[];
  missing: string[];
}): Promise<Layer> {
  const { source, spec, filtered, missing } = options;
  const probe = selectionAllows(spec.filter, "__probe__");
  for (const extraPath of spec.extraPaths) {
    assertControlledToolPath(options.baseDir, extraPath, options.pathLabel);
    if (!toolPathExists(extraPath)) missing.push(extraPath);
  }
  const layer = new Map<string, Candidate>();
  if (!probe.enabled) return { source, candidates: [] };
  for (const targetPath of [spec.dir, ...spec.extraPaths]) {
    if (!toolPathExists(targetPath)) continue;
    assertControlledToolPath(options.baseDir, targetPath, options.pathLabel);
    const loaded = await loadToolPath(targetPath);
    for (const tool of loaded) {
      const candidate = withSource(tool, source);
      if (options.filterReason !== null && !selectionAllows(spec.filter, candidate.definition.name).allowed) {
        filtered.push(descriptor(candidate, "filtered", options.filterReason));
        continue;
      }
      addLayerCandidate(layer, candidate, filtered);
    }
  }
  return { source, candidates: [...layer.values()] };
}

async function loadTeamLayer(options: {
  team: TeamContextSubject;
  role: string;
  filtered: ToolDescriptor[];
  missing: string[];
}): Promise<Layer> {
  const spec = toolSourceSpec(options.team);
  assertControlledToolPath(options.team.dir, spec.dir, "Invalid team tool path");
  const loaded = toolPathExists(spec.dir) ? await scanToolDirectory(spec.dir) : [];
  const selected = new Set(spec.names);
  const layer = new Map<string, Candidate>();
  for (const tool of loaded) {
    const candidate = withSource(tool, "team");
    if (selected.has(candidate.definition.name)) {
      addLayerCandidate(layer, candidate, options.filtered);
    } else {
      options.filtered.push(descriptor(candidate, "filtered", `Not assigned to role ${options.role}`));
    }
  }
  for (const name of spec.names) {
    if (!loaded.some((tool) => tool.definition.name === name)) {
      options.missing.push(join(spec.dir, name));
    }
  }
  return { source: "team", candidates: [...layer.values()] };
}

export async function resolveToolsFromStack(stack: ContextSubjectStack, mode: BotMode): Promise<ToolResolution> {
  const filtered: ToolDescriptor[] = [];
  const missingToolPaths: string[] = [];
  const layers: Layer[] = [];
  const ordered: ContextSubject[] = [
    ...(stack.repo ? [stack.repo] : []),
    stack.bot,
    ...(stack.mode === "team" ? [stack.team, stack.role] : []),
  ];

  for (const subject of ordered) {
    switch (subject.kind) {
      case "repo":
        layers.push(await loadAutoLayer({
          source: "repo",
          spec: toolSourceSpec(subject),
          baseDir: subject.dir,
          pathLabel: "Invalid repo tool path",
          filterReason: "Filtered by config tools.repo",
          filtered,
          missing: missingToolPaths,
        }));
        break;
      case "bot":
        layers.push(await loadAutoLayer({
          source: "bot",
          spec: toolSourceSpec(subject),
          baseDir: subject.dir,
          pathLabel: "Invalid bot tool path",
          filterReason: "Filtered by config tools.bot",
          filtered,
          missing: missingToolPaths,
        }));
        break;
      case "team": {
        if (stack.mode !== "team") throw new Error("Team subject outside team stack");
        layers.push(await loadTeamLayer({
          team: subject,
          role: stack.role.role,
          filtered,
          missing: missingToolPaths,
        }));
        break;
      }
      case "role": {
        if (stack.mode !== "team") throw new Error("Role subject outside team stack");
        layers.push(await loadAutoLayer({
          source: "role",
          spec: toolSourceSpec(subject),
          baseDir: stack.team.dir,
          pathLabel: `Invalid role tool path for ${stack.role.id}`,
          filterReason: null,
          filtered,
          missing: missingToolPaths,
        }));
        break;
      }
      default:
        return assertNever(subject, "Unknown tool subject kind");
    }
  }

  // Merge layers in increasing priority: repo < bot < team < role.
  const merged = new Map<string, Candidate>();
  for (const layer of layers) {
    for (const candidate of layer.candidates) {
      const existing = merged.get(candidate.definition.name);
      if (existing) {
        filtered.push(descriptor(existing, "filtered", `Overridden by ${candidate.source} tool ${candidate.sourcePath}`));
      }
      merged.set(candidate.definition.name, candidate);
    }
  }

  const available: ToolDescriptor[] = [];
  const blocked: ToolDescriptor[] = [];
  const definitions = new Map<string, ToolDefinition>();
  for (const candidate of [...merged.values()].sort((a, b) => a.definition.name.localeCompare(b.definition.name))) {
    if (mode === "ro" && candidate.definition.mode === "rw") {
      blocked.push(descriptor(candidate, "blocked", "Blocked in ro mode; tool requires rw"));
      continue;
    }
    available.push(descriptor(candidate, "available"));
    definitions.set(candidate.definition.name, candidate.definition);
  }

  const view: ResolvedToolsView = {
    mode,
    available,
    blocked,
    filtered: filtered.sort((a, b) => a.name.localeCompare(b.name)),
    missingToolPaths: [...new Set(missingToolPaths)],
  };
  return { view, definitions };
}

export async function resolveTools(options: ResolveToolsOptions): Promise<ToolResolution> {
  const stack = buildContextSubjectStack({
    bot: options.bot,
    cwd: options.cwd,
    repoContext: options.repoContext,
    settings: options.settings,
    team: options.team,
  });
  return resolveToolsFromStack(stack, options.mode);
}
