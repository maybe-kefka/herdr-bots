import { join } from "node:path";
import type { SkillSelection } from "../types.js";
import { loadToolPath, scanToolDirectory, toolPathExists, type LoadedTool } from "./loader.js";
import { isToolPathEntry } from "../workspace/tool-names.js";
import { assertControlledToolPath, resolveControlledToolPath } from "../workspace/tool-paths.js";
import type { ResolveToolsOptions, ResolvedToolsView, ToolDefinition, ToolDescriptor, ToolResolution, ToolSource } from "./types.js";

interface Candidate {
  definition: ToolDefinition;
  source: ToolSource;
  sourcePath: string;
  local: boolean;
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

function selectionAllows(scope: "bot" | "repo", settings: ResolveToolsOptions["settings"], name: string): {
  enabled: boolean;
  allowed: boolean;
} {
  const selection: SkillSelection | undefined = settings?.tools?.[scope];
  if (selection === undefined || selection === true) return { enabled: true, allowed: true };
  if (selection === false) return { enabled: false, allowed: false };
  if (Array.isArray(selection) && selection.length === 0) return { enabled: false, allowed: false };
  return { enabled: true, allowed: Array.isArray(selection) && selection.includes(name) };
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

export async function resolveTools(options: ResolveToolsOptions): Promise<ToolResolution> {
  const filtered: ToolDescriptor[] = [];
  const missingToolPaths: string[] = [];
  const merged = new Map<string, Candidate>();
  const layers: Array<{ source: ToolSource; candidates: Candidate[] }> = [];

  // Repo layer
  if (options.repoContext) {
    const selection = selectionAllows("repo", options.settings, "__probe__");
    if (selection.enabled) {
      const repoDir = join(options.repoContext.dir, "tools");
      assertControlledToolPath(options.repoContext.dir, repoDir, "Invalid repo tool path");
      if (toolPathExists(repoDir)) {
        const loaded = await scanToolDirectory(repoDir);
        const layer = new Map<string, Candidate>();
        for (const tool of loaded) {
          const candidate = withSource(tool, "repo");
          const allowed = selectionAllows("repo", options.settings, candidate.definition.name);
          if (!allowed.allowed) {
            filtered.push(descriptor(candidate, "filtered", "Filtered by config tools.repo"));
            continue;
          }
          addLayerCandidate(layer, candidate, filtered);
        }
        layers.push({ source: "repo", candidates: [...layer.values()] });
      }
    }
  }

  // Bot layer
  assertControlledToolPath(options.bot.dir, join(options.bot.dir, "tools"), "Invalid bot tool path");
  for (const targetPath of options.bot.toolPaths) {
    assertControlledToolPath(options.bot.dir, targetPath, "Invalid bot tool path");
    if (!toolPathExists(targetPath)) missingToolPaths.push(targetPath);
  }
  const botSelection = selectionAllows("bot", options.settings, "__probe__");
  if (botSelection.enabled) {
    const botLayer = new Map<string, Candidate>();
    const botSources: string[] = [join(options.bot.dir, "tools"), ...options.bot.toolPaths];
    for (const targetPath of botSources) {
      if (!toolPathExists(targetPath)) continue;
      const loaded = await loadToolPath(targetPath);
      for (const tool of loaded) {
        const candidate = withSource(tool, "bot");
        const allowed = selectionAllows("bot", options.settings, candidate.definition.name);
        if (!allowed.allowed) {
          filtered.push(descriptor(candidate, "filtered", "Filtered by config tools.bot"));
          continue;
        }
        addLayerCandidate(botLayer, candidate, filtered);
      }
    }
    layers.push({ source: "bot", candidates: [...botLayer.values()] });
  }

  // Team and role layer
  if (options.team) {
    const teamDir = options.team.dir;
    const teamDirPath = join(teamDir, "tools");
    assertControlledToolPath(teamDir, teamDirPath, "Invalid team tool path");
    const roleRefs = options.team.tools ?? [];
    const roleNames = new Set(roleRefs.filter((entry) => !isToolPathEntry(entry)));
    const teamLayer = new Map<string, Candidate>();
    const loadedTeam = toolPathExists(teamDirPath) ? await scanToolDirectory(teamDirPath) : [];
    for (const tool of loadedTeam) {
      const candidate = withSource(tool, "team");
      if (roleNames.has(candidate.definition.name)) {
        addLayerCandidate(teamLayer, candidate, filtered);
      } else {
        filtered.push(descriptor(candidate, "filtered", `Not assigned to role ${options.team.role}`));
      }
    }
    const roleLayer = new Map<string, Candidate>();
    for (const entry of roleRefs) {
      if (!isToolPathEntry(entry)) {
        if (loadedTeam.some((tool) => tool.definition.name === entry)) continue;
        missingToolPaths.push(join(teamDirPath, entry));
        continue;
      }
      const targetPath = resolveControlledToolPath(teamDir, entry, "Invalid team tool path");
      if (!toolPathExists(targetPath)) {
        missingToolPaths.push(targetPath);
        continue;
      }
      const loaded = await loadToolPath(targetPath);
      for (const tool of loaded) {
        addLayerCandidate(roleLayer, withSource(tool, "role"), filtered);
      }
    }
    layers.push({ source: "team", candidates: [...teamLayer.values()] });
    layers.push({ source: "role", candidates: [...roleLayer.values()] });
  }

  // Merge layers in increasing priority: repo < bot < team < role.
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
    if (options.mode === "ro" && candidate.definition.mode === "rw") {
      blocked.push(descriptor(candidate, "blocked", "Blocked in ro mode; tool requires rw"));
      continue;
    }
    available.push(descriptor(candidate, "available"));
    definitions.set(candidate.definition.name, candidate.definition);
  }

  const view: ResolvedToolsView = {
    mode: options.mode,
    available,
    blocked,
    filtered: filtered.sort((a, b) => a.name.localeCompare(b.name)),
    missingToolPaths: [...new Set(missingToolPaths)],
  };
  return { view, definitions };
}
