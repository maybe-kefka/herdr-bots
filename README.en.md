<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

[简体中文](README.md) · **English**

[Quick Start](#quick-start) · [How it works](#how-it-works) · [Command Cheat Sheet](#command-cheat-sheet) · [Teams and Handoff](#teams-and-async-handoff) · [More Docs](#more-docs)

</div>

---

Package instructions, skills and permissions as portable **Bots** and **Teams**. This local Harness needs no project install or global state; it supports Pi, AGY, Codex and custom adapters.

## Quick Start

Check Node.js 22.19+, [herdr-core](https://github.com/herdrdev/herdr-core) (`hc`) and an authenticated coding CLI (Pi default). Copy the [Skill](skills/herdr-bots/) to `.agents/skills/herdr-bots/`. The [guide](skills/herdr-bots/SKILL.md) asks before adding project scripts (`npm run bots`, `npm run board`), installing global `bots` or initializing the workspace; skip any step.

Skip global installation by default; run either Node command at the project root. The second adds Board handlers.

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-implementer
```

```sh
node .agents/skills/herdr-bots/scripts/board.mjs setup --home . --with-implementer --with-router --with-supervisor
```

Review adapters and tools, then check and preview a launch.

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve implementer --home . --cwd . --json
```

`setup` only updates `.herdr-bots/`, preserving bots, settings, schemas and `runtime/types/tool.d.ts`. `board setup` adds `--with-router` (per-task routing, ro `spawn=false`) and `--with-supervisor` (resident delivery/coordination/review, rw `spawn="self"`). Both offer `--with-coordinator` (one assignment, rw `spawn="self"`), `--with-implementer` (scoped work, rw `spawn=false`), `--with-inspector` (independent review, ro `spawn=false`). Below, `bots`/`board` mean those Node commands.

`bots resolve` previews `sessionProfile` and `sessionRulesPath`. Use `bots --skill` in-session or `bots --skill --all` for all; live policy and Owner epoch govern access.

### [Board upgrade and recovery](skills/herdr-bots/references/board.md#sqlite-upgrade-and-recovery)

Stop legacy writers and the old Board, back up `.herdr-bots/`, then update. Ordinary opens reject older or unknown-schema databases, damaged files and unmigrated legacy JSON without writing. Preview `board migrate --dry-run --json` for `sourceFingerprint`, `conflicts`, `orphans`, `estimatedChanges` and `backupDir`, then `board migrate --json` (`--fingerprint <hash>` optional; conflicts block writes). One transaction verifies and commits; a v3 rerun resumes archival; a live legacy Board blocks migration. Import independent libraries via `--store-home` and `--import-from`/`--manifest` ([Board guide](skills/herdr-bots/references/board.md)); keep skipped originals and attachments, verify archives, restart the Board and refresh.

## How it works

- **Standalone Harness** — Bots own `AGENTS.md`, `skills/`, `bot.jsonc` and permissions; Teams own workflows, contracts and acceptance.
- **Single `launch` and project trust:** `launches.<name>` stores complete config; `defaults.launch`/`bots[ref].launch`/`roles[team/role].launch` resolve `--launch` → role → bot → default. `trustedRoots`/`trust` control per-launch native trust without global CLI state; tool permissions stay separate.
- **Context subjects** — `repo`/`bot`/`team`/`role` share `AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/` (Bot accepts `memory.local.md`). Prompts follow `session → bot → repo → team → role`; skills resolve `cwd < repo < bot < team < role`, tools likewise excluding `cwd/tools`; roles auto-discover tools, teams select entries, `*.local.*` overrides shared, duplicates fail, `ro` blocks `rw`. Check `<available_tools>` via `bots resolve`; runs use the caller directory (`--cwd` overrides), writes stay in the owning repository, and `bots memory` allows only `*.local.*`.
- **Managed commands** — `bots exec [--wait] -- <cmd...>` runs in background with logs and metadata in `runtime/jobs/`. `hc` jobs use `kind=job` and `--rm`, notifying the local owner with `[JOB]`; `--wait` relays exit codes. Manage via `bots exec ls`/`log`/`stop`.
- **Board** — `bots run`/`bots team run` provide `bots` and `bots-cli`; owners and bound Workers also get `board` and `board-cli`. Collaboration uses the running Board API or offline `.herdr-bots/runtime/board/board.db`; `--no-board`, `board: false` or `BOTS_NO_BOARD=1` skips discovery/connection only; verify uncertain writes first. Start via `board --bg` or `board start --api-only` for HTTP/SSE alone.
- **Dispatch** — Owners run `board task run <bot>` or `board task team <team>`; Workers report via `board reply`; `board close` reclaims accepted terminals.
- **Task page** — `board web` opens Task Feed; `board tui` opens the inbox. `#task=<id>` shows Timeline and expandable Markdown; each post accepts up to six files (5 MiB each, 8 MiB total).
- **Handlers** — `board task handlers --json` groups `taskHandler` declarations by workspace, `defaultWorkspace` first. Select a Handler explicitly, including `router`; use `--workspace` to disambiguate. Borrow with `--cwd`, retained for follow-ups and retries; create/handoff reuse residents by name, source and cwd, with `--target-terminal-id` or `--start-new`. Agents see own Tasks; `board task ls --all` shows all.
- **Event Flow** shows [verified steps](skills/herdr-bots/references/adapters.md) for this Task; workspace tabs offer `文件` previews with SSE and ETag caching, launch checks and Team runs.
- **Artifacts and protocol** — Asks and Artifacts carry `assetScope` and a `scope` label; Task `revision` increments each change. `board artifact add/ls/rm --task-id <id>`/`--no-task` share Ask binding, context and stale rules; `link/unlink <id>` and `board task create --artifact <id>` reference visible artifacts without changing ownership or copying tokens. Removing a referenced artifact returns 409 with counts. Board announces `protocolMajor: 2` and `scoped-assets`; older servers prompt upgrade and restart.
- **Resident Owners** get current Task events directly. On idle `[TASK_DIGEST]`, run `board task use <id>` to select a Task and read unread events; inspect with `board task use`; for a standalone Ask use `board task use --clear` or keep selection with `board ask --no-task`. Digest or another Task's delivery makes it stale; reselect or override once with `--task-id <id>`.
- **Decisions** — Use `board ask` with `--field` or `--spec` for user choices, approvals and confirmations. Per-task Owners and running bound Workers in this epoch inherit `$BOTS_TASK_ID`; Timeline and inbox share one answer sent to the asker by default. `查看任务` opens the linked Task.
- **Owner updates** — On assignment or `[TASK_FOLLOWUP]`, use `board task reply --task-id <id> --message "<update>"` for progress (status unchanged) and `--result` for milestone or final delivery; Owners escalate with `--blocked`. Only current Owners hand off, advancing `ownerEpoch` (running Workers need `--force`).
- **Receipts** — Add `--ack <eventId>` per `event_id`; defaults cover deliveries confirmed before this turn. Reading or dispatch leaves events pending; each prompts one reminder after 9 s idle; check `ownerTasks` at `/api/liveness`.
- **Anti-stall** — While the Board runs, idle delegates with an empty waiting set get `[HARNESS_NUDGE]`, then owners get `[STALLED]`; early exits trigger `[CRASHED]` and idle runs `[RUN_STALLED]`. Foreground Board restores labels on exit, SIGINT or SIGTERM.
- **Delivery** — `bots reply`, `bots send` and Board share a target FIFO. On `queued`, save the `id` and wait; Board resumes eligible deliveries on restart and batches same-Task messages. Confirm non-delivery before retrying `unknown`. Only `open` Asks count as pending; `delivering` entries and queue reasons appear under Archived or All.
- **Native boundaries** — Codex passes `--disable multi_agent`; Pi excludes native subagent tools; AGY's `PreToolUse` hook blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true` and writes carrying `ArtifactMetadata`.

## Workspace and optional global command

Existing workspaces resolve via `--home` or `-g/--global` (mutually exclusive), `$HERDR_BOTS_HOME`, then the nearest ancestor `.herdr-bots/`. The personal workspace lives at `~/.herdr-bots/`; ordinary projects skip it. Shared-bot writes there require a cwd inside it.

The optional private package provides only `bots`, with no dependencies or install hooks. Check `npm prefix -g`, back up conflicts and never use `--force`.

```sh
npm install -g --install-links ./.agents/skills/herdr-bots
bots --version
```

Remove with `npm uninstall -g herdr-bots`. [Upgrade](skills/herdr-bots/references/install-and-setup.md#upgrades) global copies separately.

`--install-links` copies the package; npm `-g` never selects a workspace. Plain sessions prepend `runtime/bin-core/` (only `bots`) to `PATH` and keep trusted `runtime/bin/bots`; task sessions prepend `runtime/bin/` with both commands; cross-checkout launches use `runtime/bin-alt/<hash>/`. Windows provides code-page-independent `bots.cmd` and `herdr-bots-launcher.ps1`; do not hand-write launchers.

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

[Choose the smallest team](skills/herdr-bots/references/choosing-a-team.md). Record `target`, `watcher` and `runId` from `--bg --async`; `--reply-to <target>` sets a report destination while keeping `owner`. Pure-delivery watchers use `--rm`; `delivery=blocked` needs operator action. After acceptance run `bots close <target...> [--tree]`. See [teams and delivery](skills/herdr-bots/references/teams.md).

## More Docs

- [Install and setup](skills/herdr-bots/references/install-and-setup.md)
- [Authoring bots](skills/herdr-bots/references/authoring-bots.md)
- [Teams and async handoff](skills/herdr-bots/references/teams.md)
- [Board and tasks](skills/herdr-bots/references/board.md)
- [Adapt a coding CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md)
- [Skill overview](skills/herdr-bots/SKILL.md) · [Glossary](GLOSSARY.md) · [ADRs](docs/adr/) · [`bots --skill` manual and paradigm](docs/PARADIGM.md)

## Development

Run `npm ci`, `npm run typecheck`, `npm run build`, `npm test` and `npm run check:bundle`.

`packages/cli` and `packages/board` use `packages/bots` independently. Run `npm run bots` or `npm run board` here. Offline tests use `@earendil-works/pi-ai`'s faux model in `test/support/pi-faux-*`. See [AGENTS.md](AGENTS.md) for artifact checks. [Benchmarks](.benchmark/README.md) · MIT.