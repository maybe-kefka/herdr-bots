---
name: herdr-bots
description: Install, initialize, author, and run the `herdr-bots` (`bots`) system—install the CLI, set up self-contained `.herdr-bots/` workspaces in any repository (`bots setup`, zero global state), configure or `extends`-inherit machine-local `config.local.jsonc`, author `.herdr-bots/bots/<name>/` assets, invoke local or cross-repo peer bots (`<peer>:<bot>`) over `herdr-core` (`hc`) with 3-layer context composition (`cwd + bot + repo`), or manage repo/bot memories.
---

# herdr-bots

`herdr-bots` turns self-contained `.herdr-bots/` directories in any repository into CLI-agnostic bot workspaces managed over `herdr-core` (`hc`), with zero global config. Every launch composes three orthogonal layers:

1. **`cwd`** (target repository — highest source of truth): target repo `AGENTS.md` and `<cwd>/.agents/skills/`.
2. **`bot`** (role bundle): `.herdr-bots/bots/<name>/` (or `bots.local/<name>/`, or a peer repo via `<peer>:<name>` / `<path>:<name>`) providing `bot.jsonc`, `AGENTS.md`, `skills/`, and optional `AGENTS.local.md`.
3. **`repo`** (cross-session target repo memory): `.herdr-bots/repos/<repo-path>/` providing `AGENTS.md` and `skills/`, automatically tracing Git worktrees back to their canonical repository root.

Use the caller's Git-ignored `.herdr-bots/config.local.jsonc` to select instructions and skills independently. Set `"defaults": { "skills": { "cwd": false } }` to skip target skill injection or use a list of skill directory names. See [scope and bot overrides](references/authoring-bots.md#local-context-and-skill-filters). Run `bots setup` to refresh the included offline JSON schemas.

Run **`bots --skill`** for live syntax. In a project shell, substitute `./.herdr-bots/bin/bots` for `bots` below. Inside agents launched by `coord` or `run`, use `bots` directly. They inherit the caller’s CLI on `PATH` and `$HERDR_BOTS_HOME` across repositories, worktrees and `hc run --bg`.

For multi-bot workflows read [Teams and roles](references/teams.md). `bots team init <team>` binds an existing coordinator. Use `bots team show`, `bots team resolve` and `bots team run` to inspect and launch it. Inside a team use `bots resolve --role <role>` and `bots run --role <role>` for authorized child roles.

## Choose Your Branch

### 1. Install `herdr-bots` or initialize `.herdr-bots/` in a repository
Read [`references/install-and-setup.md`](references/install-and-setup.md) and execute in order:
1. Verify `node >= 20`, `hc` and at least one coding CLI with a built-in or workspace adapter. Keep `scripts/adapters/` and `scripts/assets/` beside the entrypoint.
2. Run `bash .agents/skills/herdr-bots/scripts/install.sh` for an offline project link at `.herdr-bots/bin/bots`, or skip installation with `node <skill-dir>/scripts/bots.mjs`. User-level skills and explicit `--global` installs link to `~/.local/bin/bots` by default.
3. Inside any repository (or an optional shared workspace like `~/.config/.herdr-bots` when extracting common config), run `bots setup --with-coordinator` to initialize `.herdr-bots/` and scaffold the built-in root `coordinator` bot (`mode=rw`, `spawn=allowed`, holding the task-to-bot router). Add `--extends <configPath>` to inherit a configuration, or `--ignore-repos` for public repos.
4. Configure `routes`, `defaults` and `bots.<name>.route` in `.herdr-bots/config.local.jsonc`. For a split workspace, check `bots doctor` and use [bots setup --migrate](references/install-and-setup.md#upgrade-an-existing-workspace) to combine settings.
5. **Completion check**: inside that repository, `bots doctor` exits `0` with `[OK]` on `home`, `gitignore`, `hc`, `bots-cli-skill`, `routing`, and configured CLIs.

### 2. Author bot assets or connect peer repositories
Read [`references/authoring-bots.md`](references/authoring-bots.md) for `.herdr-bots/` structure, `bot.jsonc` schema, `peers(.local).jsonc` cross-repo wiring, and Git tracking boundaries:
1. Scaffold a shared project/role bot with `bots init <name>` (or `bots init coordinator --template coordinator` for the built-in root coordinator with a task-to-bot router), or a private bot with `bots init <name> --local` (stored in `bots.local/`).
2. Keep concrete CLI/provider/model bindings out of `bots/`—declare only `taskType`, `mode`, `spawn`, and `skills` in `bot.jsonc`.
3. To call bots across repositories without global state, register aliases in `.herdr-bots/peers.jsonc` (or `peers.local.jsonc`) or pass `<path>:<bot>` directly.
4. **Completion check**: `bots resolve <bot-ref>` displays the expected `home`, `route`, `prompts`, `skills`, and `command`, and `bots doctor` reports `[OK]`.

### 3. Add or override a coding CLI
Read [How to adapt a new CLI](references/how-to-adapt-new-cli.md) for the adapter interface, a module template and verification steps. Review workspace adapters before use because Node executes them during discovery and dry runs. Run `bots adapters --json` to inspect names, binaries, sources and capabilities.

### 4. Preview and launch local, coordinator, or peer bots (`coord` / `resolve` / `run`)
1. Quick-launch the root coordinator in the current repository with `bots coord` (defaults to `--cwd .`; preview with `bots coord --resolve`, or target a peer coordinator with `bots coord --bot <peer>:coordinator`).
2. Run `bots resolve <bot-ref> [--cwd <target-dir>] [--bg --scope <slug> --brief <file>]` before dispatching new bots, peer calls, worktrees, or fallback routes.
3. Launch interactively in foreground (`bots run <bot-ref> [--cwd <dir>]`) or managed in background via `hc` (`bots run <bot-ref> --bg --cwd <worktree> --scope <slug> --brief <abs-brief-path>`).
4. On systemic provider errors (`401`/`429`/unavailable model), retry with `--fallback` (or `--fallback <index>`).
5. For a user-facing coordinator use `--bg --async` with `--task` or `--brief` on preview and launch. Record the target and watcher IDs, then yield. Accept a team leader’s verified result or escalation. Reserve `--watch <file>` for direct handoffs without an active reply channel and [verify delivery and results on notification](references/teams.md#asynchronous-handoff). Plain `--bg` waits for initial task delivery.

### 5. Read or update memories and bot docs (`repo` / `memory` / `doc`)
Run `bots --skill` for exact flags and enforce the ownership boundary:
- **Target repo memory** (`bots repo ls|path|read|write`): allowed from any `cwd`; writes to `.herdr-bots/repos/<repo-path>/` with automatic worktree → canonical root resolution.
- **Bot local memory** (`bots memory path|read|write`): allowed from any `cwd`; writes to `<bot>/AGENTS.local.md` (auto-ignored via `*.local.*`, auto-injected on future runs).
- **Tracked bot definitions** (`bots doc read|write`): writing shared `bots/<name>/` files is permitted only when invoked from inside the repository that owns that bot.
