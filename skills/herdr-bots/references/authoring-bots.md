# Create a bot and call it across repositories

A bot carries instructions, skills and permissions and works independently; teams own workflow and local config owns machine preferences. Below `bots` means `node .agents/skills/herdr-bots/scripts/bots.mjs`.

## Create and configure

```sh
bots init reviewer --mode ro --spawn forbidden
bots doc read reviewer
bots resolve reviewer --cwd . --json
bots run reviewer --cwd .
```

Expect `mode=ro`, `bot.spawn=forbidden`, caller-directory cwd (or `--cwd`) and fresh `defaults.launch` (Pi). Edit `.herdr-bots/bots/reviewer/AGENTS.md` to name inputs, checks, evidence and stop point. `--local` creates `bots.local/<name>/` overrides; shared writes require a cwd inside the owning repository (`~/.herdr-bots/` for personal). Put project rules in target `AGENTS.md`/`.agents/skills/`, role rules/tools in the bot, model/CLI/filters in caller `config.local.jsonc`, lessons in bot/repo memory, workflow/checks in [teams](teams.md). Templates: `bots setup --with-console --with-coordinator` or `bots init <name> --template console|coordinator|supervisor|router`.

`bot.jsonc` optional fields:

```jsonc
{ "$schema": "../../runtime/schemas/bot.schema.json", "mode": "ro", "spawn": "forbidden" }
```

`description`/`role` feed `bots ls`/hc labels. `mode` defaults `rw` (`ro` restricts native tools and Pi disables `edit`/`write`; use OS isolation for enforcement). `spawn` defaults `forbidden` (`allowed` permits delegation). `inheritCwdContext` and `includeBotsSkill` default `true`. `skills` adds paths relative to the bot dir. `tools` names form Pi's allowlist; path entries add tool paths; `excludeTools` removes more; Pi always excludes `*subagent*`.

Optional `taskHandler: { session: "resident" | "per-task", capabilities: ["..."] }` registers the bot as a task Handler for the Board, router and `bots task handlers --json` (Schema and runtime agree). `bots setup --with-supervisor` adds the resident project Handler (`software-dev`, `code-review`, `release`); `--with-router` adds the `ro`, `spawn=forbidden`, per-task `routing` Handler that uses `bots task handlers`, `bots ask --task-id`, `bots task handoff <handler> --task-id <id>` (then detaches) and `bots task reply/done`. Only the current Owner may hand off or close; `ownerEpoch` advances per handoff and running Workers block it unless `--force`/UI confirms while old Workers keep reporting to their starter.

## Context subjects

Four context subjects (`repo`, `bot`, `team`, `role`) share four-piece directories: optional `AGENTS.md`, `AGENTS.local.md`, `skills/` and `tools/`. Bot accepts legacy `memory.local.md`; repo local rules follow shared rules; team selects only named members while role auto-discovers `roles/<role>/skills/` and legacy `roles/<role>/tools` paths. Prompts inject as `session → bot → repo → team → role`, shared before local. Target `cwd` keeps only native rules and `.agents/skills/`, never `cwd/tools`.

Filters in `.herdr-bots/config.local.jsonc` apply `defaults` → exact bot → [team role](teams.md#context-permissions-and-role-bindings); omitted fields persist, lists replace. `context` booleans select `cwd`/`bot`/`repo` instructions; `skills` values are `true`, `false`/`[]`, or directory names for `cwd`, bot `skills/` plus manifest paths, or repo skills; `tools` (`bot`/`repo`) are `true`, `false`/`[]`, or names (`tools:reviewer` filters that key). Project skills default to discovery outside the bot home workspace when `inheritCwdContext` is enabled. Inspect `bots resolve reviewer --cwd . --json` for `config.sources`, `promptFiles`, `skillPaths`, `skillEntries`, `missingSkillPaths`; session rules load first and `--no-repo` skips repo sources. Pi uses `--no-skills` plus explicit paths; Codex gets a tagged prompt with `<available_skills>`; AGY mirrors Skills under `<bundleDir>/.agents/skills/`, splits prompts over 20,000 bytes into `layers/layer-N` with `--add-dir` and reads `AGENTS.md` from `cwd` natively while the bundle supplies the rest.

Native boundaries keep work in `bots`: Codex always receives `--disable multi_agent`, Pi excludes native subagent tools, and AGY's `PreToolUse` hook blocks `invoke_subagent`/`define_subagent`/`run_workflow`/`swarm`, `ask_question`, `schedule`, `run_command` with `IsDaemon: true`, `write_file`/`edit_file` carrying `ArtifactMetadata`, and bare `hc run` launches of Pi/AGY/Codex. Ordinary commands and writes keep their permissions; use `bots run`/`bots team run`, `bots ask`/`bots exec`/`bots artifact` instead.

## Skills and tools

Skills come from built-in `bots-cli`, role-private `teams/<team>/roles/<role>/skills/`, selected team skills, bot `skills/`, `bot.jsonc` `skills`, saved repo `skills/` and `<cwd>/.agents/skills/`, resolving once per name as `cwd < repo < bot < team < role` (`bots-cli` first). `bots skills ls [--json]` returns `name`/`source`/`description`/`location`/`files`; `bots skills read <name> [subpath] [--json]` reads `SKILL.md` or a relative file, rejecting filtered Skills, `..`, absolute paths and symlink escapes.

Tools consume the same subject stack from controlled `.herdr-bots/` layers in priority **role > team > bot > repo** (`role/team > bot > repo`); within a layer `*.local.*` overrides shared names, same-layer same-nature duplicates fail closed, and final `ro` hides and rejects every `rw` tool. Role `roles/<role>/tools/` and legacy `roles.<role>.tools` paths auto-discover; team selects only assigned names/paths; bot reads `tools/*` plus `bot.jsonc` `tools` paths; repo reads repo memory `tools/*` (`tools.bot`, `tools.repo` filters).

A tool module default-exports a plain object or zero-import factory `(s) => ({ ... })` using builder `s` (`object`, `string`, `number`, `integer`, `boolean`, `enum`, `array`, `.describe`, `.optional(default?)`). `name` matches `^[a-z0-9][a-z0-9_-]*$`; `description` is one line; `mode` is `ro`/`rw` (default `rw`); `inputSchema` is JSON Schema (`type: "object"`); `run(input, ctx)` returns JSON-serializable data/string. Configured paths stay relative inside the controlled directory and reject absolute paths, `..` and symlink escapes. Keep top-level and factory **side-effect free** (`resolve`, `bots tools ls/show` and `doctor` import metadata; `bots tools run` executes `run`).

```sh
bots skills ls --json
bots skills read code-review references/checklist.md
bots tools ls --all --json
bots tools show list_notes --json
bots tools run list_notes --arg limit=5 --json
bots tools run list_notes --input - --json < input.json
```

`ctx` is `{ home, cwd, bot, team, role, runId, mode, boardUrl, hcTerminalId }`; `--arg key=value` converts by schema and is exclusive with `--input <json|->`. `--json` prints `{ ok: true, tool, mode, data }` or `{ ok: false, tool, error }` (exit 1). `--all` and `bots resolve --json` mark blocked/filtered entries with reasons; outside a session pass `--bot` or `--team --role` with `--cwd`, `--home`/`-g` and optional `--mode`. Launches inject `<available_tools>`; full schemas via `bots tools show`; types at `.herdr-bots/runtime/types/tool.d.ts` (refreshed by `bots setup`).