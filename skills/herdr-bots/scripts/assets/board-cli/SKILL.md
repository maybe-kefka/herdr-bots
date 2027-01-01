---
name: board-cli
description: Use board task for Handler selection, Owner decisions and Worker dispatch, board reply for Worker reports, board close for cleanup, board ask and board inbox for user decisions, and board artifact for previews.
---

# Work on a Board Task

Use `board <command> --help` for flags. Owners and bound Workers get both commands from `runtime/bin/` or `runtime/bin-alt/<hash>/` across checkouts. Use the supplied session identity and permissions. `BOTS_BOARD_URL` identifies an online service. Never put access tokens in task arguments. A Task ID alone grants no authority. Outside a session, run `node .agents/skills/herdr-bots/scripts/board.mjs` in place of `board`.

## Check the assignment

Confirm the workspace and get explicit consent before adding Handlers. Use `board setup --home . --with-supervisor --with-router` or `board init supervisor --template supervisor --home .` for one Handler in an existing workspace. Setup also accepts `--with-coordinator`. Project scripts and the optional global `bots` installation each need separate approval.

- Inspect `board task show --task-id <id> --json` for the current Owner, Timeline and file paths. Agents see their own Tasks by default. Use `board task ls --all` for all Owners.
- A `taskHandler` declares a `resident` or `per-task` session and capabilities. Check `board task handlers --json` for `workspaces[]`, `defaultWorkspace` first. Prefer the target's `ownHandlers`, then `defaultFallbackHandlers`.
- Create with `board task create --title "..." --handler <name> [--workspace <source>] [--cwd <target>]`. Select `router` explicitly for triage. Create and handoff reuse residents by Handler, source and cwd, including borrowed sessions. Use `--target-terminal-id <id>` for an exact match or `--start-new` for a fresh terminal.
- On `[TASK_DIGEST]`, resident Owners select each Task with `board task use <id>`. Read the unread events. Reading leaves responses pending. Inspect with `board task use`, reset with `board task use --clear`. A digest or cross-Task delivery makes the selection stale. Reselect or pass `--task-id <id>` for one call.

## As current Owner

1. On assignment or `[TASK_FOLLOWUP]`, use `board task reply --task-id <id> --message "<update>"` for progress requiring no answer. This preserves `working` or `waiting`. For milestone or final delivery use `--result`. Resolve Worker blockers or escalate with `--blocked`.
2. Add `--ack <eventId>` per addressed `event_id`, including Worker reports. The API accepts `ackEventIds`. Use `resume_event_id` on restart. By default, replies and Owner Asks cover deliveries confirmed before the turn.
3. Bind a Worker with `board task run <bot> --task-id <id>` or `board task team <team> --task-id <id>` (leader only). Verify scope, permissions and results. Dispatch leaves events pending. Reclaim accepted terminals with `board close <target>`.
4. Transfer with `board task handoff <handler> --task-id <id> --workspace <defaultWorkspace> --cwd <targetWorkspace>`. This increments `ownerEpoch` and requires `--force` to archive running Workers. Detach after handoff. Close an authorized Task with `board task done --task-id <id>`.

## As a bound Worker

Check `BOTS_TASK_ID` and `BOTS_TASK_DIR`. Report [RESULT] with `board reply --result "<scope, evidence and limits>"` or [BLOCKED] with `board reply --blocked "<reason>"` to the original starter even after handoff. Leave Task updates, dispatch, transfer and completion to the current Owner.

## Handle queued messages

Board shares a FIFO per target with plain orchestration sessions. Use `board reply` for bound reports. For `queued`, keep the `id` and wait. Timeline entries can precede delivery. Board resumes eligible queued records on restart. For `unknown`, check the terminal and Timeline and confirm non-delivery before retrying. Never replay a batch.

Owners read each `[BATCH]` segment in order. Same-Task follow-ups retain event IDs and attachments. An Ask answer, follow-up and Worker report can arrive together. Handle each header and acknowledge each addressed event. Resident Owners get a `[TASK_DIGEST]` index for other Tasks. Recheck ownership after handoff or closure.

## Request decisions and share previews

For a choice, approval or confirmation, send `board ask` with `--field` or `--spec`. Per-task Owners and running bound Workers in the current epoch inherit `$BOTS_TASK_ID`. Resident Owners use the selection or `board ask --task-id <id>` once. For a standalone Ask clear the selection or use `board ask --no-task`. Wait for `[BOARD_REPLY]` before the dependent step. The answer goes to the asker by default.

```sh
board ask --title "Channel" --field "channel:select:Channel:stable,beta:required"
board ask --title "Checks" --field "checks:multiselect:Checks:lint,tests,build:required"
```

