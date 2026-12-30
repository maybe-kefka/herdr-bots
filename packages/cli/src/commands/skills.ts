import type { Command } from "commander";
import type { BotMode } from "@herdr-bots/bots/types";
import { resolveCapabilityIdentity } from "@herdr-bots/bots/tools";
import { readSkillFile, resolveSkillsFromStack } from "@herdr-bots/bots/workspace";
import { workspaceHomeOpts } from "../cli-helpers.js";

function addSkillOptions(command: Command): Command {
  return command
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--cwd <dir>", "Target working directory (default: current directory)")
    .option("--repo <path>", "Explicit target repository path for repo memory")
    .option("--no-repo", "Disable repo memory")
    .option("--bot <ref>", "Bot reference instead of an active session")
    .option("--team <team>", "Team name for explicit identity resolution")
    .option("--role <role>", "Team role for explicit identity resolution")
    .option("--mode <mode>", "Override session mode (ro|rw)")
    .option("--json", "Output JSON", false);
}

function identityOptions(opts: Record<string, unknown>) {
  return {
    bot: opts.bot as string | undefined,
    team: opts.team as string | undefined,
    role: opts.role as string | undefined,
    mode: opts.mode as BotMode | undefined,
    cwd: opts.cwd as string | undefined,
    repo: opts.repo === false ? null : (opts.repo as string | undefined),
    noRepo: opts.repo === false,
    homeOpts: workspaceHomeOpts({ home: opts.home as string | undefined, global: Boolean(opts.global) }),
  };
}

function visibleSkills(opts: Record<string, unknown>) {
  const identity = resolveCapabilityIdentity(identityOptions(opts));
  const dirs = identity.inSession && identity.env.BOTS_SESSION_SKILL_DIRS;
  const extraSkillDirs: unknown = dirs ? JSON.parse(dirs) : [];
  if (!Array.isArray(extraSkillDirs) || !extraSkillDirs.every(dir => typeof dir === "string")) {
    throw new Error("Invalid session skill directories.");
  }
  return resolveSkillsFromStack(identity.stack, {
    cwd: identity.cwd,
    settings: identity.settings,
    includeBotsSkill: identity.bot.includeBotsSkill,
    inheritCwdContext: identity.bot.inheritCwdContext,
    homeOpts: identity.paths.home,
    extraSkillDirs,
  }).entries;
}

export function registerSkillsCommand(program: Command): void {
  const skills = program.command("skills").description("List and read Skills visible to the current bot or team role");
  addSkillOptions(skills.command("ls").description("List visible Skills and their sources")).action((opts) => {
    const output = visibleSkills(opts);
    if (opts.json) {
      console.log(JSON.stringify(output, null, 2));
      return;
    }
    if (output.length === 0) {
      console.log("No skills visible.");
      return;
    }
    for (const skill of output) {
      console.log(`${skill.name} [${skill.source}] ${skill.description}`);
      console.log(`  ${skill.location}`);
    }
  });

  addSkillOptions(
    skills.command("read <name> [subpath]")
      .description("Read a visible skill SKILL.md or a relative file inside it"),
  ).action((name: string, subpath: string | undefined, opts) => {
    const result = readSkillFile(visibleSkills(opts), name, subpath);
    if (opts.json) {
      console.log(JSON.stringify({
        name: result.entry.name,
        source: result.entry.source,
        path: result.file,
        relative: result.relative,
        content: result.content,
      }, null, 2));
      return;
    }
    process.stdout.write(result.content);
  });
}
