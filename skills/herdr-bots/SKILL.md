---
name: herdr-bots
description: Set up a .herdr-bots workspace, configure coding agents, launch Console or Coordinator, delegate work with herdr-core (hc), or manage bot and repository memory. Use for local bots, cross-repository calls and teams.
---

# herdr-bots

**Already in a team?** Stay in the current run. [Check your role and preview a child assignment](references/choosing-a-team.md#first-assignment). For an existing workspace, [choose a command](#choose-a-command).

## Set up a project

Use Node.js 20+, `hc` and an authenticated coding CLI. The defaults use Pi's configured model; built-in adapters are Pi, AGY and Codex. Copy the whole Skill to `.agents/skills/herdr-bots/`. From the project root run the following commands. Review any existing `.herdr-bots/adapters/` first. Node executes adapter code during diagnostics and previews.

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-console --with-coordinator
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve console --home . --cwd . --json
```

Check that `doctor` exits 0 and the preview shows the intended `home`, `cwd`, `launch`, `mode` and `cliCommand.trust`. To start Console, use `node .agents/skills/herdr-bots/scripts/bots.mjs run console --home . --cwd .`, or replace `coordinator` for `console` to work on one project. For another CLI, [set the default launch](references/install-and-setup.md#4-configure-configlocaljsonc) before running diagnostics.

`setup` writes only inside `.herdr-bots/` and preserves existing bots and settings. During guided setup, [inspect optional repository scripts](references/install-and-setup.md#optional-repository-scripts) without running them. Reuse an equivalent command such as `npm run bots -- run console --cwd .`. If a project supports scripts and needs a new entry, show the exact `package.json` change and get explicit consent before editing.

## Choose a command

In a project shell, replace `bots` with `node .agents/skills/herdr-bots/scripts/bots.mjs`. In this development checkout use `node skills/herdr-bots/scripts/bots.mjs`. Launched agents inherit `bots` on `PATH`. Run `bots --skill` for the manual and `bots <command> --help` for flags.

| Task | Preview or inspect | Next step |
| --- | --- | --- |
| Keep a conversation open across tasks | `bots resolve console --cwd . --json` | `bots run console --cwd .` |
| Deliver one project | `bots resolve coordinator --cwd . --json` | `bots run coordinator --cwd .` |
| [Create a bot or call a peer](references/authoring-bots.md) | `bots resolve reviewer --cwd . --json` | `bots run reviewer --cwd .`. A peer reference looks like `tools:reviewer`; shared aliases live in `.herdr-bots/peers.jsonc` and local top-level `peers` in `config.local.jsonc` override them. |
| [Choose a workflow](references/choosing-a-team.md) | `bots team resolve delivery --all --cwd . --json` | [Preview and start the leader](references/teams.md#create-and-inspect). |
| [Configure a launch](references/install-and-setup.md#4-configure-configlocaljsonc) | `bots config reviewer --json` or `bots config --role delivery/auditor` | Use `bots config --edit` to create, edit or select `launches.<name>`. Previews and runs accept `--launch <name>` to select one complete named launch ahead of role, bot and default bindings; it is exclusive with `--cli` and combines with `--fallback`, `--provider`, `--model` and `--thinking`. Fallbacks accept names and inline launches. The caller supplies `command`, `env` and `args`. |
| [Select instructions and skills](references/authoring-bots.md#local-context-and-skill-filters) | Inspect `config.sources` and `cliCommand.context` | Adjust the caller's `config.local.jsonc`, then preview again. |
| [Save durable knowledge](references/authoring-bots.md#save-memory) | `bots repo path --repo .` or `bots memory path reviewer` | Use `repo` for the target project and `memory` for one bot. Shared `doc` writes require the owning repository. |
| [Ask the user on the board](references/board.md) | `bots board status --json` or `bots resolve <bot> --json` | Top-level runs auto-mount the unique `bots-board` when `hc` is available (`--no-board` disables); use `bots ask` and share the direct URL; `bots inbox` is the CLI fallback. |
| [Add a CLI](references/how-to-adapt-new-cli.md) | Review the module, then run `bots adapters --json` | Check the binary with `bots doctor` and inspect a read-only preview. |
| Continue a native CLI session | `bots resolve console --cwd . -- --continue` | `bots run console --cwd . -- --continue` (or `-- -c`, `-- --resume <id>`, Codex `-- resume --last`/`fork`) |

For ordinary bot calls, set `--cwd` explicitly. It defaults to the bot directory. The target repository supplies project rules. The bot supplies its own instructions and skills. Saved repository memory follows Git worktrees to the main checkout.

## Ask the user on the board

Use `bots ask` for parallel decisions, approvals and structured forms so questions do not scroll away in terminal output. `--field` accepts `name:type:label[:opt1,opt2][:required][:default=value]`; `text`/`textarea`/`boolean` may omit options and order `required`/`default=` freely (`confirm_clean:boolean:已确认:required:default=true`). Send the returned direct URL to the user and wait for the `[BOARD_REPLY]` reply. `bots board [start]` / `--bg`, `status` and `stop` manage the single-instance board; `bots inbox` is the no-browser CLI fallback. Top-level `run` / `team run` auto-mount the unique `bots-board` when `hc` is available and pass `BOTS_BOARD_URL`; the single board server always starts detached with `--no-parent --outlive-parent --no-notify --rm`. In a `herdr-app` Tab (caller terminal has non-empty `labels["herdr.tab"]`) the bot runs directly in the current Tab and spawns a lightweight `kind=board-link` child terminal (`--parent <callerTabId> --no-notify --rm`, name `bots-board-<callerTabId>` with collision suffix) that holds the sole lease and prints the board status/open URL; explicit `--bg` keeps `--parent <callerTabId>` and its own agent lease. Child-agent derivations keep their original parent, and plain-terminal foreground TTY launches auto `hc run --bg` + `hc attach --history 200`. Foreground `bots board` reports its labeled `hcTerminal` and handles `SIGHUP` with graceful cleanup. Workspace `config.local.jsonc` top-level `board` (`host` with `iface:<name>`, `port`, `publicUrl`) and `BOTS_BOARD_HOST`/`BOTS_BOARD_PORT`/`BOTS_BOARD_PUBLIC_URL` layer under `bots board` CLI flags (`--host`/`--port`/`--public-url`) across `board`, `run`, `resolve`, `team run`, `team resolve`, `ask` and `inbox`; `bots board status --json` reports `autoShutdown` and `activeSessions`. Auto-started boards (`--internal-auto`) track session leases for herdr Tab `board-link` terminals, foreground wrapper PIDs and `hc run --bg` agent terminals, shutting down gracefully after the idle grace (`BOTS_BOARD_IDLE_GRACE_MS`, default 30 seconds), while explicit `bots board` stays persistent and promotes a reused auto-managed instance. `/api/health`, `/api/items` and SSE `ready`/`lifecycle` expose `{ activeSessions, autoShutdown, idleGraceMs, shutdownAt }`; the top-left `.c-side-brand` badge updates live via SSE. Use `--no-board` or config `board: false` to opt out; `resolve` stays strictly read-only and reports `mount`, `parent`, `attach`, `boardParent` and planned `link` metadata. See [the board guide](references/board.md).

Pass one-off native CLI arguments after `--` on `run`, `resolve`, `team run` and `team resolve`, for example `bots run console --cwd . -- --continue` or through `npm run bots -- run console --cwd . -- --continue`. Pi/AGY accept `--continue`/`-c`, `--resume`/`-r`, `--session`/`--session-id`/`--fork` (AGY also `--conversation`); Codex accepts `resume --last`, `resume <id>` and `fork`. Runtime passthrough rejects managed trust, permission, sandbox, tool, model, context and session-isolation flags (`-c` is `--continue` on Pi/AGY and `--config` on Codex), NUL bytes, and `--ephemeral` combined with session continuation; static `launch.args` keeps its strict validation.

## Delegate and verify

1. Confirm authority, one owner per task and one writer per worktree. Preview the exact target, role, scope and flags. Check `terminalName` for the generated hc name or pass a valid `--name` (up to 32 characters). For delegated work use `--bg --async --json` with `--task` or `--brief` on both preview and launch.
2. Record the launch receipt's `target`, `watcher`, `owner`, `scope` and team `runId`. Yield when only waiting remains. For `delivery=blocked`, handle the prompt in the original terminal and let the watcher resume.
3. [Verify delivery and the result](references/teams.md#asynchronous-handoff). Check the version, artifacts and exit codes. Return gaps to the same assignee. Send replies to the verified direct owner.

## Select a workspace

Choose `--home <dir>` or `-g/--global` (mutually exclusive; `-g/--global` selects the personal workspace `~/.herdr-bots/`). Otherwise, existing workspace lookup uses `$HERDR_BOTS_HOME` then the nearest project ancestor. Ordinary projects skip the personal workspace. Shared writes there require a cwd inside `~/.herdr-bots/`.

The runtime shim includes `bots` and, on Windows, code-page-independent `bots.cmd` backed by `herdr-bots-launcher.ps1`; linked-worktree invocations against another checkout use an isolated `runtime/bin-alt/<hash>/` directory. For an optional system command, [check npm conflicts first](references/install-and-setup.md#optional-global-command). Use `npm install -g --install-links <local Skill directory>` to copy it and `npm uninstall -g herdr-bots` to remove it. npm's install scope leaves workspace selection unchanged.
