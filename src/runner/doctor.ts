import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { DoctorCheck, DoctorReport, HomeInput } from "../types.js";
import { readSessionRules, SESSION_RULES_PATH } from "../adapters/index.js";
import { AdapterRegistry } from "../config/adapter-registry.js";
import { resolveBoardSettings } from "../config/board-config.js";
import { loadConfig, trustedRoots } from "../config/local-config.js";
import { configuredCommands } from "../config/launch.js";
import { projectTrustSupport, canonicalDirectory } from "../config/project-trust.js";
import { loadPeers } from "../workspace/peers.js";
import { listBotsWithErrors } from "../workspace/registry.js";
import { listRepoDocs } from "../workspace/repo-docs.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { loadTeam, teamNames } from "../workspace/teams.js";
import { assertUniqueToolLayer, loadToolPath, toolPathExists } from "../tools/index.js";
import { isToolPathEntry } from "../workspace/tool-names.js";
import { assertControlledToolPath, resolveControlledToolPath } from "../workspace/tool-paths.js";
import { inspectContextSubjectDir } from "../workspace/context-subjects.js";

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
  try {
    const config = loadConfig(homeOpts);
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

  for (const name of teamNames(paths)) {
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
