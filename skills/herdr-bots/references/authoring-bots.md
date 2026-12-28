# Create a bot and call it across repositories

A bot carries instructions, skills and permissions and works independently; teams own workflow and local config owns machine preferences. Below `bots` means `node .agents/skills/herdr-bots/scripts/bots.mjs`.

## Create and configure

```sh
bots init reviewer --mode ro --spawn forbidden
bots doc read reviewer
bots resolve reviewer --cwd . --json
bots run reviewer --cwd .
```

Expect `mode=ro`, `bot.spawn=forbidden`, project-root cwd (the caller directory default, or explicit `--cwd`) and fresh `defaults.launch` (Pi). Edit `.herdr-bots/bots/reviewer/AGENTS.md` to name inputs, checks, evidence and stop point. `--local` creates `bots.local/<name>/` overrides; shared writes require a cwd inside the owning repository (`~/.herdr-bots/` for personal). Put project rules in target `AGENTS.md`/`.agents/skills/`, role rules/tools in the bot, model/CLI/filters in caller `config.local.jsonc`, lessons in bot/repo memory, workflow/checks in [teams](teams.md). Console verifies; Coordinator owns one project and scales checks L0–L3; both default `rw` and `spawn=allowed`, delegation still needs authorization. Templates: `bots setup --with-console --with-coordinator` or `bots init <name> --template console|coordinator`.

`bot.jsonc` optional fields:

```jsonc
{ "$schema": "../../runtime/schemas/bot.schema.json", "mode": "ro", "spawn": "forbidden" }
```

`description`/`role` feed `bots ls`/hc labels. `mode` defaults `rw` (`ro` restricts native tools and Pi disables `edit`/`write`; use OS isolation for enforcement). `spawn` defaults `forbidden` (`allowed` permits delegation). `inheritCwdContext` and `includeBotsSkill` default `true`. `skills` adds dirs/collections/`SKILL.md` relative to bot dir. `tools` names form Pi's native allowlist; path entries (with `/`, `\`, leading `.`, or `.ts`/`.mts`/`.mjs`/`.js`) add tool paths; empty uses Pi defaults; `excludeTools` removes more native tools; Pi always excludes `*subagent*`.

## Context subjects

Four context subjects (`repo`, `bot`, `team`, `role`) share four-piece directories: optional `AGENTS.md`, `AGENTS.local.md`, `skills/` and `tools/`. `inspectContextSubjectDir` probes each with controlled-path and symlink checks; Bot accepts legacy `memory.local.md`; repo local rules follow shared rules; team selects only named members while role auto-discovers its own. Prompts inject as `session → bot → repo → team → role`, shared before local. Target `cwd` keeps only native rules and `.agents/skills/`, never `cwd/tools`.

## Local context and skill filters

