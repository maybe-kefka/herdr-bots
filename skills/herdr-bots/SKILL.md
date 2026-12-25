---
name: herdr-bots
description: Set up a .herdr-bots workspace, configure coding agents, launch Console or Coordinator, delegate work with herdr-core (hc), ask the user for decisions, approvals or forms on the Kanban board (bots ask / bots board / bots inbox), or manage bot and repository memory. Use for local bots, cross-repository calls and teams.
---

# herdr-bots

**Already in a team?** Stay in the current run. [Check your role and preview a child assignment](references/choosing-a-team.md#first-assignment). For an existing workspace, [choose a command](#choose-a-command).

## Set up a project

Use Node.js 22.19+, `hc` and an authenticated coding CLI. The defaults use Pi's configured model; built-in adapters are Pi, AGY and Codex. Copy the whole Skill to `.agents/skills/herdr-bots/`. From the project root run the following commands. Review any existing `.herdr-bots/adapters/` first. Node executes adapter code during diagnostics and previews.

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
| [Configure a launch](references/install-and-setup.md#4-configure-configlocaljsonc) | `bots config reviewer --json` or `bots config --role delivery/auditor` | Use `bots config --edit` to create, edit or select `launches.<name>`. Previews and runs accept `--launch <name>` ahead of role, bot and default bindings; it is exclusive with `--cli` and combines with `--fallback`, `--provider`, `--model` and `--thinking`. |
| [Select instructions and skills](references/authoring-bots.md#local-context-and-skill-filters) | Inspect `config.sources` and `cliCommand.context` | Adjust the caller's `config.local.jsonc`, then preview again. |
| [Save durable knowledge](references/authoring-bots.md#save-memory) | `bots repo path --repo .` or `bots memory path reviewer` | Use `repo` for the target project and `memory` for one bot. Shared `doc` writes require the owning repository. |
| [Ask the user on the board](references/board.md) | `bots board status --json` or `bots resolve <bot> --json` | Top-level runs auto-enable the single-instance `bots-board` when `hc` is available (`--no-board` disables); use `bots ask` and share the direct URL; `bots inbox` opens the interactive TUI in a terminal; `bots inbox ls/show/reply` is the scriptable CLI fallback. |
| [Add a CLI](references/how-to-adapt-new-cli.md) | Review the module, then run `bots adapters --json` | Check the binary with `bots doctor` and inspect a read-only preview. |
| Continue a native CLI session | `bots resolve console --cwd . -- --continue` | `bots run console --cwd . -- --continue` (or `-- -c`, `-- --resume <id>`, Codex `-- resume --last`/`fork`) |

For ordinary bot calls, set `--cwd` explicitly. It defaults to the bot directory. The target repository supplies project rules. The bot supplies its own instructions and skills. Saved repository memory follows Git worktrees to the main checkout.

## Ask the user on the board

- **Structured questions and approvals:** In direct user-facing sessions, use `bots ask` when parallel tasks wait on decisions or require a form (`--field name:type:label[:opt1,opt2][:required][:default=value]`, `--file <path>`, `--spec <json>`). Send the returned direct URL to the user and wait for `[BOARD_REPLY]`; delegated child sessions escalate `[BLOCKED]` to `owner` instead. Bare `bots inbox` opens the interactive TUI in a terminal (connecting to the running board or reading/writing workspace items offline); use `bots inbox ls/show/reply` when no TTY or browser is available.
- **Single-instance board and lifecycle:** Top-level `bots run` / `bots team run` auto-start or reuse the unique `bots-board` when `hc` is available and expose `BOTS_BOARD_URL` (`--no-board` or `board: false` disables; child derivations keep their original parent). In a `herdr-app` Tab, the lightweight `kind=board-link` terminal opens the packaged Bot tree TUI (inbox, subtree console, activity feed, OSC title alerts, `o` link copy) over the board HTTP + SSE service; non-TTY, `BOTS_BOARD_LINK_PLAIN=1` or terminals below 40×10 print the concise status block instead. Auto-started boards track active session leases and shut down after an idle grace (`BOTS_BOARD_IDLE_GRACE_MS`, default 30s); explicit `bots board` / `bots board --bg` stays persistent (`bots board status --json`, `bots board stop --json`).
- **Address and network config:** Configure top-level `board: { host, port, publicUrl }` in `.herdr-bots/config.local.jsonc` (`host` supports `iface:<name>` such as `iface:tailscale0`), overridden by `BOTS_BOARD_HOST`/`PORT`/`PUBLIC_URL` and `bots board` CLI flags. See [the board guide](references/board.md).

Pass one-off native CLI arguments after `--` on `run`, `resolve`, `team run` and `team resolve` (for example `bots run console --cwd . -- --continue` or `npm run bots -- run console --cwd . -- --continue`). Runtime passthrough allows session continuation and ordinary arguments while rejecting managed trust, permission, sandbox, tool, model, context and session-isolation flags (`-c` is `--continue` on Pi/AGY and `--config` on Codex), NUL bytes and `--ephemeral` combined with continuation; static `launch.args` keeps its strict validation.

## Delegate and verify

1. Confirm authority, one owner per task and one writer per worktree. Preview the exact target, role, scope and flags. Check `terminalName` for the generated hc name or pass a valid `--name` (up to 32 characters). For delegated work use `--bg --async --json` with `--task` or `--brief` on both preview and launch.
2. Record the launch receipt's `target`, `watcher`, `owner`, `scope` and team `runId`. Yield when only waiting remains. For `delivery=blocked`, handle the prompt in the original terminal and let the watcher resume.
3. [Verify delivery and the result](references/teams.md#asynchronous-handoff). Check the version, artifacts and exit codes. Return gaps to the same assignee. Send replies to the verified direct owner.

## Select a workspace

Choose `--home <dir>` or `-g/--global` (mutually exclusive; `-g/--global` selects the personal workspace `~/.herdr-bots/`). Otherwise, existing workspace lookup uses `$HERDR_BOTS_HOME` then the nearest project ancestor. Ordinary projects skip the personal workspace. Shared writes there require a cwd inside `~/.herdr-bots/`.

The runtime shim includes `bots` and, on Windows, code-page-independent `bots.cmd` backed by `herdr-bots-launcher.ps1`; linked-worktree invocations against another checkout use an isolated `runtime/bin-alt/<hash>/` directory. For an optional system command, [check npm conflicts first](references/install-and-setup.md#optional-global-command). Use `npm install -g --install-links <local Skill directory>` to copy it and `npm uninstall -g herdr-bots` to remove it. npm's install scope leaves workspace selection unchanged.