Fields support `text`, `textarea`, `select`, `multiselect` and `boolean`. Attach files with `--file`. Register a local report, preview folder or HTTP(S) link with `board artifact add <path-or-url> [--name <slug>]`. `--task-id <id>` and `--no-task` resolve scope with the same binding, context and stale rules as `board ask`; `board artifact ls/rm` accept the same flags. Names are unique per scope while each artifact gets a fresh `id`. Attach with `board ask --artifact <id>`, link or unlink on a Task with `board artifact link <id>` / `unlink <id>`, and link at creation with `board task create --artifact <id>`. Asks and Artifacts carry `assetScope` (`workspace`/`task`) and keep `scope` as a display label; Task `revision` increases on each change. A Task Ask references its own and its Workspace's artifacts; a Workspace Ask references Workspace artifacts. Removing a referenced artifact returns 409 with Task/Ask reference counts; unlink first, then `rm` removes metadata only.

## Recover a missed response

Commands use the running Board API or offline `.herdr-bots/runtime/board/board.db` (SQLite WAL). `--no-board`, `board: false` or `BOTS_NO_BOARD=1` skips discovery and connection for Board collaboration commands. Verify uncertain writes before retrying. Share the Ask URL or, offline, the Ask ID. Use `board inbox` (lightweight packaged inbox TUI with a status bar and OSC 8 links) or `board inbox ls/show/reply`. Only `open` Asks count as pending. For `delivering` check 已归档 or 全部 and the target status in the detail view or Timeline. `delivery_failed` appears under 投递异常.

Each host keeps one collaboration store (`storeHome`, `.herdr-bots/runtime/board/board.db`). `--store-home <dir>` selects the store for `board task`/`ask`/`inbox`/`artifact`/`migrate`; `--home`/`-g` keep caller workspace context; bound task sessions (`BOTS_TASK_DIR`) keep their startup store and reject a different `--store-home` (cross-host explicit stores are for standalone CLI). Registering or removing a workspace only changes host relationships: removed workspaces retain data, stay globally readable and reject target writes; read-only lists never create a store. Import another workspace's standalone library explicitly with `board migrate --dry-run --json --import-from <dir>` (repeatable) or `--manifest <file>` (`{"sources":[...],"fingerprint":"..."}`), then execute with `--fingerprint <hash>`; conflicts or active/in-flight writes block all sources with zero writes, and success archives sources under `.herdr-bots/runtime/board/import-archive/<timestamp>-<sourceId>/` with idempotent reruns. Full contract: `docs/agents/board-store-and-import.md`.

## Upgrade Board storage

For an approved upgrade, stop legacy writers and the old Board, back up `.herdr-bots/`, then update the Skill. Ordinary opens reject older or unknown-schema databases, damaged files and unmigrated legacy JSON without writing and point to the migration commands. In each workspace run `board migrate --dry-run --json` before `board migrate --json` (optionally `--fingerprint <sourceFingerprint>` from the preview). Check `from`/`to`, `counts`, `scopeCounts`, `conflicts`, `orphans`, `skipped`, `warnings`, `estimatedChanges` and `backupDir`; resolve conflicts first. One transaction verifies and commits; a v3 rerun only verifies and resumes archival. A live old Board blocks migration. Only verified JSON and stale locks move to `legacy-json-backup-<timestamp>-<uuid>/` after commit. Keep skipped originals and attachments in place. Reload the page and use fresh sessions for new rules.

## Inspect the running Board

Check `board status --json` before starting a service with `board web` or `board tui`. Coordinate upgrades before restarting a live Board. Clients require `protocolMajor: 2` and capability `scoped-assets`; older servers prompt an upgrade and restart (`board stop`, then `board`) before incompatible requests. Use `board start --api-only` for HTTP/SSE without Web assets. `查看任务` opens `#task=<id>`. Event Flow shows verified steps for this Task. Choose `展开全文` for longer text. The terminal drawer may span Tasks. In `文件`, refresh on SSE `overflow`. ETag validates cached content. Quick launch opens `TerminalDrawer`.

Check `ownerTasks` at `GET /api/liveness`. After 9 seconds idle, each pending event can trigger one `[HARNESS_NUDGE] task_id=<id> | event_id=<eventId>`. Jobs and pending deliveries defer reminders. For delegates, `[HARNESS_NUDGE]` precedes `[STALLED]` to the owner. Early exit triggers `[CRASHED]`, an idle run `[RUN_STALLED]`. `GET /api/items` adds `status`/`workspaceId`/`home`/`id`; `/api/artifacts` adds `workspaceId`/`home`/`taskId`; both take `limit` (1–200)/`cursor` and return `nextCursor`/`hasMore`. Background Board errors append to `<home>/.herdr-bots/runtime/board/board.log` (0600, 256 KiB rotation with one backup, redacted); startup failures include a recent log digest. Managed sessions share one delivery root per store, so Board and plain orchestration deliveries share one target FIFO.
