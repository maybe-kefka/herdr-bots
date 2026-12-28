import type { Command } from "commander";
import type { BotMode } from "../types.js";
import { resolveCapabilityIdentity } from "../tools/index.js";
import { readSkillFile, resolveSkillsFromStack } from "../workspace/skills.js";
import { workspaceHomeOpts } from "../workspace/cli-helpers.js";

function addSkillOptions(command: Command): Command {
  return command
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--cwd <dir>", "Target working directory (defaults to the session cwd or bot directory)")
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

export function registerSkillsCommand(program: Command): void {
  const skills = program.command("skills").description("List and read Skills visible to the current bot or team role");
  addSkillOptions(skills.command("ls").description("List visible Skills and their sources")).action((opts) => {
    const identity = resolveCapabilityIdentity(identityOptions(opts));
    const resolved = resolveSkillsFromStack(identity.stack, {
      cwd: identity.cwd,
      settings: identity.settings,
      includeBotsSkill: identity.bot.includeBotsSkill,
      inheritCwdContext: identity.bot.inheritCwdContext,
      homeOpts: identity.paths.home,
    });
    const output = resolved.entries.map(({ name, source, description, location, root, files }) => ({
      name, source, description, location, root, files,
    }));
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
    const identity = resolveCapabilityIdentity(identityOptions(opts));
    const resolved = resolveSkillsFromStack(identity.stack, {
      cwd: identity.cwd,
      settings: identity.settings,
      includeBotsSkill: identity.bot.includeBotsSkill,
      inheritCwdContext: identity.bot.inheritCwdContext,
      homeOpts: identity.paths.home,
    });
    const result = readSkillFile(resolved.entries, name, subpath);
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
