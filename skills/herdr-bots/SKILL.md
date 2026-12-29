---
name: herdr-bots
description: Set up a .herdr-bots workspace, configure coding agents, inspect visible skills and tools (bots skills / bots tools), run managed background commands (bots exec), launch implementer, coordinator, supervisor or router, manage tasks and handoff (bots task), delegate and coordinate work (bots reply / bots send / bots close), ask the user for decisions, approvals or forms on the board (bots ask / bots board / bots inbox), register artifacts (bots artifact), or manage bot and repository memory. Use for local bots, cross-repository calls and teams.
---

# herdr-bots

**Already in a team?** Preview a child assignment in [Choosing a team](references/choosing-a-team.md#first-assignment). Existing workspaces start at [setup](references/install-and-setup.md).

## Set up

Need Node.js 22.19+, `hc` and an authenticated coding CLI (Pi default; adapters Pi, AGY, Codex). Copy the complete Skill to `.agents/skills/herdr-bots/` (zero project install, no project bin). From the project root, with **explicit consent** for any host edit:

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-coordinator --with-implementer
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-supervisor --with-router --with-inspector
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs run implementer --home . --cwd .
```

Templates: `--with-supervisor` (`spawn="self"`, resident `software-dev`/`code-review`/`release`), `--with-router` (ro `spawn=false`), `--with-coordinator` (`spawn="self"`), `--with-implementer` (`spawn=false`), `--with-inspector` (ro `spawn=false`). `spawn`: `false`/`true`/`self`/`global`/allowlist (`[]`=`false`; legacy values rejected); local `bots.<ref>.spawn` maps cross-workspace targets. `doctor` exits 0; previews show `home`, `cwd`, `launch`, `mode`, `cliCommand.trust`. `setup` preserves existing files, refreshes schemas and `runtime/types/tool.d.ts`. Guided setup reads `package.json` as text: reuse `npm run bots -- run implementer --cwd .` or propose edits with consent. Review `.herdr-bots/adapters/` before diagnostics: Node executes adapter code.

Optional global command: private zero-dependency npm package; never `--force`, install `npm install -g --install-links <Skill dir>`, remove `npm uninstall -g herdr-bots`. Workspaces resolve `--home` or `-g/--global` (personal `~/.herdr-bots/`), else `$HERDR_BOTS_HOME`, else ancestor `.herdr-bots/` (ordinary projects skip personal). Launches prepend `.herdr-bots/runtime/bin/bots` (linked worktrees: `runtime/bin-alt/<hash>/`); Windows provides `bots`, code-page-independent `bots.cmd` and internal `herdr-bots-launcher.ps1`.

## Commands

In a project shell `bots` means `node .agents/skills/herdr-bots/scripts/bots.mjs`; launched agents inherit `bots` on `PATH`. Use `bots --skill` for the manual and `bots <command> --help` for flags. Single-bot `run`/`resolve`, non-session `skills`/`tools` and teams default to the caller directory; override with `--cwd <dir>`.

| Task | Preview | Act |
| --- | --- | --- |
| [Bot or peer](references/authoring-bots.md) | `bots resolve <bot-ref> --cwd . --json` | `bots run <bot-ref> --cwd .` |
| [Team](references/choosing-a-team.md) | `bots team resolve <team> --all --cwd . --json` | [Start leader](references/teams.md#create-and-inspect) |
| Tasks and Handlers | `bots task handlers --json` / `bots task ls --json` | `bots task create --title "..." --handler <name> [--workspace <dir>] [--cwd <dir>]` |
| Reply / route / close | `bots reply\|send\|close --help` | `bots reply --result "..."`, `bots send <target>`, `bots close <target> --tree` |
| [Configure launch](references/install-and-setup.md#configure-configlocaljsonc) | `bots config <bot> --json` | `bots config --edit`; `launches.<name>`, `fallback` |
| Skills and tools | `bots skills ls --json`, `bots tools ls --all --json` | `bots skills read <name>`, `bots tools run <name> --input <json>` |
| Managed commands | `bots exec ls --json` / `bots exec log <job-id>` | `bots exec [--wait] -- <cmd...>`, `bots exec stop <job-id>` |
| [Board](references/board.md) | `bots board status --json` | `bots board web` / `bots board tui`, `bots ask`, `bots inbox`, `bots artifact` |
| [Add CLI](references/how-to-adapt-new-cli.md) | `bots adapters --json` | `bots doctor` and read-only preview |
| Continue session | `bots resolve implementer --cwd . -- --continue` | `bots run implementer --cwd . -- --continue` (also `-c`, `--resume`, Codex `resume --last`) |

Local spawn maps use `.`, `global`, peer alias or path. Runs enforce live policy and `BOTS_CURRENT_SPAWN`, reject `ro` → `rw` and internal Bot, Team or runtime directories. After `--`, pass ordinary CLI arguments or resume flags. Managed settings and `--ephemeral` are blocked.

Use `bots exec` for slow builds, tests and servers. Logs live in `runtime/jobs/`. With `hc`, the job sends one `[JOB]` notice on exit and removes its terminal. `--wait` relays the exit code (timeout 124).

## Skills and tools

Context subjects (`repo`, `bot`, `team`, `role`) share `AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/` (Bot keeps `memory.local.md`); `cwd` keeps only native rules plus `.agents/skills/` (never `cwd/tools`). Prompts inject `session → bot → repo → team → role`, shared before local. Skills resolve as `cwd < repo < bot < team < role` (`bots-cli` first), with role-private `roles/<role>/skills/` auto-discovered. `bots skills ls [--json]` / `bots tools ls [--json]` match `bots resolve` (in-session via `HERDR_BOTS_HOME`/`BOTS_CURRENT_MODE`/`BOTS_CURRENT_*`; outside via `--bot` or `--team`/`--role`); `bots tools show <name>` prints schema and `bots tools run <name>` runs side-effect-free tools from `repo < bot < team < role` layers (role auto-discovery, selected team entries, `*.local.*` override, final `ro` hides/blocks `rw`). Offline types live at `.herdr-bots/runtime/types/tool.d.ts`; `bots resolve --json` reports `missingToolPaths` and launches inject `<available_tools>`. See [authoring](references/authoring-bots.md#skills-and-tools).

## Tasks, board and delegation

- **Select** a `taskHandler` explicitly, including `router`. `bots task handlers --json` groups `ownHandlers` in `workspaces[]`, `defaultWorkspace` first. If no local Handler fits, borrow from `defaultFallbackHandlers` with `bots task handoff <handler> --task-id <id> --workspace <defaultWorkspace> --cwd <targetWorkspace>`. A borrowed run gets a fresh terminal. Agents see their own tasks by default. Use `bots task ls --all` for all Owners.
- **Delegate** as the current Owner with `bots run <bot> --task-id <id>` or `bots team run <team> --task-id <id>`. Handoff increments `ownerEpoch` and needs `--force` for running Workers. Workers report `[RESULT]`/`[BLOCKED]` to their starter. Only the current Owner can dispatch, hand off, reply or close on behalf of the task from an agent session.
- **Ask** with `bots ask`. For per-task Owners and running bound Workers in the current epoch it inherits `$BOTS_TASK_ID`. Resident Owners use `bots ask --task-id <id>`. Timeline and inbox share one answer. By default `[BOARD_REPLY]` returns to the asker. Other delegates escalate decisions to their starter.

For direct user decisions, share the `bots ask` URL and await `[BOARD_REPLY]`. Use `bots inbox` or `ls/show/reply`. Top-level runs with `hc` auto-start the Board (`--no-board` or `board: false` opts out). Use `bots board web` or `bots board tui`. Auto boards stay up for delivering Asks and working Tasks. Idle delegates with empty waiting sets get `[HARNESS_NUDGE]`, then owners get `[STALLED]`. Early exits trigger `[CRASHED]`, idle runs `[RUN_STALLED]`. See [Board](references/board.md) for configuration, task permissions, liveness and the `文件` view (ETag cache, SSE `overflow`, preview modal and `TerminalDrawer`).

Teams delegate same-workspace child teams via `team:<name>`: fresh `runId`, `BOTS_PARENT_TEAM_RUN_ID`, `BOTS_TEAM_CHAIN`, `parent_run`; static/runtime cycle checks have no depth cap. Native coding-CLI tools stay inside `bots`: Codex gets `--disable multi_agent`; Pi excludes native subagent tools; AGY's `PreToolUse` hook blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true`, and writes carrying `ArtifactMetadata`, pointing to `bots ask`/`bots exec`/`bots artifact`. Session rules forbid native subagents/swarms/workflows, daemons, native artifact writers and ask popups.

Delegated work uses `--bg --async --json` with `--task`/`--brief`; record `target`, `watcher`, `owner`, `scope`, `runId` and yield. Pure-delivery watchers auto-remove (`--rm`); explicit `--watch <new-file>` retains the watcher for `hc read`; `--reply-to <target>` with `--bg` records a pipeline/fan-out aggregation target in `labels.reply_to` while keeping `owner`. `bots reply --result "<text>"` / `--blocked "<text>"` (`--file`, `--stdin`, `--scope`, `--to`, `--json`) reports to `--to` > `labels.reply_to` > `labels.owner`, rejects self/remote/board/non-live targets, wraps `[RESULT]`/`[BLOCKED]` with scope and advances `bots.inbox_seq`, `bots.progress_seq`, `bots.state`. `bots send <target> [message] [--handoff]` routes same-run peers, parent rework or children; `bots close <target...> [--tree]` closes owned local terminals bottom-up behind guards. See [teams](references/teams.md) and [CLI adaptation](references/how-to-adapt-new-cli.md).