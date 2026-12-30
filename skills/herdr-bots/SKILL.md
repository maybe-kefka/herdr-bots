---
name: herdr-bots
description: Set up .herdr-bots, configure and launch local or cross-repository bots and teams, inspect skills and tools (bots skills / bots tools), run jobs (bots exec), manage tasks and handoffs (bots task), coordinate work (bots reply / bots send / bots close), request decisions, approvals or forms on the board (bots ask / bots board / bots inbox), register artifacts (bots artifact), or manage bot and repository memory.
---

# herdr-bots

**Already in a team?** Preview a child assignment in [Choosing a team](references/choosing-a-team.md#first-assignment). Existing workspaces start at [setup](references/install-and-setup.md).

## Set up

Need Node.js 22.19+, `hc` and an authenticated coding CLI (Pi default; adapters Pi, AGY, Codex). Copy the complete Skill to `.agents/skills/herdr-bots/` (zero project install, no project bin). From the project root, with **explicit consent** for any host edit:

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-router --with-supervisor --with-coordinator --with-implementer --with-inspector
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs run implementer --home . --cwd .
```

Handlers include `--with-router` (per-task routing, ro `spawn=false`) and `--with-supervisor` (resident delivery/coordination/review, rw `spawn="self"`). Other bots include `--with-coordinator` (coordinate one assignment, rw `spawn="self"`), `--with-implementer` (scoped work, rw `spawn=false`), `--with-inspector` (independent review, ro `spawn=false`). `spawn`: `false`/`true`/`self`/`global`/allowlist (`[]`=`false`; legacy values rejected); local `bots.<ref>.spawn` maps cross-workspace targets. `doctor` validates rule sections. Read-only previews show `home`, `cwd`, `launch`, `mode`, `cliCommand.trust`, `sessionProfile` and planned `sessionRulesPath`. `setup` preserves existing files, refreshes schemas and `runtime/types/tool.d.ts`. Guided setup reads `package.json` as text: reuse `npm run bots -- run implementer --cwd .` or propose edits with consent. Review `.herdr-bots/adapters/` before diagnostics: Node executes adapter code.

Optional global command: private zero-dependency npm package; never `--force`, install `npm install -g --install-links <Skill dir>`, remove `npm uninstall -g herdr-bots`. Workspaces resolve `--home` or `-g/--global` (personal `~/.herdr-bots/`), else `$HERDR_BOTS_HOME`, else ancestor `.herdr-bots/` (ordinary projects skip personal). Launches prepend `.herdr-bots/runtime/bin/bots` (linked worktrees: `runtime/bin-alt/<hash>/`); Windows provides `bots`, code-page-independent `bots.cmd` and internal `herdr-bots-launcher.ps1`.

## Commands

In a project shell `bots` means `node .agents/skills/herdr-bots/scripts/bots.mjs`; launched agents inherit `bots` on `PATH`. `bots --skill` follows the active session rules. `BOTS_SESSION_PROFILE` is a display summary. Authorization checks live policy and ownership. Outside a session or with `bots --skill --all` it shows the full manual. Use `bots <command> --help` for flags. Single-bot `run`/`resolve`, non-session `skills`/`tools` and teams default to the caller directory; override with `--cwd <dir>`.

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

- **Select** a `taskHandler` explicitly, including `router`. Check `ownHandlers` then `defaultFallbackHandlers` (`defaultWorkspace` first). Borrow with `bots task handoff <handler> --task-id <id> --workspace <defaultWorkspace> --cwd <targetWorkspace>`. Agents see their Tasks by default. Use `bots task ls --all` for all.
- **Respond** as current Owner on assignment or `[TASK_FOLLOWUP]` with `bots task reply --task-id <id> --message "<update>"` to preserve status. Use `--result` or `--blocked` for reports. Add [`--ack <eventId>`](references/board.md#owner-updates) per `event_id`. Upgrade and restart the Board first. Older versions may record messages as results.
- **Delegate** as current Owner with `bots run <bot> --task-id <id>` or `bots team run <team> --task-id <id>`. Handoff increments `ownerEpoch` and needs `--force` for running Workers. Workers report `[RESULT]`/`[BLOCKED]` to their starter.
- **Ask** with `bots ask`. Per-task Owners and running bound Workers in this epoch inherit `$BOTS_TASK_ID`. Resident Owners specify `--task-id`, including `bots ask --task-id <id>`. Timeline and inbox share one answer. `[BOARD_REPLY]` defaults to the asker.

Share the Ask URL in direct sessions. Top-level runs with `hc` start the Board (`--no-board` or `board: false` opts out). Delivering Asks and working Tasks keep it alive. Open [Board](references/board.md) at `#task=<id>` for attachments, Markdown previews and [Event Flow](references/adapters.md). See the `文件` view for `ETag` caching, SSE `overflow`, a preview modal and `TerminalDrawer`. Publish or follow up with up to six files (5 MiB each, 8 MiB total). Each pending event can prompt one Owner reminder after 9 s idle, even after dispatch. Check `ownerTasks` at `/api/liveness`. Idle delegates with empty waiting sets get `[HARNESS_NUDGE]`, then owners get `[STALLED]`. Early exits trigger `[CRASHED]`, idle runs `[RUN_STALLED]`.

`team:<name>` starts a same-workspace child team with a fresh `runId` and cycle checks. Codex gets `--disable multi_agent`. Pi excludes native subagent tools. AGY `PreToolUse` blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true` and writes carrying `ArtifactMetadata`. Use `bots ask`, `bots exec` and `bots artifact`.

For `--bg --async --json` with `--task`/`--brief`, save `target`, `watcher`, `owner`, `scope` and `runId`. Pure-delivery watchers use `--rm`. `--watch <new-file>` retains the watcher for `hc read`. `--reply-to` sets a report destination while keeping `owner`.

If `bots reply` or `bots send` returns `queued`, save the `id` and wait. Busy recipients or drafts can delay delivery. Confirmation updates progress and the Worker Timeline for the submitted input. New input stays pending. For `unknown`, confirm non-delivery before retrying. See [teams](references/teams.md) and [CLI adaptation](references/how-to-adapt-new-cli.md).