import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { assignmentTemplates, runtimeEntries } from "../config/runtime-entries.js";
import type { BotMode, HomeInput, SpawnPolicy } from "../types.js";
import { assertCanWriteTracked } from "../workspace/docs-store.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { validateBotName } from "../workspace/registry.js";
import { parseBotSpawnPolicy } from "../workspace/spawn-policy.js";

export function botTemplates(): readonly string[] {
  return runtimeEntries().templates ?? assignmentTemplates;
}

export function initBot(
  name: string,
  options: {
    homeOpts?: HomeInput;
    local?: boolean;
    template?: string;
    mode?: BotMode;
    spawn?: SpawnPolicy;
    description?: string;
    callerCwd?: string;
  } = {}
) {
  validateBotName(name);
  const paths = resolveBotsPaths(options.homeOpts);

  if (!options.local) {
    const callerCwd = options.callerCwd ?? process.cwd();
    assertCanWriteTracked(callerCwd, paths.home, `creating shared bot "${name}"`);
  }

  const baseDir = options.local ? paths.localBotsDir : paths.botsDir;
  const botDir = join(baseDir, name);

  if (existsSync(botDir)) {
    throw new Error(`Bot directory already exists: ${botDir}`);
  }

  if (options.template) {
    const templates = botTemplates();
    const templateDir = join(paths.templatesDir, options.template);
    if (!templates.includes(options.template) || !existsSync(templateDir)) {
      throw new Error(
        `Unknown bot template "${options.template}" (looked in ${paths.templatesDir}). Available templates: ${templates.join(", ")}`
      );
    }
    mkdirSync(join(botDir, "skills"), { recursive: true });
    cpSync(templateDir, botDir, { recursive: true });
    return { name, dir: botDir, local: Boolean(options.local), template: options.template };
  }

  const mode = options.mode ?? "rw";
  const spawn = parseBotSpawnPolicy(options.spawn ?? false, "Invalid spawn option");
  const description = options.description ?? `${name} bot`;

  mkdirSync(join(botDir, "skills"), { recursive: true });

  const configContent = `{
  "$schema": "../../runtime/schemas/bot.schema.json",
  "description": ${JSON.stringify(description)},
  "mode": ${JSON.stringify(mode)},
  "spawn": ${JSON.stringify(spawn)},
  "inheritCwdContext": true,
  // Extra shared skill paths (relative to this bot directory or absolute)
  "skills": []
}
`;

  const agentsContent = `# ${name}

${description}.

## Boundaries

- Operate within the assigned working directory and mode (\`${mode}\`).
- When durable repository or role lessons emerge, record them with \`bots\` (run \`bots --skill\` for syntax).
`;

  writeFileSync(join(botDir, "bot.jsonc"), configContent, "utf8");
  writeFileSync(join(botDir, "AGENTS.md"), agentsContent, "utf8");

  return { name, dir: botDir, local: Boolean(options.local), template: null };
}
