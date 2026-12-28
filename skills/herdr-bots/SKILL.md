---
name: herdr-bots
description: Set up a .herdr-bots workspace, configure coding agents, inspect visible skills and tools (bots skills / bots tools), launch Console or Coordinator, delegate and coordinate work (bots reply / bots send / bots close), ask the user for decisions, approvals or forms on the Kanban board (bots ask / bots board / bots inbox), register local previews and artifacts (bots artifact), or manage bot and repository memory. Use for local bots, cross-repository calls and teams.
---

# herdr-bots

**Already in a team?** Check your role and preview a child assignment in [Choosing a team](references/choosing-a-team.md#first-assignment). Existing workspaces start at [setup](references/install-and-setup.md).

## Set up

Need Node.js 22.19+, `hc` and an authenticated coding CLI. Pi is the default; built-in adapters are Pi, AGY and Codex. Copy the complete Skill to `.agents/skills/herdr-bots/` (zero project install, no project bin). From the project root, with **explicit consent** for any host edit:

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-console --with-coordinator
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve console --home . --cwd . --json
```

Check `doctor` exits 0 and preview shows `home`, `cwd`, `launch`, `mode`, `cliCommand.trust`. Start with `node .agents/skills/herdr-bots/scripts/bots.mjs run console --home . --cwd .`. Guided setup reads `package.json` scripts/hooks/lockfiles as text; reuse `npm run bots -- run console --cwd .` or propose the edit with consent first. `setup` preserves bots/settings/host files and refreshes schemas plus `runtime/types/tool.d.ts`. Review `.herdr-bots/adapters/` before diagnostics: Node executes adapter code.

Optional global command: private local npm package. Check `npm prefix -g` and conflicts, never use `--force`; install `npm install -g --install-links <Skill dir>`, remove `npm uninstall -g herdr-bots`. Workspace selection: `--home <dir>` or `-g/--global` (personal `~/.herdr-bots/`), then `$HERDR_BOTS_HOME`, then nearest ancestor `.herdr-bots/` (ordinary projects skip personal). Launches prepend `.herdr-bots/runtime/bin/bots`; linked worktrees use `runtime/bin-alt/<hash>/`. Windows provides `bots`, code-page-independent `bots.cmd` and internal ASCII helper `herdr-bots-launcher.ps1`. See [setup](references/install-and-setup.md).

## Commands

In a project shell `bots` means `node .agents/skills/herdr-bots/scripts/bots.mjs`; launched agents inherit `bots` on `PATH`. Use `bots --skill` for the manual and `bots <command> --help` for flags.

| Task | Preview | Act |
| --- | --- | --- |
| Keep a conversation open | `bots resolve console --cwd . --json` | `bots run console --cwd .` |
| Deliver one project | `bots resolve coordinator --cwd . --json` | `bots run coordinator --cwd .` |
| [Bot or peer](references/authoring-bots.md) | `bots resolve <bot-ref> --cwd . --json` | `bots run <bot-ref> --cwd .` |
| [Team](references/choosing-a-team.md) | `bots team resolve <team> --all --cwd . --json` | [Start leader](references/teams.md#create-and-inspect) |
| Reply / route / close | `bots reply --help` / `bots send --help` / `bots close --help` | `bots reply --result "..."`, `bots send <target>`, `bots close <target> --tree` |
| [Configure launch](references/install-and-setup.md#configure-configlocaljsonc) | `bots config <bot> --json` / `--role <team/role>` | `bots config --edit`; `launches.<name>`, `fallback` |
| Skills and tools | `bots skills ls --json`, `bots tools ls --all --json` | `bots skills read <name> [subpath]`, `bots tools show <name>`, `bots tools run <name> --input <json>` |
| Managed commands | `bots exec ls --json` / `bots exec log <job-id> --tail 20` | `bots exec [--name <name>] [--wait] -- <cmd...>`, `bots exec stop <job-id>` |
| [Board](references/board.md) | `bots board status --json` | `bots ask`, `bots inbox`, `bots artifact` |
| [Add CLI](references/how-to-adapt-new-cli.md) | `bots adapters --json` | Verify `bots doctor` and read-only preview |
| Continue native session | `bots resolve console --cwd . -- --continue` | `bots run console --cwd . -- --continue` (also `-c`, `--resume`, Codex `resume --last`/`fork`) |

Single-bot `run`/`resolve`, non-session `skills`/`tools` and team calls default to the caller directory; pass `--cwd <dir>` (including a bot directory) to override.

`bots exec [--name <name>] [--cwd <dir>] [--scope <scope>] [--wait] [--timeout <sec>] [--home <dir>|-g] [--json] -- <cmd...>` runs slow builds/tests/servers in the background by default, saving logs and atomic metadata under `<home>/.herdr-bots/runtime/jobs/`. With `hc` it is a `kind=job` child auto-removed by `--rm` and sends one `[JOB] id=<jobId> name=<name> exit=<code|signal> log=<logPath>` line to a live local owner on exit. `--wait` relays exit code and a log summary (timeout `124`); `bots exec ls [--all]`, `bots exec log <job-id> [--tail <n>]` and owner-checked `bots exec stop <job-id>` manage jobs. AGY loads `AGENTS.md` from `cwd` up to the repository root. Check `cliCommand.composedPrompt.sources` for the remaining instructions. Runtime passthrough after `--` allows session continuation and ordinary args while rejecting managed trust/permission/sandbox/tool/model/context/session-isolation flags, NUL bytes and `--ephemeral` with continuation; static `launch.args` stays strict.

## Skills and tools

Context subjects (`repo`, `bot`, `team`, `role`) share one four-piece layout (`AGENTS.md`, `AGENTS.local.md`, `skills/`, `tools/`); Bot keeps legacy `memory.local.md` and `cwd` keeps only native rules plus `.agents/skills/` (never `cwd/tools`). Prompts inject `session → bot → repo → team → role`, shared before local. Skills resolve once per name as `cwd < repo < bot < team < role` (`bots-cli` first); role-private `roles/<role>/skills/` auto-discover while team loads only selected shared skills.

`bots skills ls [--json]` and `bots tools ls [--json]` resolve the same set as `bots resolve`. Sessions read `HERDR_BOTS_HOME`, `BOTS_CURRENT_BOT`, `BOTS_CURRENT_TEAM`/`BOTS_CURRENT_ROLE`, `BOTS_CURRENT_MODE` and `BOTS_CURRENT_REPO`; outside pass `--bot <ref>` or `--team <team> --role <role>` with `--cwd`, `--home`/`-g` and `--mode ro|rw`; omitted `--cwd` uses the caller directory. `bots skills read <name> [subpath] [--json]` reads `SKILL.md` or a relative file in a visible Skill; filtered Skills, absolute paths, `..` and symlink escapes fail. `bots tools show <name> [--json]` prints description, mode, source, JSON Schema and example; `bots tools run <name> --input <json|-> --json` or `--arg key=value` runs with `ctx` (`home`, `cwd`, `bot`, `team`, `role`, `runId`, `mode`, `boardUrl`, `hcTerminalId`). `--json` returns `{ ok, tool, mode, data }` or `{ ok: false, tool, error }` with non-zero exit. Tools consume the same stack as `repo < bot < team < role`: role `tools/` auto-discovers alongside legacy `roles.<role>.tools` paths, team loads only selected entries, same-layer `*.local.*` overrides shared names, same-nature duplicates fail, and final `ro` gating hides and blocks every `rw` tool. Tools load only from controlled `.herdr-bots/` layers with side-effect-free `.ts`/`.mts`/`.mjs`/`.js` modules. Offline types live at `.herdr-bots/runtime/types/tool.d.ts`; `bots resolve --json` reports `missingToolPaths`, blocked/filtered entries and tools. Launches inject a compact `<available_tools>` index when tools exist.

## Board and delegation

Direct user-facing sessions use `bots ask` for parallel decisions: `--title`, `--summary`, `--scope`, repeatable `--field name:type:label[:opts][:required][:default=value]`, `--file`, `--artifact`, `--spec`. Share the returned `url` and wait for `[BOARD_REPLY]`; delegated children escalate `[BLOCKED]` to `owner`. Bare `bots inbox` opens the lightweight TUI in a terminal (status bar with live state and OSC 8 link, OSC 0/2 title alerts, pending/all inbox, five field types with draft protection, failed-delivery retry); non-TTY uses `bots inbox ls/show/reply`. Top-level runs auto-enable single-instance `bots-board` when `hc` exists (`--no-board` or config `board: false` disables; top-level `board: { host, port, publicUrl }`, `host` supports `iface:<name>`). Auto boards track `activeSessions` leases and shut down after `BOTS_BOARD_IDLE_GRACE_MS`; explicit `bots board` stays persistent. The Web UI keeps full inbox, terminal Kanban, interactive terminal drawer and transcript summary, a session-lease popover from the live connection badge that jumps into terminal drawers, and split file previews (2 MiB text/Markdown/code, 32 MiB images with lightbox); `bots artifact add|ls|rm` stores metadata under `.herdr-bots/runtime/board/artifacts/` and serves sandboxed `/a/<readToken>/...` with `#artifact=<id>`. The board recovers liveness from `hc` labels (`bots.inbox_seq`, `bots.progress_seq`, `bots.nudged_seq`, `bots.stalled_seq`, `bots.state`, `bots.run_stalled_sig`): an idle delegate with unresolved input and empty waiting set (no live child agent, own `kind=job` or own open ask) gets one `[HARNESS_NUDGE]`, then its owner gets `[STALLED]` after another window; `finished`/error exits send `[CRASHED]` immediately and a fully idle run notifies its leader or owner with `[RUN_STALLED]`. Options `livenessEnabled`, `livenessIdleDebounceMs` (5000) and `livenessCheckIntervalMs` (1000); timers unref and clear on stop. See [board](references/board.md) and [authoring](references/authoring-bots.md).

Preview target, role, scope and flags; check `terminalName` or pass `--name`. Delegated work uses `--bg --async --json` with `--task`/`--brief`; record `target`, `watcher`, `owner`, `scope` and `runId`, then yield while waiting. Pure-delivery watchers auto-remove (`--rm`); explicit `--watch <new-file>` retains the watcher for `hc read` and keeps its handoff log accessible. `delivery=blocked` waits for operator resolution within `--blocked-timeout` (default 300 s). `--reply-to <target>` with `--bg` records a pipeline/fan-out aggregation target in `labels.reply_to` without changing `owner`.

Use `bots reply --result "<text>"` or `bots reply --blocked "<text>"` (`--file`, `--stdin`, `--scope`, `--to`, `--json`) to report to `--to` > `labels.reply_to` > `labels.owner`; it rejects self, remote, board/board-link and non-live targets, builds the scoped `[RESULT]`/`[BLOCKED]` envelope and advances `bots.inbox_seq`, `bots.progress_seq` and `bots.state`. Use `bots send <target> [message] [--handoff] [--file <path>] [--stdin] [--json]` for same-run pipeline/mesh peers, parent rework or direct children: exact address wins, then role, then scope or name within your collaboration boundary; ambiguity lists candidates and out-of-boundary targets are rejected. After acceptance use `bots close <target...> [--tree] [--json]` to close owned local terminals bottom-up while protecting board/board-link, remote, self, ancestors and unselected active descendants. Verify receipts, files and exit codes before accepting; return gaps to the same assignee. See [teams](references/teams.md) and [CLI adaptation](references/how-to-adapt-new-cli.md).
