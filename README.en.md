<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

[简体中文](README.md) · **English**

[Quick Start](#quick-start) · [How it works](#how-it-works) · [Command Cheat Sheet](#command-cheat-sheet) · [Teams and Handoff](#teams-and-async-handoff) · [More Docs](#more-docs)

</div>

---

Package instructions, skills and permissions as portable **Bots** and **Teams**. This local Harness needs no project install or global state. It supports Pi, AGY, Codex and custom adapters.

## Quick Start

Check Node.js 22.19+, [herdr-core](https://github.com/herdrdev/herdr-core) (`hc`) and an authenticated coding CLI (Pi by default). Copy the entire [Skill](skills/herdr-bots/) to `.agents/skills/herdr-bots/`. The [guide](skills/herdr-bots/SKILL.md) asks separately before adding both project scripts (`npm run bots` and `npm run board`), installing global `bots` or initializing the workspace. You can skip any step.

Skip global installation by default. Run either Node command at the project root. The second includes Board handlers.

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-implementer
```

```sh
node .agents/skills/herdr-bots/scripts/board.mjs setup --home . --with-implementer --with-router --with-supervisor
```

Review adapters and tools before checking the workspace and previewing a launch.

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve implementer --home . --cwd . --json
```

`setup` only updates `.herdr-bots/`, preserving bots and settings while refreshing schemas and `runtime/types/tool.d.ts`. `board setup` adds `--with-router` (per-task routing, ro `spawn=false`) and `--with-supervisor` (resident delivery/coordination/review, rw `spawn="self"`). Both entries offer `--with-coordinator` (coordinate one assignment, rw `spawn="self"`), `--with-implementer` (scoped work, rw `spawn=false`), `--with-inspector` (independent review, ro `spawn=false`). For one Handler use `board init router --template router`. Below, `bots` and `board` stand for the Node commands above.

`bots resolve` previews `sessionProfile` and `sessionRulesPath`. Use `bots --skill` in-session or `bots --skill --all` for the full manual. Live policy and Owner epoch govern access.

### [Board upgrade and recovery](skills/herdr-bots/references/board.md#sqlite-upgrade-and-recovery)

Stop legacy writers and the old Board, back up `.herdr-bots/`, then update. Preview with `board migrate --dry-run --json` and import into SQLite `board.db` with `board migrate --json`. First store access also migrates, even a `board reply` binding check. A live legacy Board blocks initial migration. Verify counts, IDs, warnings and archives. Keep skipped originals and attachments in place. Restart the updated Board, refresh the page and start fresh sessions for new rules.

## How it works

- **Standalone Harness** — Bots own `AGENTS.md`, `skills/`, `bot.jsonc` and permissions. Teams own workflows, contracts and acceptance checks.
- **Single `launch` and project trust:** `launches.<name>` holds a complete launch config; `defaults.launch`, `bots[ref].launch` and `roles[team/role].launch` select inline settings or a name (`--launch` → role → bot → default; exclusive with `--cli`; `--fallback`/`--provider`/`--model`/`--thinking`). `trustedRoots` and `trust` control per-launch native trust without touching global CLI state; tool permissions stay separate.
- **Context subjects** — `repo`/`bot`/`team`/`role` share `AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/` (Bot accepts `memory.local.md`). Prompts follow `session → bot → repo → team → role`, shared before local. Skills resolve `cwd < repo < bot < team < role` (`bots-cli` separate). Tools follow the same order excluding `cwd/tools`. Roles auto-discover tools. Teams select entries. Same-layer `*.local.*` overrides shared tools. Duplicates fail and `ro` blocks `rw`. Check `<available_tools>` against `bots resolve`. Bot and team runs default to the caller directory (`--cwd` overrides). Writes stay in the owning repository. `bots memory` accepts only `*.local.*`.
- **Managed commands** — `bots exec [--wait] -- <cmd...>` runs in the background with logs and metadata in `runtime/jobs/`. `hc` jobs use `kind=job` and `--rm`, notifying the local owner with `[JOB]`. `--wait` relays exit codes. Manage via `bots exec ls`/`log`/`stop`.
- **Board** — `bots run` and `bots team run` provide `bots` and `bots-cli`. Owners and bound Workers also get `board` and `board-cli`. Collaboration uses the running Board API or offline `.herdr-bots/runtime/board/board.db`. `--no-board`, `board: false` or `BOTS_NO_BOARD=1` skips discovery and connection for collaboration only. Verify uncertain writes. Start via `board --bg` or `board start --api-only` for HTTP/SSE alone.
- **Dispatch** — Owners use `board task run <bot>` or `board task team <team>`. Workers report to their starter via `board reply`. Reclaim accepted terminals with `board close`.
- **Task page** — `board web` opens Task Feed, `board tui` the inbox. Open `#task=<id>` for Timeline and expandable Markdown. Paste, drop or pick up to six files per post (5 MiB each, 8 MiB total). Files alone suffice.
- **Handlers** — `board task handlers --json` groups `taskHandler` declarations by workspace, `defaultWorkspace` first. Select a Handler explicitly, including `router`. Disambiguate with `--workspace`. Borrow with `--cwd`, retained for follow-ups and retries. Create and handoff reuse residents by name, source and cwd. Use `--target-terminal-id` to select one or `--start-new` to launch another. Humans see all Tasks. Agents see their own unless using `board task ls --all`.
- **Event Flow** shows [verified steps](skills/herdr-bots/references/adapters.md) for this Task. Click an avatar for a cross-Task summary. Workspace tabs offer `文件` previews with SSE and ETag caching, launch checks and Team runs.
- **Resident Owners** get current Task events directly. On an idle-time `[TASK_DIGEST]`, run `board task use <id>` for each Task to select it and retrieve unread events. Inspect with `board task use`. For a standalone Ask, first run `board task use --clear` or keep the selection with `board ask --no-task`. A digest or another Task's delivery makes the selection stale. Reselect or override once with `--task-id <id>` before writing.
- **Decisions** — Always use `board ask` with `--field` or `--spec` for user choices, decisions, approvals and confirmations. Per-task Owners and running bound Workers in this epoch inherit `$BOTS_TASK_ID`. Timeline and inbox share one answer sent to the asker by default. Use `查看任务` in the inbox to open the linked Task.
- **Owner updates** — On assignment or `[TASK_FOLLOWUP]`, use `board task reply --task-id <id> --message "<update>"` for progress needing no immediate reply (status unchanged), `--result` for milestone or final delivery. Owners escalate with `--blocked`. Only the current Owner among agents can hand off, advancing `ownerEpoch` (running Workers require `--force`).
- **Receipts** — Add `--ack <eventId>` per `event_id`. Defaults cover deliveries confirmed before this turn. Reading or dispatch leaves events pending. After selection each can prompt one reminder after 9 s idle. Check `ownerTasks` at `/api/liveness`.
- **Anti-stall** — While the Board is running, idle delegates with an empty waiting set receive `[HARNESS_NUDGE]`, then owners receive `[STALLED]`. Early exits trigger `[CRASHED]` and idle runs `[RUN_STALLED]`. The foreground Board restores labels on exit, SIGINT or SIGTERM.
- **Delivery** — `bots reply`, `bots send` and Board share a FIFO per target. On `queued`, save the `id` and wait through busy periods or drafts. Board resumes eligible deliveries on restart and can batch same-Task messages. Confirm non-delivery before retrying `unknown`. Only `open` Asks count as pending. Find `delivering` answers and queue reasons under Archived or All. Failures appear separately.
- **Native boundaries** — Codex passes `--disable multi_agent`; Pi excludes native subagent tools; AGY's `PreToolUse` hook blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true` and writes carrying `ArtifactMetadata`.

## Workspace and optional global command

Existing workspaces resolve by `--home` or `-g/--global` (mutually exclusive), `$HERDR_BOTS_HOME`, then the nearest ancestor `.herdr-bots/`. The personal workspace lives at `~/.herdr-bots/`. Ordinary projects skip it. Shared-bot writes there require a cwd inside it.

The optional private package provides only `bots` and has no dependencies or install hooks. Check `npm prefix -g` and back up conflicts first. Never use `--force`.

```sh
npm install -g --install-links ./.agents/skills/herdr-bots
bots --version
```

Remove with `npm uninstall -g herdr-bots`. [Upgrade](skills/herdr-bots/references/install-and-setup.md#upgrades) global copies separately.

`--install-links` copies the package. npm `-g` never selects a workspace. Plain sessions prepend `runtime/bin-core/` (only `bots`) to `PATH` and retain trusted `runtime/bin/bots`. Task sessions prepend `runtime/bin/` with both commands. Cross-checkout launches use `runtime/bin-alt/<hash>/`. Windows provides code-page-independent `bots.cmd` and `herdr-bots-launcher.ps1`. Please do not hand-write launchers.

## Command Cheat Sheet

| Goal | Preview | Act |
| --- | --- | --- |
| Scoped work | `bots resolve implementer --cwd . --json` | `bots run implementer --cwd .` |
| Create a bot | `bots init --help` | `bots init reviewer --mode ro --spawn false` |
| Configure launch | `bots config <bot> --json` / `--role <team/role>` | `bots config --edit` |
| Skills and tools | `bots skills ls --json` / `bots tools ls --all --json` | `bots skills read <name>` / `bots tools run <name> --input <json>` |
| Tasks and handlers | `board task handlers --json` / `board task show --task-id <id> --json` | `board task create --title "..." --handler <name> [--workspace <dir>] [--cwd <dir>]` / `board task handoff <handler> --task-id <id> --workspace <source> --cwd <target>` |
| Teams | `bots team resolve <team> --all --cwd . --json` | `bots team run <team> --cwd .` |
| Reply / route / close | `bots reply --help` | `bots reply --result "..."` / `bots send <target>` / `bots close <target> --tree` |
| Board and asks | `board status --json` | `board web` / `board tui` / `board ask` / `board inbox` / `board artifact add <path-or-url>` |

`resolve` stays read-only. Runtime passthrough after `--` allows continuation and ordinary arguments while rejecting managed trust/permission/sandbox/tool/model/context/isolation flags, NUL bytes and `--ephemeral` conflicts; static `launch.args` stays strict.

## Teams and Async Handoff

[Choose the smallest team](skills/herdr-bots/references/choosing-a-team.md). Record `target`, `watcher` and `runId` from `--bg --async` launches. `--reply-to <target>` sets a report destination while keeping `owner`. Pure-delivery watchers use `--rm`. Use `--watch` to retain one for `hc read`. For `delivery=blocked`, resolve the prompt within `--blocked-timeout`. After acceptance use `bots close <target...> [--tree]`. See [teams and delivery](skills/herdr-bots/references/teams.md).

## More Docs

- [Install and setup](skills/herdr-bots/references/install-and-setup.md)
- [Authoring bots](skills/herdr-bots/references/authoring-bots.md)
- [Teams and async handoff](skills/herdr-bots/references/teams.md)
- [Board and tasks](skills/herdr-bots/references/board.md)
- [Adapt a coding CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md)
- [Skill overview](skills/herdr-bots/SKILL.md) · [Glossary](GLOSSARY.md) · [ADRs](docs/adr/) · [`bots --skill` manual and paradigm](docs/PARADIGM.md)

## Development

Run `npm ci`, `npm run typecheck`, `npm run build`, `npm test` and `npm run check:bundle`.

`packages/cli` and `packages/board` use `packages/bots` independently. Run `npm run bots` or `npm run board` here. Offline tests use the `@earendil-works/pi-ai` faux model in `test/support/pi-faux-*`. See [AGENTS.md](AGENTS.md) for artifact checks. [Benchmarks](.benchmark/README.md) · MIT.