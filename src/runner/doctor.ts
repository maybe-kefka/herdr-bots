import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { DoctorCheck, DoctorReport, HomeInput } from "../types.js";
import { readSessionRules, SESSION_RULES_PATH } from "../adapters/index.js";
import { AdapterRegistry } from "../config/adapter-registry.js";
import { resolveBoardSettings } from "../config/board-config.js";
import { loadConfig, trustedRoots } from "../config/local-config.js";
import { configuredCommands } from "../config/launch.js";
import { projectTrustSupport, canonicalDirectory } from "../config/project-trust.js";
import { loadPeers } from "../workspace/peers.js";
import { listBots } from "../workspace/registry.js";
import { listRepoDocs } from "../workspace/repo-docs.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { loadTeam, teamNames } from "../workspace/teams.js";
import { loadToolPath, toolPathExists } from "../tools/index.js";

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

  const bots = listBots(homeOpts);
  for (const bot of bots) {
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
    const missingTools = bot.toolPaths.filter((p) => !toolPathExists(p));
    let toolDetail = "";
    let toolOk = missingTools.length === 0;
    if (missingTools.length > 0) {
      toolDetail = `missing tools: ${missingTools.join(", ")}`;
    } else {
      try {
        let count = 0;
        const botToolsDir = join(bot.dir, "tools");
        if (toolPathExists(botToolsDir)) count += (await loadToolPath(botToolsDir)).length;
        for (const toolPath of bot.toolPaths) count += (await loadToolPath(toolPath)).length;
        toolDetail = `${count} tools validated`;
      } catch (err) {
        toolOk = false;
        toolDetail = err instanceof Error ? err.message : String(err);
      }
    }
    checks.push({ name: `tools:${bot.name}`, ok: toolOk, detail: toolDetail });
  }

  for (const name of teamNames(paths)) {
    try {
      const team = loadTeam(paths, name);
      checks.push({ name: `team:${name}`, ok: true, detail: `${team.source}, leader=${team.leader}, ${Object.keys(team.roles).length} roles` });
      try {
        let count = 0;
        const teamToolsDir = join(team.dir, "tools");
        const teamTools = toolPathExists(teamToolsDir) ? await loadToolPath(teamToolsDir) : [];
        count += teamTools.length;
        for (const role of Object.values(team.roles)) {
          for (const entry of role.tools) {
            const pathLike = /[\\/]/.test(entry) || entry.startsWith(".") || /\.(?:ts|mts|mjs|js)$/.test(entry);
            if (pathLike) {
              const target = resolve(team.dir, entry);
              if (!toolPathExists(target)) throw new Error(`unknown team tool path ${target}`);
              count += (await loadToolPath(target)).length;
            } else if (!teamTools.some((tool) => tool.definition.name === entry)) {
              throw new Error(`unknown team tool ${entry}`);
            }
          }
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
    if (!toolPathExists(repoToolsDir)) continue;
    try {
      const count = (await loadToolPath(repoToolsDir)).length;
      checks.push({ name: `tools:repo:${repo.encoded}`, ok: true, detail: `${count} tools validated` });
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
