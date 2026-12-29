import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import type { DoctorCheck, DoctorReport, HomeInput } from "../types.js";
import { readSessionRules, SESSION_RULES_PATH } from "../adapters/index.js";
import { AdapterRegistry } from "../config/adapter-registry.js";
import { resolveBoardSettings } from "../config/board-config.js";
import { loadConfig, resolveEffectiveSpawnPolicy, trustedRoots, type LoadedConfig } from "../config/local-config.js";
import { configuredCommands } from "../config/launch.js";
import { projectTrustSupport, canonicalDirectory } from "../config/project-trust.js";
import { loadPeers } from "../workspace/peers.js";
import { listBotsWithErrors } from "../workspace/registry.js";
import { listRepoDocs } from "../workspace/repo-docs.js";
import { expandTilde, normalizeHomePath, resolveBotsPaths } from "../workspace/paths.js";
import { loadTeam, teamNames } from "../workspace/teams.js";
import { assertUniqueToolLayer, loadToolPath, toolPathExists } from "../tools/index.js";
import { isToolPathEntry } from "../workspace/tool-names.js";
import { assertControlledToolPath, resolveControlledToolPath } from "../workspace/tool-paths.js";
import { inspectContextSubjectDir } from "../workspace/context-subjects.js";

function configPeerBase(file: string): string {
  const dir = dirname(file);
  return basename(dir) === ".herdr-bots" ? dirname(dir) : dir;
}

function looksLikeWorkspacePath(spec: string): boolean {
  return (
    spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("~") ||
    spec.includes("/") || spec.includes("\\") || /^[A-Za-z]:[\\/]/.test(spec)
  );
}

function resolveWorkspaceMapTarget(spec: string, layerFile: string): string {
  const expanded = expandTilde(spec.trim());
  const base = configPeerBase(layerFile);
  return normalizeHomePath(isAbsolute(expanded) ? expanded : resolve(base, expanded));
}

function rawSpawnMaps(layer: LoadedConfig["layers"][number]) {
  const result: Array<{ key: string; map: Record<string, unknown> }> = [];
  for (const [bot, { spawn }] of Object.entries(layer.bots ?? {})) {
    if (spawn && typeof spawn === "object" && !Array.isArray(spawn)) {
      result.push({ key: `bots.${bot}.spawn`, map: spawn });
    }
  }
  return result;
}

function commandExists(cmd: string): string | null {
  const res = spawnSync(process.platform === "win32" ? "where.exe" : "which", [cmd], { encoding: "utf8" });
  return res.status === 0 ? res.stdout.trim() : null;
}

