---
name: herdr-bots
description: Set up .herdr-bots, configure and launch local or cross-repository bots and teams, inspect skills and tools (bots skills / bots tools), run jobs (bots exec), manage tasks and handoffs (board task), coordinate work (bots reply / bots send / bots close), request decisions, approvals or forms on the board (board ask / board / board inbox), register artifacts (board artifact), or manage bot and repository memory.
---

# herdr-bots

**Already in a team?** Preview a child assignment in [Choosing a team](references/choosing-a-team.md#first-assignment). Existing workspaces start at [setup](references/install-and-setup.md).

## Set up

Need Node.js 22.19+, `hc` and an authenticated coding CLI (Pi default; adapters Pi, AGY, Codex). Copy the complete Skill to `.agents/skills/herdr-bots/` (zero project install, no project bin). From the project root, with **explicit consent** for any host edit:

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-coordinator --with-implementer --with-inspector
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs run implementer --home . --cwd .
```

`board setup` adds `--with-router` (per-task routing, ro `spawn=false`) and `--with-supervisor` (resident delivery/coordination/review, rw `spawn="self"`). Both entries offer `--with-coordinator` (coordinate one assignment, rw `spawn="self"`), `--with-implementer` (scoped work, rw `spawn=false`), `--with-inspector` (independent review, ro `spawn=false`). `spawn`: `false`/`true`/`self`/`global`/allowlist (`[]`=`false`; legacy values rejected); local `bots.<ref>.spawn` maps cross-workspace targets. Preview `sessionProfile` and `sessionRulesPath` with `bots resolve`. `setup` preserves files and refreshes schemas and `runtime/types/tool.d.ts`. Review adapters before diagnostics. Node executes their code.

Optional global command: private zero-dependency npm package; never `--force`, install `npm install -g --install-links <Skill dir>`, remove `npm uninstall -g herdr-bots`. Workspaces resolve `--home` or `-g/--global` (personal `~/.herdr-bots/`), else `$HERDR_BOTS_HOME`, else ancestor `.herdr-bots/` (ordinary projects skip personal). `PATH` starts with `runtime/bin-core/` for plain sessions or `runtime/bin/` for Tasks. Cross-checkout launches use `runtime/bin-alt/<hash>/`. Windows provides code-page-independent `bots.cmd` and `herdr-bots-launcher.ps1`.

## Commands

In a shell use the Node commands above for `bots` and `node .agents/skills/herdr-bots/scripts/board.mjs` for `board`. Only `bots` installs globally. `bots --skill` follows `BOTS_SESSION_PROFILE` for display. Live policy and ownership govern access. Outside sessions or with `bots --skill --all` it shows the full manual. Bot, team and skill/tool queries default to the caller directory (`--cwd` overrides).

| Task | Preview | Act |
| --- | --- | --- |
| [Bot or peer](references/authoring-bots.md) | `bots resolve <bot-ref> --cwd . --json` | `bots run <bot-ref> --cwd .` |
| [Team](references/choosing-a-team.md) | `bots team resolve <team> --all --cwd . --json` | [Start leader](references/teams.md#create-and-inspect) |
| Tasks and Handlers | `board task handlers --json` / `board task ls --json` | `board task create --title "..." --handler <name> [--workspace <dir>] [--cwd <dir>]` |
| Reply / route / close | `bots reply\|send\|close --help` | `bots reply --result "..."`, `bots send <target>`, `bots close <target> --tree` |
| [Configure launch](references/install-and-setup.md#configure-configlocaljsonc) | `bots config <bot> --json` | `bots config --edit`; `launches.<name>`, `fallback` |
| Skills and tools | `bots skills ls --json`, `bots tools ls --all --json` | `bots skills read <name>`, `bots tools run <name> --input <json>` |
| Managed commands | `bots exec ls --json` / `bots exec log <job-id>` | `bots exec [--wait] -- <cmd...>`, `bots exec stop <job-id>` |
| [Board](references/board.md) | `board status --json` | `board web` / `board tui`, `board ask`, `board inbox`, `board artifact` |
| [Add CLI](references/how-to-adapt-new-cli.md) | `bots adapters --json` | `bots doctor` and read-only preview |
| Continue session | `bots resolve implementer --cwd . -- --continue` | `bots run implementer --cwd . -- --continue` (also `-c`, `--resume`, Codex `resume --last`) |

Runs enforce live policy and `BOTS_CURRENT_SPAWN`, reject `ro` → `rw` and internal Bot, Team or runtime directories. After `--`, pass ordinary CLI arguments or resume flags. Managed settings and `--ephemeral` are blocked.

Use `bots exec` for slow builds, tests and servers. Logs live in `runtime/jobs/`. With `hc`, the job sends one `[JOB]` notice on exit and removes its terminal. `--wait` relays the exit code (timeout 124).

## Skills and tools

Context subjects (`repo`, `bot`, `team`, `role`) share `AGENTS.md`, `AGENTS.local.md`, `skills/`, `tools/`. Prompts follow `session → bot → repo → team → role`, shared before local. Skills resolve `cwd < repo < bot < team < role` (`bots-cli` first). Tools follow `repo < bot < team < role` with selected team entries and `*.local.*` overrides. Both discover role-private paths. See [authoring](references/authoring-bots.md#skills-and-tools). `cwd/tools` stays excluded. `BOTS_CURRENT_MODE=ro` blocks `rw`. Use `bots tools show <name>` for the schema. Check `missingToolPaths` via `bots resolve --json`, `<available_tools>` at launch and offline `runtime/types/tool.d.ts`.

## Tasks, board and delegation

- **Select** a `taskHandler` explicitly, including `router`. Check `ownHandlers` then `defaultFallbackHandlers` (`defaultWorkspace` first). Borrow with `board task handoff <handler> --task-id <id> --workspace <defaultWorkspace> --cwd <targetWorkspace>`. Agents see their Tasks by default. Use `board task ls --all` for all.
- **Switch** on `[TASK_DIGEST]` with `board task use <id>` per listed Task. This selects it and returns unread events. A digest or cross-Task delivery makes the selection stale. Reselect or override once with `--task-id <id>`.
- **Respond** as Owner on assignment or `[TASK_FOLLOWUP]`. Use `board task reply --task-id <id> --message "<update>"` for progress needing no reply (status unchanged), `--result` for milestone or final delivery, `--blocked` to escalate. Reading leaves events pending. Add [`--ack <eventId>`](references/board.md#owner-updates) per `event_id`. Upgrade older Boards before connecting.
- **Delegate** as current Owner with `board task run <bot> --task-id <id>` or `board task team <team> --task-id <id>`. Handoff increments `ownerEpoch` and needs `--force` for running Workers. Workers report `[RESULT]`/`[BLOCKED]` to their starter with `board reply`. Reclaim accepted terminals with `board close`.
- **Ask** for user choices, decisions, approvals or confirmations with `board ask` and [`--field` options](references/board.md#ask-tui-and-cli-fallback). Per-task Owners and running bound Workers in this epoch inherit `$BOTS_TASK_ID`. Resident Owners use the selection or `board ask --task-id <id>`. For a standalone Ask, first run `board task use --clear` or keep the selection with `board ask --no-task`. Inbox and Timeline share one `[BOARD_REPLY]`, sent to the asker by default.

Plain `bots run` and `bots team run` have only the `bots` shim and `bots-cli`. Owners and bound Workers also get `board` and `board-cli`. Collaboration uses the running Board API or offline storage in `.herdr-bots/runtime/board/`. `--no-board`, `board: false` or `BOTS_NO_BOARD=1` forces local collaboration. Verify uncertain writes. Offline, share the Ask ID and use `board inbox`. Start explicitly with `board --bg` or `board start --api-only` for HTTP/SSE alone.

Online, `查看任务` opens `#task=<id>` with [Event Flow](references/adapters.md). See [Board](references/board.md) for `文件`, ETag, SSE `overflow`, preview modal and `TerminalDrawer`. Check `ownerTasks` at `/api/liveness`. Idle delegates with empty waiting sets get `[HARNESS_NUDGE]`, then owners get `[STALLED]`. Early exits trigger `[CRASHED]`, idle runs `[RUN_STALLED]`.

`team:<name>` starts a same-workspace child team with a fresh `runId` and cycle checks. Codex gets `--disable multi_agent`. Pi excludes native subagent tools. AGY `PreToolUse` blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true` and writes carrying `ArtifactMetadata`. Use `board ask`, `bots exec` and `board artifact`.

For `--bg --async --json` with `--task`/`--brief`, save `target`, `watcher`, `owner`, `scope` and `runId`. Pure-delivery watchers use `--rm`. `--watch <new-file>` retains the watcher for `hc read`. `--reply-to` sets a report destination while keeping `owner`.

If `bots reply` or `bots send` returns `queued`, save the `id` and wait. Busy recipients or drafts can delay delivery. Cross-Task Worker reports can appear in the Timeline before delivery. Check the delivery status. New input stays pending. For `unknown`, confirm non-delivery before retrying. See [teams](references/teams.md) and [CLI adaptation](references/how-to-adapt-new-cli.md).