---
name: bots-cli
description: Use bots to inspect or launch agents, inspect visible skills and tools (bots skills / bots tools), run managed background commands (bots exec), dispatch allowed team roles, report, route or close delegated sessions (bots reply / bots send / bots close), ask the user for decisions, approvals or forms on the board (bots ask / bots board / bots inbox), register local previews and artifacts (bots artifact), edit bot definitions, or save bot and repository memory. Run bots --skill before using unfamiliar subcommands.
---

# Use bots in this session

Run `bots --skill` for the manual or `bots <command> --help` for flags. `bots run` supplies `bots` through the runtime shim and selects the caller's workspace through `HERDR_BOTS_HOME`, even in another repository or worktree. Preview with `bots resolve console` and start with `bots run console` (defaults to the caller directory; pass `--cwd <dir>` to override). Substitute `coordinator` or any other bot reference as needed. Pass one-off native CLI arguments (such as `-- --continue`) after `--`.

Inspect `bots config`, `bots config <bot> --json` or `bots config --role <team/role>` for the effective launch. Use `bots config --edit` only in an interactive terminal. On bot and team previews and runs, `--launch <name>` selects a complete `launches.<name>` ahead of role, bot and default bindings. Choose either `--launch` or `--cli`. Apply `--fallback [index]`, `--provider`, `--model` and `--thinking` as needed. Keep environment values and credentials out of task arguments.

## Use skills and tools

- Context subjects (`repo`, `bot`, `team`, `role`) share the four-piece layout `AGENTS.md`, `AGENTS.local.md`, `skills/` and `tools/` (Bot accepts legacy `memory.local.md`; repo local rules follow shared rules; `cwd` keeps only native rules and `.agents/skills/`, never `cwd/tools`). Prompts inject as `session → bot → repo → team → role`, shared before local. Skills resolve by name as `cwd < repo < bot < team < role` (built-in `bots-cli` stays first); Tools resolve as `repo < bot < team < role`.
- `bots skills ls [--json]` lists the Skills visible to this session; `bots skills read <name> [subpath]` reads `SKILL.md` or a relative file inside it. Outside a session, pass `--bot <ref>` or `--team <team> --role <role>` with `--cwd`, `--home` or `-g`; omitted `--cwd` uses the caller directory.
- `bots tools ls [--json]` lists Tools executable in the effective mode. `--all` also shows `ro`-blocked and filtered entries with reasons. `bots tools show <name> [--json]` prints the full JSON Schema and example; `bots tools run <name> (--input <json|-> | --arg key=value ...) [--json]` validates input and runs the tool. Role-private `roles/<role>/tools/` and legacy `roles.<role>.tools` paths are discovered automatically; team loads only selected entries. Within one layer `*.local.*` overrides shared names and same-nature duplicates fail. Final `ro` gating hides and rejects every `rw` tool.
- Launched sessions receive a short `<available_tools>` index (name, mode, one-line description) when tools are available. Inspect with `bots tools show <name>` before calling `bots tools run <name>`. Skill and tool resolution matches `bots resolve`; `bots --skill` covers authoring, precedence and context fields.

## Run managed commands

- `bots exec [--name <name>] [--cwd <dir>] [--scope <scope>] [--wait] [--timeout <sec>] [--home <dir>|-g] [--json] -- <cmd...>` runs a slow build, test, server or other command in the background by default without a shell. Per-job logs and atomic metadata live under `<home>/.herdr-bots/runtime/jobs/` (`0700`/`0600`).
- With `hc`, the job is a `kind=job` child terminal labeled `job=<jobId>`, plus `owner`, `scope` and `run` when available; it auto-removes on exit (`--rm`), leaving no `finished` terminal. On exit a live local owner receives one `[JOB] id=<jobId> name=<name> exit=<code|signal> log=<logPath>` line and the result is saved.
- `--wait` blocks, relays the exit code and a log summary (timeout exits `124`); the job keeps running on timeout. `bots exec ls [--all] [--json]` lists live and recent jobs with liveness checks; `bots exec log <job-id> [--tail <n>]` reads output; `bots exec stop <job-id>` gracefully terminates only a job owned by the caller's live local terminal and keeps its log. All subcommands accept `--json` and workspace flags. While a job runs it belongs to the parent's active waiting set.

## Delegate within your authority