export async function runDoctor(homeOpts?: HomeInput): Promise<DoctorReport> {
  const paths = resolveBotsPaths(homeOpts);
  const checks: DoctorCheck[] = [];

  checks.push({
    name: "home",
    ok: existsSync(paths.metaDir),
    detail: `${paths.home} (resolved by: ${paths.resolvedBy})`,
  });

  checks.push({
    name: "gitignore",
    ok: existsSync(paths.gitignoreFile),
    detail: existsSync(paths.gitignoreFile)
      ? paths.gitignoreFile
      : `missing ${paths.gitignoreFile} (run "bots setup")`,
  });

  try {
    readSessionRules();
    checks.push({ name: "session-rules", ok: true, detail: SESSION_RULES_PATH });
  } catch (error) {
    checks.push({ name: "session-rules", ok: false, detail: String(error) });
  }

  const hcPath = commandExists("hc");
  checks.push({
    name: "hc",
    ok: Boolean(hcPath),
    detail: hcPath ?? "not found in PATH",
  });

  checks.push({
    name: "bots-cli-skill",
    ok: existsSync(join(paths.botsCliSkillDir, "SKILL.md")),
    detail: paths.botsCliSkillDir,
  });

  let configured = new Map<string, Set<string | undefined>>();
  let loadedConfig: ReturnType<typeof loadConfig> | null = null;
  try {
    const config = loadConfig(homeOpts);
    loadedConfig = config;
    configured = configuredCommands(config);
    for (const root of trustedRoots(config).paths) {
      const canonical = canonicalDirectory(root);
      checks.push({ name: "trustedRoot", ok: !!canonical, detail: canonical ?? `Not an accessible directory: ${root}` });
    }
    checks.push({
      name: "config",
      ok: config.layers.length > 0,
      detail: config.layers.length ? config.layers.map(layer => layer.file).join(" -> ") : `missing ${config.file} (run "bots setup")`,
    });
    checks.push({
      name: "launch",
      ok: configured.size > 0,
      detail: `default: ${config.launches.get("defaults")?.cli ?? "none"}, ${config.launches.size} launch settings`,
    });
    try {
      const board = resolveBoardSettings({ config, env: process.env });
      checks.push({
        name: "board",
        ok: true,
        detail: `${board.host}:${board.port}${board.publicUrl ? ` (${board.publicUrl})` : ""}`,
      });
    } catch (err) {
      checks.push({
        name: "board",
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  } catch (err) {
    checks.push({ name: "config", ok: false, detail: err instanceof Error ? err.message : String(err) });
  }

  const registry = new AdapterRegistry(paths.metaDir);
  for (const cli of new Set([...registry.names, ...configured.keys()])) {
    const name = `cli:${cli}`;
    try {
      const { adapter, source } = await registry.load(cli);
      const required = configured.has(cli);
      if (required) {
        checks.push({
          name: `trust:${cli}`, ok: true,
          detail: {
            full: "Per-launch project trust (always, never)",
            grant: "Per-launch project trust (always only). Cannot enforce trust=never.",
            native: "Native trust only. Automatic trust may prompt, trust=never is unsupported.",
          }[projectTrustSupport(adapter)],
        });
      }
      for (const override of configured.get(cli) ?? [undefined]) {
        const binary = override ?? adapter.binary;
        const found = adapter.probe ? await adapter.probe(binary) : commandExists(binary);
        checks.push({
          name,
          ok: Boolean(found) || !required,
          detail: `${source} (${binary}): ${found || (required ? "not found" : "not installed, unused")}`,
        });
      }
    } catch (err) {
      checks.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }

  const { bots, failures: botFailures } = listBotsWithErrors(homeOpts);
  const knownTeams = teamNames(paths);
  let peersForSpawn: Record<string, string> | null = null;
  let peersForSpawnError = "";
  try {
    peersForSpawn = loadPeers(homeOpts);
  } catch (err) {
    peersForSpawnError = err instanceof Error ? err.message : String(err);
  }
  if (loadedConfig && peersForSpawn) {
    const issues: string[] = [];
    for (const layer of loadedConfig.layers) {
      for (const { key, map } of rawSpawnMaps(layer)) {
        for (const mapKey of Object.keys(map)) {
          if (mapKey === "." || mapKey === "global") continue;
          if (Object.hasOwn(peersForSpawn, mapKey)) {
            const target = peersForSpawn[mapKey];
            if (!existsSync(join(target, ".herdr-bots"))) {
              issues.push(`${layer.file} ${key}: peer "${mapKey}" (${target}) has no .herdr-bots/`);
            }
            continue;
          }
          if (looksLikeWorkspacePath(mapKey)) {
            const target = resolveWorkspaceMapTarget(mapKey, layer.file);
            if (!existsSync(join(target, ".herdr-bots"))) {
              issues.push(`${layer.file} ${key}: ${mapKey} (${target}) has no .herdr-bots/`);
            }
            continue;
          }
          issues.push(`${layer.file} ${key}: unknown peer alias "${mapKey}"`);
        }
      }
    }
    checks.push({
      name: "spawn-map",
      ok: issues.length === 0,
      detail: issues.length === 0 ? "spawn map workspaces resolve" : issues.join("; "),
    });
  } else if (peersForSpawnError) {
    checks.push({ name: "spawn-map", ok: false, detail: peersForSpawnError });
  }
  for (const failure of botFailures) {
    checks.push({ name: `bot:${failure.name}`, ok: false, detail: failure.error.message });
  }
  for (const bot of bots) {
    try {
      inspectContextSubjectDir(bot.dir, { kind: "bot", id: bot.name });
      checks.push({ name: `subject:bot:${bot.name}`, ok: true, detail: bot.dir });
    } catch (err) {
      checks.push({ name: `subject:bot:${bot.name}`, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
    if (loadedConfig) {
      try {
        const resolved = resolveEffectiveSpawnPolicy(loadedConfig, bot, bot.name);
        const current = resolved.policy.current;
        const missing: string[] = [];
        if (Array.isArray(current)) {
          for (const entry of current) {
            if (entry.startsWith("team:")) {
              const teamName = entry.slice(5);
              if (!knownTeams.includes(teamName)) missing.push(`team:${teamName}`);
            } else if (!bots.some(candidate => candidate.name === entry)) {
              missing.push(entry);
            }
          }
        }
        checks.push({
          name: `spawn:${bot.name}`,
          ok: missing.length === 0,
          detail: missing.length === 0
            ? `effective spawn ${JSON.stringify(current)}`
            : `unknown spawn targets: ${missing.join(", ")}`,
        });
      } catch (err) {
        checks.push({
          name: `spawn:${bot.name}`,
          ok: false,
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }
    const legacy = join(bot.dir, "memory.local.md");
    if (existsSync(legacy)) {
      checks.push({ name: `instructions:${bot.name}`, ok: true, detail: bot.memoryFile === legacy
        ? "Using memory.local.md. Run bots setup --migrate to rename it."
        : "AGENTS.local.md takes precedence. Check memory.local.md for any remaining notes." });
    }
    const missingSkills = bot.skillPaths.filter((p) => !existsSync(p));
    checks.push({
      name: `bot:${bot.name}`,
      ok: missingSkills.length === 0,
      detail:
        missingSkills.length === 0
          ? `${bot.source} (${bot.mode})`
          : `missing skills: ${missingSkills.join(", ")}`,
    });
    let toolDetail = "";
    let toolOk = true;
    try {
      assertControlledToolPath(bot.dir, join(bot.dir, "tools"), `Invalid tool path for ${bot.name}`);
      for (const toolPath of bot.toolPaths) {
        assertControlledToolPath(bot.dir, toolPath, `Invalid tool path for ${bot.name}`);
      }
      const missingTools = bot.toolPaths.filter((p) => !toolPathExists(p));
      if (missingTools.length > 0) {
        toolOk = false;
        toolDetail = `missing tools: ${missingTools.join(", ")}`;
      } else {
        const loadedTools = [];
        const botToolsDir = join(bot.dir, "tools");
        if (toolPathExists(botToolsDir)) loadedTools.push(...await loadToolPath(botToolsDir));
        for (const toolPath of bot.toolPaths) loadedTools.push(...await loadToolPath(toolPath));
        assertUniqueToolLayer(loadedTools, "bot");
        toolDetail = `${loadedTools.length} tools validated`;
      }
    } catch (err) {
      toolOk = false;
      toolDetail = err instanceof Error ? err.message : String(err);
    }
    checks.push({ name: `tools:${bot.name}`, ok: toolOk, detail: toolDetail });
  }

  for (const name of knownTeams) {
    try {
      const team = loadTeam(paths, name);
      inspectContextSubjectDir(team.dir, { kind: "team", id: name });
      const roleSkillCount = Object.values(team.roles).reduce((sum, role) => sum + role.roleSkills.length, 0);
      const sharedSkillCount = Object.values(team.roles).reduce((sum, role) => sum + role.skills.length, 0);
      checks.push({
        name: `team:${name}`,
        ok: true,
        detail: `${team.source}, leader=${team.leader}, ${Object.keys(team.roles).length} roles, ${roleSkillCount} role skills, ${sharedSkillCount} shared skill selections`,
      });
      try {
        let count = 0;
        const teamToolsDir = join(team.dir, "tools");
        assertControlledToolPath(team.dir, teamToolsDir, `Invalid team tool path for ${name}`);
        const teamTools = toolPathExists(teamToolsDir) ? await loadToolPath(teamToolsDir) : [];
        assertUniqueToolLayer(teamTools, `team ${name}`);
        count += teamTools.length;
        for (const [roleName, role] of Object.entries(team.roles)) {
          const roleDir = join(team.dir, "roles", roleName);
          inspectContextSubjectDir(roleDir, { kind: "role", id: `${name}.${roleName}`, rootDir: team.dir });
          const rolePathTools = [];
          const roleToolsDir = join(roleDir, "tools");
          if (toolPathExists(roleToolsDir)) rolePathTools.push(...await loadToolPath(roleToolsDir));
          for (const entry of role.tools) {
            if (isToolPathEntry(entry)) {
              const target = resolveControlledToolPath(team.dir, entry, `Invalid team tool path for ${name}.${roleName}`);
              if (!toolPathExists(target)) throw new Error(`unknown team tool path ${target}`);
              rolePathTools.push(...await loadToolPath(target));
            } else if (!teamTools.some((tool) => tool.definition.name === entry)) {
              throw new Error(`unknown team tool ${entry}`);
            }
          }
          assertUniqueToolLayer(rolePathTools, `role ${name}.${roleName}`);
          count += rolePathTools.length;
        }
        checks.push({ name: `tools:team:${name}`, ok: true, detail: `${count} tools validated` });
      } catch (err) {
        checks.push({ name: `tools:team:${name}`, ok: false, detail: err instanceof Error ? err.message : String(err) });
      }
    } catch (err) {
      checks.push({ name: `team:${name}`, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }

  try {
    const peers = loadPeers(homeOpts);
    for (const [alias, target] of Object.entries(peers)) {
      const hasMeta = existsSync(join(target, ".herdr-bots"));
      checks.push({
        name: `peer:${alias}`,
        ok: hasMeta,
        detail: hasMeta ? target : `${target} (missing .herdr-bots/)`,
      });
    }
  } catch (err) {
    checks.push({ name: "peers", ok: false, detail: err instanceof Error ? err.message : String(err) });
  }

  const repoDocs = listRepoDocs(homeOpts);
  checks.push({
    name: "repos",
    ok: true,
    detail: `${repoDocs.length} repo memory entries`,
  });
  for (const repo of repoDocs) {
    const repoToolsDir = join(repo.dir, "tools");
    try {
      inspectContextSubjectDir(repo.dir, { kind: "repo", id: repo.encoded });
      assertControlledToolPath(repo.dir, repoToolsDir, `Invalid repo tool path for ${repo.encoded}`);
      if (!toolPathExists(repoToolsDir)) continue;
      const loadedTools = await loadToolPath(repoToolsDir);
      assertUniqueToolLayer(loadedTools, `repo ${repo.encoded}`);
      checks.push({ name: `tools:repo:${repo.encoded}`, ok: true, detail: `${loadedTools.length} tools validated` });
    } catch (err) {
      checks.push({ name: `tools:repo:${repo.encoded}`, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }

  return {
    ok: checks.every((c) => c.ok),
    packageRoot: paths.packageRoot,
    home: paths.home,
    homeResolvedBy: paths.resolvedBy,
    checks,
  };
}
