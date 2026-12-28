---
name: herdr-bots
description: Set up a .herdr-bots workspace, configure coding agents, inspect visible skills and tools (bots skills / bots tools), run managed background commands (bots exec), launch Console, Coordinator, supervisor or router, manage tasks and handoff (bots task), delegate and coordinate work (bots reply / bots send / bots close), ask the user for decisions, approvals or forms on the board (bots ask / bots board / bots inbox), register artifacts (bots artifact), or manage bot and repository memory. Use for local bots, cross-repository calls and teams.
---

# herdr-bots

**Already in a team?** Preview a child assignment in [Choosing a team](references/choosing-a-team.md#first-assignment). Existing workspaces start at [setup](references/install-and-setup.md).

## Set up

Need Node.js 22.19+, `hc` and an authenticated coding CLI (Pi default; adapters Pi, AGY, Codex). Copy the complete Skill to `.agents/skills/herdr-bots/` (zero project install, no project bin). From the project root, with **explicit consent** for any host edit:

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-console --with-coordinator
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-supervisor --with-router
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs run console --home . --cwd .
```

`--with-supervisor` adds the resident project Handler (`software-dev`, `code-review`, `release`); `--with-router` adds the read-only per-task routing Handler; `--with-console` stays compatible and new projects prefer `supervisor`. `doctor` exits 0; previews show `home`, `cwd`, `launch`, `mode`, `cliCommand.trust`. `setup` preserves bots/settings/host files and refreshes schemas plus `runtime/types/tool.d.ts`. Guided setup reads `package.json` scripts/hooks as text without editing host files: reuse `npm run bots -- run console --cwd .` or propose edits with consent. Review `.herdr-bots/adapters/` before diagnostics: Node executes adapter code.

Optional global command: private zero-dependency npm package; never `--force`, install `npm install -g --install-links <Skill dir>`, remove `npm uninstall -g herdr-bots`. Workspaces resolve `--home` or `-g/--global` (personal `~/.herdr-bots/`), else `$HERDR_BOTS_HOME`, else ancestor `.herdr-bots/` (ordinary projects skip personal). Launches prepend `.herdr-bots/runtime/bin/bots` (linked worktrees: `runtime/bin-alt/<hash>/`); Windows provides `bots`, code-page-independent `bots.cmd` and internal `herdr-bots-launcher.ps1`.

## Commands

In a project shell `bots` means `node .agents/skills/herdr-bots/scripts/bots.mjs`; launched agents inherit `bots` on `PATH`. Use `bots --skill` for the manual and `bots <command> --help` for flags. Single-bot `run`/`resolve`, non-session `skills`/`tools` and teams default to the caller directory; override with `--cwd <dir>`.

| Task | Preview | Act |
| --- | --- | --- |
| [Bot or peer](references/authoring-bots.md) | `bots resolve <bot-ref> --cwd . --json` | `bots run <bot-ref> --cwd .` |
| [Team](references/choosing-a-team.md) | `bots team resolve <team> --all --cwd . --json` | [Start leader](references/teams.md#create-and-inspect) |
| Tasks and Handlers | `bots task handlers --json` / `bots task ls --json` | `bots task create --title "..." [--handler <name>]` |
| Reply / route / close | `bots reply\|send\|close --help` | `bots reply --result "..."`, `bots send <target>`, `bots close <target> --tree` |
| [Configure launch](references/install-and-setup.md#configure-configlocaljsonc) | `bots config <bot> --json` | `bots config --edit`; `launches.<name>`, `fallback` |
| Skills and tools | `bots skills ls --json`, `bots tools ls --all --json` | `bots skills read <name>`, `bots tools run <name> --input <json>` |
| Managed commands | `bots exec ls --json` / `bots exec log <job-id>` | `bots exec [--wait] -- <cmd...>`, `bots exec stop <job-id>` |
| [Board](references/board.md) | `bots board status --json` | `bots board web` / `bots board tui`, `bots ask`, `bots inbox`, `bots artifact` |
| [Add CLI](references/how-to-adapt-new-cli.md) | `bots adapters --json` | `bots doctor` and read-only preview |
| Continue session | `bots resolve console --cwd . -- --continue` | `bots run console --cwd . -- --continue` (also `-c`, `--resume`, Codex `resume --last`) |

`bots exec [--name <name>] [--cwd <dir>] [--scope <scope>] [--wait] [--timeout <sec>] [--home <dir>|-g] [--json] -- <cmd...>` runs slow builds/tests/servers in the background with logs under `runtime/jobs/`; with `hc` it is a `kind=job` child (`--rm`) that sends one `[JOB]` line to a live local owner on exit, `--wait` relays exit code (timeout `124`), and `bots exec ls`, `bots exec log <job-id>`, owner-checked `bots exec stop <job-id>` manage jobs. Runtime passthrough after `--` allows continuation and ordinary args while blocking managed trust/permission/sandbox/tool/model/context/isolation flags and `--ephemeral` conflicts.

## Skills and tools

Context subjects (`repo`, `bot`, `team`, `role`) share `AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/` (Bot keeps `memory.local.md`); `cwd` keeps only native rules plus `.agents/skills/` (never `cwd/tools`). Prompts inject `session → bot → repo → team → role`, shared before local. Skills resolve as `cwd < repo < bot < team < role` (`bots-cli` first), with role-private `roles/<role>/skills/` auto-discovered. `bots skills ls [--json]` / `bots tools ls [--json]` match `bots resolve` (in-session via `HERDR_BOTS_HOME`/`BOTS_CURRENT_MODE`/`BOTS_CURRENT_*`; outside via `--bot` or `--team`/`--role`); `bots tools show <name>` prints schema and `bots tools run <name>` runs side-effect-free tools from `repo < bot < team < role` layers (role auto-discovery, selected team entries, `*.local.*` override, final `ro` hides/blocks `rw`). Offline types live at `.herdr-bots/runtime/types/tool.d.ts`; `bots resolve --json` reports `missingToolPaths` and launches inject `<available_tools>`. See [authoring](references/authoring-bots.md#skills-and-tools).

## Tasks, board and delegation

Optional `bot.jsonc` `taskHandler: { session: "resident"|"per-task", capabilities: [...] }` feeds the catalog shared by the Board, router and `bots task handlers --json` (default workspace first). `bots task create/ls/show/handlers/handoff/reply/done/followup [--json]` persists tasks under `runtime/board/tasks/<id>/`; at most one current Owner plus bound Workers, `ownerEpoch` advances on `handoff`, launches pass `BOTS_TASK_ID`/`BOTS_TASK_DIR`. Without `--handler`, the default workspace `router` takes the task; an explicit Handler launches directly. Only the current Owner (`HC_TERMINAL_ID`), Board UI or human CLI may hand off or close; a running Worker blocks handoff unless `--force` confirms, old Workers keep reporting to their starter, and Workers/stale epochs are rejected. `bots run <bot> --task-id <id>` / `bots team run <team> --task-id <id>` bind Workers; `bots ask --task-id <id>` shares one Ask between Timeline and inbox. Board `defaultWorkspace` groups Handlers first, is configurable via `board.defaultWorkspace`, API and sidebar, and manages registered workspaces without touching user files.

Direct user-facing sessions use `bots ask` (`--title`, `--summary`, `--scope`, `--field`, `--file`, `--artifact`, `--spec`); share `url` and wait for `[BOARD_REPLY]`; delegated children escalate `[BLOCKED]` to `owner`. `bots inbox` opens the lightweight TUI (status bar, OSC links, draft protection, retry); non-TTY uses `bots inbox ls/show/reply`. Top-level runs auto-enable single-instance `bots-board` when `hc` exists (`--no-board` or `board: false` disables; top-level `board: { host, port, publicUrl, defaultWorkspace }`). `bots board web` ensures/reuses the board and prints the Web link; `bots board tui` attaches the TUI; explicit `start`/`--bg` persists while auto boards stay alive for delivering Asks and `routing`/`working` Tasks. Delivering cards show `看板离线 · 重连中` while SSE drops; foreground `board start` keeps the host's non-board `kind` and restores labels on exit/SIGINT/SIGTERM. Liveness reuses `bots.inbox_seq`, `bots.progress_seq`, `bots.nudged_seq`, `bots.stalled_seq`, `bots.state`, `bots.run_stalled_sig`: an idle unresolved delegate with an empty waiting set (no children/`kind=job`/ask/`reply_to` pipeline) gets `[HARNESS_NUDGE]`, then its owner gets `[STALLED]`; error exits send `[CRASHED]` and an idle run sends `[RUN_STALLED]` (`livenessEnabled`, `livenessIdleDebounceMs`, `livenessCheckIntervalMs`). The Web UI adds sidebar `任务` (Task Feed masonry, status tabs, publish modal with router/handlers and uploads), workspace pages (`Bots & Teams`, `文件`, `Teams / Run`, 1240px), `文件` lazy tree/preview with `ETag`/304 cache and SSE watch/`overflow` states, context menus, `快捷启动` with live resolve preflight, and one `preview modal` opening an interactive `TerminalDrawer`; Timeline isolates resident Owners and streams per-task Owners/bound Workers. See [board](references/board.md).

Native coding-CLI tools stay inside `bots`: Codex gets `--disable multi_agent`; Pi excludes native subagent tools; AGY's `PreToolUse` hook blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true`, and writes carrying `ArtifactMetadata`, pointing to `bots ask`/`bots exec`/`bots artifact`. Session rules forbid native subagents/swarms/workflows, daemons, native artifact writers and ask popups.

Delegated work uses `--bg --async --json` with `--task`/`--brief`; record `target`, `watcher`, `owner`, `scope`, `runId` and yield. Pure-delivery watchers auto-remove (`--rm`); explicit `--watch <new-file>` retains the watcher for `hc read`; `--reply-to <target>` with `--bg` records a pipeline/fan-out aggregation target in `labels.reply_to` while keeping `owner`. `bots reply --result "<text>"` / `--blocked "<text>"` (`--file`, `--stdin`, `--scope`, `--to`, `--json`) reports to `--to` > `labels.reply_to` > `labels.owner`, rejects self/remote/board/non-live targets, wraps `[RESULT]`/`[BLOCKED]` with scope and advances `bots.inbox_seq`, `bots.progress_seq`, `bots.state`. `bots send <target> [message] [--handoff]` routes same-run peers, parent rework or children; `bots close <target...> [--tree]` closes owned local terminals bottom-up behind guards. See [teams](references/teams.md) and [CLI adaptation](references/how-to-adapt-new-cli.md).