Filters live in caller `.herdr-bots/config.local.jsonc`, applied from `defaults` to exact bot reference to [team role](teams.md#context-permissions-and-role-bindings); omitted fields persist, lists replace.

```jsonc
{
  "defaults": { "launch": { "cli": "pi" }, "context": { "repo": false }, "skills": { "cwd": false } },
  "bots": { "reviewer": { "skills": { "cwd": ["code-review"] } } }
}
```

`context` booleans select `cwd` native instructions, `bot` `AGENTS.md`/`AGENTS.local.md` and `repo` saved repository instructions (`AGENTS.local.md` after shared). `skills` values are `true`, `false`/`[]`, or immediate directory names containing `SKILL.md` for `cwd`, bot `skills/` plus manifest paths, or saved repository skills. `tools` values for `bot`/`repo` are `true`, `false`/`[]`, or names (no paths/globs). Filter `tools:reviewer` with that full key. Project skills default to discovery outside the bot home workspace when `inheritCwdContext` is enabled.

Inspect `bots resolve reviewer --cwd . --json` for `config.sources`, prompt files, `skillPaths`, `skillEntries`, `missingSkillPaths`. Session rules load first; `--no-repo` skips saved repository sources. Pi uses `--no-skills` plus explicit paths; Codex gets a tagged prompt with `<available_skills>` guiding `bots skills read <name>`; AGY mirrors visible Skills under `<bundleDir>/.agents/skills/` and splits prompts over 20,000 bytes into `layers/layer-N` with `--add-dir`. Check `cliCommand.notes` for degraded capabilities.

AGY reads `AGENTS.md` from `cwd` up to the checkout root. Compare `cliCommand.context.promptFiles` with `cliCommand.composedPrompt.sources` to see which files the bundle supplies. For example, starting in the bot directory loads its `AGENTS.md` natively. The bundle still supplies session rules, `AGENTS.local.md` and instructions outside that path. The `PreToolUse` hook blocks native subagents, workflows, ask popups, schedules, daemon commands, artifact writes and bare `hc run` launches of Pi, AGY and Codex. Use `bots run` or `bots team run` for authorized delegation.

## Skills and tools

Skills come from built-in `bots-cli`, role-private `teams/<team>/roles/<role>/skills/`, selected shared team skills, bot `skills/`, extra `bot.jsonc` `skills` paths, saved repository `skills/` and `<cwd>/.agents/skills/`. Effective names resolve once per name with precedence `cwd < repo < bot < team < role` (built-in `bots-cli` stays first). `bots skills ls [--json]` returns `name`/`source`/`description`/`location`/`files`; `bots skills read <name> [subpath] [--json]` reads `SKILL.md` or a relative file, rejecting filtered Skills, `..`, absolute paths and symlink escapes.

Tools consume the same context subject stack (`buildContextSubjectStack`) from controlled `.herdr-bots/` layers in priority **role > team > bot > repo** (compact `role/team > bot > repo`); within a layer `*.local.*` overrides shared names, same-layer same-nature duplicates fail closed, and final `ro` gating hides and rejects every `rw` tool:

| Layer | Discovery | Selection |
| --- | --- | --- |
| role | auto-discovered `<teamDir>/roles/<role>/tools/` plus legacy relative `roles.<role>.tools` paths | selected / automatic for its role |
| team | `<teamDir>/tools/*.{ts,mts,mjs,js}` + `*.local.*` | assigned names/paths |
| bot | `<botDir>/tools/*` + `*.local.*`, plus `bot.jsonc` `tools` paths | `tools.bot` |
| repo | `<repoMemoryDir>/tools/*` + `*.local.*` | `tools.repo` |

A tool module default-exports a plain object or zero-import factory `(s) => ({ ... })` using builder `s` (`object`, `string`, `number`, `integer`, `boolean`, `enum`, `array`, `.describe`, `.optional(default?)`). `name` matches `^[a-z0-9][a-z0-9_-]*$`; `description` is one line; `mode` is `ro`/`rw` (default `rw`); `inputSchema` is JSON Schema (`type: "object"`); `run(input, ctx)` returns JSON-serializable data/string. Node imports `.ts`/`.mts`/`.mjs`/`.js`; configured bot/team paths stay relative inside the controlled directory and reject absolute paths, `..`, symlink escapes. Keep top-level and factory **side-effect free**: resolve, `bots tools ls/show` and `doctor` read metadata; `bots tools run` executes `run`.



```sh
bots skills ls --json
bots skills read code-review references/checklist.md
bots tools ls --all --json
bots tools show list_notes --json
bots tools run list_notes --arg limit=5 --json
bots tools run list_notes --input - --json < input.json
```

`ctx` is `{ home, cwd, bot, team, role, runId, mode, boardUrl, hcTerminalId }`. `--arg key=value` converts by schema; `--input <json|->` is exclusive with `--arg`. `--json` prints `{ ok: true, tool, mode, data }` or `{ ok: false, tool, error }` with exit 1. `ro` hides and blocks every `rw` tool; `--all` and `bots resolve --json` mark blocked/filtered entries with reasons. Outside a session pass `--bot <ref>` or `--team <team> --role <role>` with `--cwd`, `--home`/`-g` and optional `--mode`. `resolve --json` lists `tools.available`, `tools.blocked`, `tools.filtered`, `tools.missingToolPaths` and `skills` without writing files. Launches inject a compact `<available_tools>` index; AGY/Codex compose it into prompts and Pi appends a materialized slice. Full schemas stay on demand via `bots tools show`; types live at `.herdr-bots/runtime/types/tool.d.ts`, refreshed by `bots setup`; `bots doctor` validates configured tools.