- **Task handlers**, declare `taskHandler: { session: "resident"|"per-task", capabilities: [...] }` in `bot.jsonc` and list live declarations across registered workspaces with `bots task handlers [--json]` (workspace, session, capabilities; default workspace first). Setup adds `supervisor` (resident: software-dev, code-review, release) with `--with-supervisor` and `router` (ro, spawn=forbidden, per-task routing) with `--with-router`; `--with-console` remains for existing scripts.
- **In a team**, check `bots team show "$BOTS_CURRENT_TEAM"`, `BOTS_CURRENT_ROLE` and `BOTS_TEAM_SPAWN`. Read contracts in `BOTS_TEAM_DIR`. Use `bots resolve --role <role>` and `bots run --role <role>` only for allowed children. See **First assignment** in `references/choosing-a-team.md` via `bots --skill`.
- **Outside a team**, check spawn permission. Preview `bots resolve <bot>` or `bots resolve <peer>:<bot>`, then use `bots run`. For a team, inspect `bots team resolve <team> --all --json` and preview the leader separately.
- On preview and launch, match `--cwd`, `--scope`, `--bg --async --json` and `--task` or `--brief`. Verify `home`, `cwd`, `mode`, launch settings, `cliCommand.trust` and `watcher.owner`. Record `scope`, `owner`, `target`, `watcher` and the actual team `runId`. For `delivery=blocked`, let the operator handle the original prompt. The watcher resumes on idle within `--blocked-timeout` (default 300 seconds).
- Keep one direct owner and send corrections to the active assignee. Verify the output before accepting it. Pure-delivery watchers auto-remove (`--rm`); use `--watch` only for a new file addressed to you when the assignee cannot reply, which keeps the watcher for `hc read`. Use `--reply-to <target>` with `--bg` to set a pipeline/fan-out aggregation target without changing `owner`.
- Report with `bots reply --result <text>` / `--blocked <text>` (or `--stdin`, `--file`, `--to`, `--scope`, `--json`). It resolves `--to` > `labels.reply_to` > `labels.owner`, rejects self/remote/board/finished targets, wraps the scoped envelope and advances `bots.inbox_seq`/`bots.progress_seq`/`bots.state`. Use `bots send <target> [message] [--handoff]` for same-run pipeline/mesh targets or parent rework; ambiguous targets list candidates and out-of-boundary targets are rejected. After acceptance, `bots close <target...> [--tree]` closes owned local terminals bottom-up with board/ancestor/active-descendant guards and per-item results.

## Ask the user on the board

The auto-enabled single-instance board also monitors delegated local agents through `bots.inbox_seq`, `bots.progress_seq`, `bots.nudged_seq`, `bots.stalled_seq` and `bots.state`: one `[HARNESS_NUDGE]` for an idle unresolved delegate, then `[STALLED]` to its owner after another debounce window; an early exit sends `[CRASHED]` immediately and a fully idle run sends `[RUN_STALLED]` to its leader or owner. Active children, own managed jobs, own open asks and live local pipelines whose `reply_to` points at the node keep it in its waiting set. `GET /api/liveness` reports liveness mode/window; liveness options disable or shorten windows for tests. `--no-board` still allows `reply`, `send`, `close` and `exec`.

In a direct user-facing session (no delegated owner), use `bots ask` when parallel tasks wait on decisions or you need a structured choice, approval or form. The command returns `id`, `url`, `boardRunning`, `replyTo` and `nextStep`/`guidance` in text and `--json` output. Send the direct URL to the user and wait for `[BOARD_REPLY]` after they submit. Attach reference files with `--file` (whitelisted real files preview up to 2 MiB for text/code and 32 MiB for images with lightbox). Delegated child sessions escalate decisions to `labels.owner` with `[BLOCKED]` instead of bypassing the owner. In a terminal, bare `bots inbox` opens the lightweight interactive inbox TUI (status bar, OSC links, inbox forms, online or offline); use `bots inbox ls/show/reply` when no TTY or browser is available. Manage the single-instance board with `bots board [start|--bg]`, `bots board status --json` and `bots board stop --json` (startup asset snapshots prevent UI/API drift and report `staleBuild` when disk assets change). Top-level `bots run` / `bots team run` auto-enable the board when `hc` is available (`--no-board` or `board: false` opts out). See the board guide in `bots --skill`.

- **Board artifacts (`bots artifact`):** Register local prototype directories, screenshot folders, Markdown reports or http/https preview URLs with `bots artifact add <path-or-url> [--name <slug>] [--title <text>] [--scope <slug>] [--entry <relpath>] [--home <dir>|-g] [--json]`, list with `bots artifact ls [--scope <slug>]`, and remove metadata only with `bots artifact rm <id>`. Metadata lives atomically under the workspace `.herdr-bots/runtime/board/artifacts/<id>.json` (`0600`); `--name <slug>` is an idempotent key that keeps the readable id and `readToken` while refreshing `updatedAt`. Local artifacts serve zero-copy at `/a/<readToken>/...` with `Content-Security-Policy: sandbox allow-scripts allow-forms`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, bounded path/entries/text/32 MiB checks. Attach artifacts with repeatable `bots ask --artifact <id>` or `--spec` `artifacts`; the Web UI adds a `制品` view, `#artifact=<id>` direct links and inline inbox previews that preserve form drafts.

## Choose where to write

| Durable information | Check the destination | Write |
| --- | --- | --- |
| Target repository, including its worktrees | `bots repo path --repo .` | `bots repo write --repo .` |
| One bot on this machine | `bots memory path <bot>` | `bots memory write <bot>` |
| Shared bot instructions | `bots doc read <bot>` | `bots doc write <bot>` |

Writes replace content by default. Read first and use `--append` for additions. Exclude credentials, personal data and task scratch notes. Shared `bots init` and `bots doc write` require a cwd inside the owning repository. For the personal workspace this means inside `~/.herdr-bots/`.

## Outside a launched session

Run `node .agents/skills/herdr-bots/scripts/bots.mjs` in a project shell. Windows agents use the code-page-independent `bots.cmd` and `herdr-bots-launcher.ps1`. Choose `--home` or `-g/--global` to override the inherited workspace.

For an optional global command, inspect `npm prefix -g` for conflicting launchers and package directories first. Back up conflicts and avoid `--force`. Use `npm install -g --install-links <local Skill directory>` or `npm uninstall -g herdr-bots`. See the setup guide in `bots --skill`.
