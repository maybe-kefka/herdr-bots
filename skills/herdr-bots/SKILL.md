---
name: herdr-bots
description: Set up and run teams of AI coding agents with herdr-bots and herdr-core (hc). Use when asked to install the bots CLI, initialize a .herdr-bots workspace, start Console or Coordinator, configure model routing and per-bot skills, delegate tasks across repositories, or manage bot and repository memory.
---

# herdr-bots

`herdr-bots` turns self-contained `.herdr-bots/` directories in any repository into CLI-agnostic bot workspaces managed over `herdr-core` (`hc`), with zero global config. Every launch composes three orthogonal layers:

1. **`cwd`** (target repository — highest source of truth): target repo `AGENTS.md` and `<cwd>/.agents/skills/`.
2. **`bot`** (role bundle): `.herdr-bots/bots/<name>/` (or `bots.local/<name>/`, or a peer repo via `<peer>:<name>` / `<path>:<name>`) providing `bot.jsonc`, `AGENTS.md`, `skills/`, and optional `AGENTS.local.md`.
3. **`repo`** (cross-session target repo memory): `.herdr-bots/repos/<repo-path>/` providing `AGENTS.md` and `skills/`, automatically tracing Git worktrees back to their canonical repository root.

For [project trust](references/install-and-setup.md#project-trust), set `trustedRoots` in the caller workspace. Check `cliCommand.trust` in `bots resolve --json`. Pi applies trust for one launch and preserves tool restrictions.

Use the caller's Git-ignored `.herdr-bots/config.local.jsonc` to select instructions and skills independently. Set `"defaults": { "skills": { "cwd": false } }` to skip target skill injection or use a list of skill directory names. See [scope and bot overrides](references/authoring-bots.md#local-context-and-skill-filters). Run `bots setup` to refresh the included offline JSON schemas.

Run **`bots --skill`** for live syntax. In a project shell, run the complete Skill directly: `node .agents/skills/herdr-bots/scripts/bots.mjs <command>` (from this repository: `node skills/herdr-bots/scripts/bots.mjs <command>`); no project installer, project bin, `npm install -D` or `npx` download is needed, and `bots setup` never writes host manifests, lockfiles, `node_modules`, project bins or global directories. Inside agents launched by `console`, `coord` or `run`, use `bots` directly through the internal runtime shim on `PATH`; they inherit the caller’s CLI and `$HERDR_BOTS_HOME` across repositories, worktrees and `hc run --bg`. On Windows the runtime shim creates `bots` (Git Bash/POSIX), code-page-independent `bots.cmd` (cmd/PowerShell) and the internal ASCII helper `herdr-bots-launcher.ps1`, preserving console state, arguments, cwd and exit codes.

### Entry, Personal Workspace and Project Workspace

- **Project workspace**: `<project>/.herdr-bots/` created with `bots setup` (or `node <skill>/scripts/bots.mjs setup`); no project bin or installer is needed. Ancestor discovery from `cwd` selects it by default. Old `.herdr-bots/bin/bots` entries from earlier versions are preserved for manual migration.
- **Global executable entry**: optional local private npm package for when you want a `bots` command outside a project: `npm install -g --install-links <local Skill directory>` and `npm uninstall -g herdr-bots` (or offline `npm pack` + install the `.tgz`). The Skill ships a minimal `package.json` (`herdr-bots`, `private: true`, `bin.bots: ./scripts/bots.mjs`, no dependencies or install hooks). `--install-links` copies the package so the entry survives moving/deleting the source Skill and uninstalls cleanly; a plain local directory install can symlink the source, break when it moves and leave a dangling bin link on uninstall. Before installing, inspect `npm prefix -g` for existing launchers (Unix `bin/bots*`; Windows `bots`/`bots.cmd`/`bots.ps1` in the prefix root) and package directories (Unix `lib/node_modules/herdr-bots`; Windows `node_modules/herdr-bots`): a fresh npm install reports EEXIST and preserves a hand-written launcher (and a foreign package directory alongside it), while a foreign package directory alone or an edited launcher on update may be replaced/overwritten (verified on npm 11), so back up or move conflicting files first and never use `--force`. npm global scope only provides the command; workspace selection is independent through `--home`, `-g/--global` (`~/.herdr-bots/` personal workspace), `$HERDR_BOTS_HOME` or ancestor discovery. This `-g/--global` CLI flag is separate from npm's `-g` install scope. Use only supported entry points; do not hand-write launchers when a platform has no supported entry.
- **Personal workspace**: `~/.herdr-bots/`, selected explicitly with `-g` / `--global` on `setup`, `ls`, `peers`, `adapters`, `doctor`, `init`, `repo`, `memory`, `doc`, `resolve`, `run`, `console`, `coord` and `team` subcommands. `-g/--global` is mutually exclusive with `--home` and takes precedence over `$HERDR_BOTS_HOME`. `bots run <bot> -g` and `bots resolve <bot> -g` default to the caller’s cwd; `--cwd` overrides it. The personal workspace is not inherited implicitly by ordinary projects under the home directory, and shared-bot writes under `~/.herdr-bots/` require a cwd inside `~/.herdr-bots/`, not anywhere under the home directory.

For multi-bot workflows read [Teams and roles](references/teams.md). `bots team init <team>` binds an existing coordinator. Use `bots team show`, `bots team resolve` and `bots team run` to inspect and launch it. Inside a team use `bots resolve --role <role>` and `bots run --role <role>` for authorized child roles.

## Choose Your Branch

### 1. Install `herdr-bots` or initialize `.herdr-bots/` in a repository
Read [`references/install-and-setup.md`](references/install-and-setup.md) and execute in order:
1. Verify `node >= 20`, `hc` and at least one coding CLI with a built-in or workspace adapter. Keep `scripts/adapters/` and `scripts/assets/` beside the entrypoint.
2. Add the complete Skill (for example `.agents/skills/herdr-bots/`) and run `node .agents/skills/herdr-bots/scripts/bots.mjs` directly from the project cwd (Windows cmd/PowerShell: `node <skill-dir>\scripts\bots.mjs`; this repository: `node skills/herdr-bots/scripts/bots.mjs`). No project install, project bin, `npm install -D` or `npx` step is needed. Only if you want a global `bots` command, install the local Skill directory as a private npm package with `npm install -g --install-links <local Skill directory>` and remove it with `npm uninstall -g herdr-bots` after checking existing launchers/package directories.
3. Inside any repository (or an optional shared workspace like `~/.config/.herdr-bots` when extracting common config), run `node .agents/skills/herdr-bots/scripts/bots.mjs setup --with-console --with-coordinator` (or `bots setup ...` when the command or runtime shim is available) to create both bots. Each flag works independently and preserves existing bots. Plain `setup` initializes the workspace alone. Add `--extends <configPath>` to inherit a configuration, or `--ignore-repos` for public repos. Use `setup -g/--global` to initialize the personal workspace at `~/.herdr-bots/`.
4. Configure `routes`, `defaults` and `bots.<name>.route` in `.herdr-bots/config.local.jsonc`. For a split workspace, check `bots doctor` and use [bots setup --migrate](references/install-and-setup.md#upgrade-an-existing-workspace) to combine settings.
5. [Check optional repository scripts](references/install-and-setup.md#optional-repository-scripts) as part of guided setup. Inspect root `package.json` scripts and the actual package manager without running scripts. Skip when no script mechanism exists. Reuse an equivalent command and give the exact launch syntax (for example `npm run bots -- console`). Otherwise show the target file, proposed script and usage, protect name conflicts and ask for explicit consent before editing. Leave the manifest untouched without approval.
6. **Completion check**: inside that repository, `bots doctor` exits `0` with `[OK]` on `home`, `gitignore`, `hc`, `bots-cli-skill`, `routing`, and configured CLIs.

### 2. Author bot assets or connect peer repositories
Read [`references/authoring-bots.md`](references/authoring-bots.md) for `.herdr-bots/` structure, `bot.jsonc` schema, `peers(.local).jsonc` cross-repo wiring, and Git tracking boundaries:
1. Scaffold a shared project/role bot with `bots init <name>` (or use `bots init console --template console` and `bots init coordinator --template coordinator`), or a private bot with `bots init <name> --local` (stored in `bots.local/`).
2. Keep concrete CLI/provider/model bindings out of `bots/`—declare only `taskType`, `mode`, `spawn`, and `skills` in `bot.jsonc`.
3. To call bots across repositories without global state, register aliases in `.herdr-bots/peers.jsonc` (or `peers.local.jsonc`) or pass `<path>:<bot>` directly.
4. **Completion check**: `bots resolve <bot-ref>` displays the expected `home`, `route`, `prompts`, `skills`, and `command`, and `bots doctor` reports `[OK]`.

### 3. Add or override a coding CLI
Read [How to adapt a new CLI](references/how-to-adapt-new-cli.md) for the adapter interface, a module template and verification steps. Review workspace adapters before use because Node executes them during discovery and dry runs. Run `bots adapters --json` to inspect names, binaries, sources and capabilities.

### 4. Preview and launch Console, Coordinator or a local or peer bot
1. Preview `bots console --resolve` and start `bots console` for ongoing conversation. Console clarifies intent and acceptance criteria, dispatches authorized work directly to an executor, Coordinator or a team and verifies the result. Use `bots coord --resolve` and `bots coord` for one project. Coordinator reads the target rules, selects L0–L3 by risk and executes directly or organizes permitted work. Both default to `--cwd .` and accept `--bot <ref>`. Bare `bots` prints help.
2. Run `bots resolve <bot-ref> [--cwd <target-dir>] [--bg --scope <slug> --brief <file>]` before dispatching new bots, peer calls, worktrees, or fallback routes.
3. Launch interactively in foreground (`bots run <bot-ref> [--cwd <dir>]`) or managed in background via `hc` (`bots run <bot-ref> --bg --cwd <worktree> --scope <slug> --brief <abs-brief-path>`).
4. On systemic provider errors (`401`/`429`/unavailable model), retry with `--fallback` (or `--fallback <index>`).
5. All bots receive the bundled session rules even when optional instructions and skills are disabled. Check the `[session]` entry in `bots resolve`. For delegated tasks use `--bg --async` with `--task` or `--brief` on preview and launch. Record the target and watcher IDs, then yield immediately. Keep follow-ups with the active assignee. Reply by message to the verified direct owner and avoid recursive handoffs. With `delivery=blocked`, resolve the prompt in the original terminal. The watcher resumes automatically until `--blocked-timeout` expires (default 300 seconds). Accept a team leader’s verified result or escalation. Reserve `--watch <file>` for direct handoffs without an active reply channel and [verify delivery and results on notification](references/teams.md#asynchronous-handoff). Plain `--bg` waits for initial task delivery.

### 5. Read or update memories and bot docs (`repo` / `memory` / `doc`)
Run `bots --skill` for exact flags and enforce the ownership boundary:
- **Target repo memory** (`bots repo ls|path|read|write`): allowed from any `cwd`; writes to `.herdr-bots/repos/<repo-path>/` with automatic worktree → canonical root resolution.
- **Bot local memory** (`bots memory path|read|write`): allowed from any `cwd`; writes to `<bot>/AGENTS.local.md` (auto-ignored via `*.local.*`, auto-injected on future runs).
- **Tracked bot definitions** (`bots doc read|write`): writing shared `bots/<name>/` files is permitted only when invoked from inside the repository that owns that bot.
