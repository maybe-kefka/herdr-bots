# Board tasks, asks, files and terminals

Use `node .agents/skills/herdr-bots/scripts/board.mjs` for `board`; global installs expose only `bots` (`scripts/bots.mjs`). Plain sessions get `bots-cli` and `runtime/bin-core/`; Owners and bound Workers get `board-cli` and both commands in `runtime/bin/`; linked checkouts use `runtime/bin-alt/<hash>/`.

Collaboration uses the running Board API or offline `.herdr-bots/runtime/board/board.db` (SQLite WAL). `--no-board`, `board: false` or `BOTS_NO_BOARD=1` skips discovery and connection for collaboration only. Verify uncertain writes first.

## SQLite upgrade and recovery

1. Stop legacy writers (including offline clients) and the old Board. Back up `.herdr-bots/` before replacing the Skill. A live same-workspace PID in `server.json` blocks migration; stop the service, not remove the guard. Ordinary opens reject older or unknown-schema databases, damaged files and unmigrated legacy JSON without writing; an empty workspace initializes v3 directly.
2. In each workspace, run `board migrate --dry-run --json` (read-only on a consistent copy including WAL). `--home <dir>` selects a workspace on both. Check `database`, `from`/`to`, `sourceFingerprint`, `counts`, `scopeCounts`, `conflicts`, `orphans`, `skipped`, `warnings`, `estimatedChanges` and `backupDir` (empty on dry-run); resolve conflicts first. Run `board migrate --json`, optionally `--fingerprint <hash>` to abort on source change; conflicts block writes. One transaction transforms 0→1→2→3, verifies IDs, counts, foreign keys and integrity, and rolls back on failure. A v3 rerun verifies and resumes pending archival.
3. Check `imported` rows and `archived` files. Only verified JSON and stale locks move to `backupDir` (`legacy-json-backup-<timestamp>-<uuid>/`) after commit. Keep skipped originals and orphans. Repair from copies and rerun; interrupted archival resumes next run. Attachments in `tasks/<id>/files/`, config, logs and `.jsonl` sessions stay on disk.
4. Compare Task IDs (`board task ls --all`), inbox, artifacts and attachments with the backup. Restart the updated Board with the same settings, check `board status --json`, refresh the browser and start fresh sessions.

For rollback, stop writers, preserve WAL files, restore the matching backup and version in isolation, reconciling newer writes before reconnecting.

## Start, configure and lifecycle

```sh
board start             # foreground (also bare board)
board --bg              # detached
board start --api-only  # HTTP/SSE without the Web UI
board web               # open or print the Web link
board tui               # attach the TUI
board status --json
board stop --json
```

Set `board.host` (also `iface:<name>`), `port`, `publicUrl` and `defaultWorkspace`. CLI flags override `BOTS_BOARD_HOST`/`PORT`/`PUBLIC_URL`, then config, `127.0.0.1:4317`; `BOTS_BOARD_NO_OPEN=1` prints the URL. Change `defaultWorkspace` via sidebar or `POST /api/workspaces/default`.

Explicit starts persist; foreground exit/SIGINT/SIGTERM restores labels. HTTP/SSE works without static files. `/api/health` and SSE `ready` report `protocolMajor: 2` and `capabilities` including `scoped-assets`. CLI, TUI, headless and Web clients require both and prompt an upgrade and restart (`board stop`, `board`) before incompatible requests.

With [approval](../SKILL.md#3-workspace-and-verification), use `board setup --home . --with-supervisor --with-router` or `board init supervisor --template supervisor --home .`.

## Navigation and workspace pages

Under `工作区`, open `Bots & Teams`, `文件` and `Teams / Run`. Choose `在此目录启动…` from the tree or preview.

## Tasks, handlers and timeline

1. `board task handlers --json` or `GET /api/task-handlers` lists `workspaces[]`, `defaultWorkspace` first. Check `issues`, `ownHandlers` (local `taskHandler`) and `defaultFallbackHandlers`.
2. `board task create --title "..." --handler <name> [--workspace <dir>] [--cwd <dir>]` starts in `working`. Name even `router` explicitly. Resolve ambiguity with `--workspace`. Agents see their Tasks by default. `board task ls --all` lists all Owners; `--status` filters.
3. Humans or the current Owner borrow with `board task handoff <handler> --task-id <id> --workspace <defaultWorkspace> --cwd <targetWorkspace>`, incrementing `ownerEpoch`; confirm archiving running Workers via `--force` or UI. Choose an existing directory in original, target or registered workspaces outside Bot, Team and runtime dirs; without `--cwd`, only Tasks at the outgoing workspace root move, while follow-ups and retries retain cwd. Reuse residents by name, source and cwd (including borrowed), pick one with `--target-terminal-id <id>` or `--start-new`; invalid selections fail before launch. Per-task Handlers get dedicated terminals; cross-workspace sessions use `borrowed/`.

Filter Task Feed by status. Open `#task=<id>` for files, diagnostics, retry, transfer or close.

Paste, drop or pick up to six nonempty PNG/JPEG/WebP/GIF, text, Markdown, JSON or PDF files per post (5 MiB each, 8 MiB total); follow-ups reopen closed Tasks.

`POST /api/tasks/:id/followup` takes `message`, `attachments` (`{name,mime,data}` with base64 data) or both; `[TASK_FOLLOWUP]` includes file names and paths, and only confirmed offline Owners restart.

### Delivery and restart

`bots send`, `bots reply` and Board share a FIFO per target. On `queued`, keep the `id` and wait through busy periods or drafts; check `board task show --task-id <id>`. Board commits raw events and state together in `delivery_queue`, resuming valid queued work on restart without a ten-minute cutoff. For `unknown`, verify non-delivery before retrying; never replay a batch or assume external CLI tool calls resume.

Before sending, Board rechecks target, epoch, closure, selection and receipts, discarding stale entries. Consecutive follow-ups retain event IDs and attachments; repeated nudges collapse to the latest. An active Task’s `[BATCH]` preserves each Ask reply, follow-up and Worker report in order with its original header, confirming each segment in one transaction.

### Execution steps

Task descriptions, messages, reports and conclusions use safe Markdown. Over three lines, choose `展开全文` or `收起`.

Event Flow shows verified [steps](adapters.md) for resident and per-task Owners and bound Workers (one leader per Team). Live rows show two recent steps and active tools or `工作中…`; expand folded history. After launch grace, Board archives Workers confirmed gone and keeps trace pointers. Click an avatar, name or terminal ID for the cross-Task drawer (`GET /api/terminals/transcript?id=<terminal>`); Event Flow adds `taskId` and `roleId`, limiting resident steps to verified Task envelopes.

### Owner updates

On `[TASK_DIGEST]`, resident Owners use `board task use <id>` to select a Task and read events (`--json` supported), inspect with `board task use` or reset with `board task use --clear`. Selection covers show, reply, handoff, done, Ask and dispatch; cross-Task delivery or a digest makes it stale, so reselect or pass `--task-id <id>` once. Handoff or completion clears matching selections; reselect reopened Tasks.

Current events arrive directly. For resident Owners, other Tasks keep bodies in their Timelines. Idle Owners with no jobs or deliveries receive one digest per batch (IDs, titles, counts, types); reminders wait for selection and reading leaves events pending.

Use `board task reply --task-id <id> --message "<update>"` for progress (status unchanged), `--result` for milestone or final delivery, `--blocked` to escalate; `POST /api/tasks/:id/reply` requires the current Owner and one outcome. Workers report blockers to their starter; Owner escalations and open Asks in this epoch await user input.

All three accept repeated or comma-separated `--ack <eventId>` (API `ackEventIds`, nonempty array). Use `event_id` from assignments, follow-ups, Worker reports or reminders and `resume_event_id` on restart. Malformed IDs fail. By default replies and Owner Asks cover deliveries confirmed before this turn.

Only current Owners bind Workers via `board task run <bot> --task-id <id>` or `board task team <team> --task-id <id>` (leader only). Workers use `board reply --result "<evidence>"` or `board reply --blocked "<reason>"` to their original starter even after transfer. Reclaim via `board close <target>`. Close Tasks separately via `board task done --task-id <id>`.

## Liveness and anti-stall

Assignment, handoff, resumption, follow-ups and current Worker results/blockers stay pending across dispatch; handoff resets the epoch and closing clears all.

After 9 s idle/done, a live local Owner gets at most one `[HARNESS_NUDGE]` per event; jobs and deliveries defer it. `GET /api/liveness` shows `ownerIdleDebounceMs` and `ownerTasks` by event (taskId, epoch, eventId, target, reason, state, optional since/error), and claims survive restart.

`CreateBoardServerOptions` defaults to `livenessEnabled`, `livenessCheckIntervalMs` 1000 and 5000 ms delegate debounce. Setting `livenessIdleDebounceMs` overrides both windows. Timers `unref()` and clear on stop. Digests and reminders require a running Board.

Local delegates with `bots.inbox_seq` above `bots.progress_seq` wait on agents, `kind=job`, open Asks, pending delivery and `reply_to` pipelines. An empty waiting set and stable idle trigger a nudge (`bots.nudged_seq`), then `[STALLED]` to the owner (`bots.stalled_seq`). Early exits trigger `[CRASHED]`, idle runs `[RUN_STALLED]`. Labels including `bots.state` and `bots.run_stalled_sig` survive restarts.

## Ask, TUI and CLI fallback

For decisions and approvals, send `board ask`; share the URL when available or the Ask ID offline. Per-task Owners and running bound Workers in this epoch inherit `$BOTS_TASK_ID`; resident Owners use the selection, `board ask --task-id <id>` or `board ask --no-task`; other delegates escalate to their starter. Inbox and Timeline share one answer, `查看任务` opens `#task=<id>`, and `[BOARD_REPLY]` defaults to the asker. Worker reports use `[RESULT]` or `[BLOCKED]`.

Repeat `--field` for `text | textarea | select | multiselect | boolean` or use `--spec`, e.g. `board ask --title "Checks" --field "checks:multiselect:Checks:lint,tests:required"`.

`board inbox` opens the lightweight packaged inbox TUI with a status bar and OSC 8 links online or offline; `board inbox ls/show/reply` works in scripts and `--no-send` only saves. Asks carry `assetScope` (`workspace`/`task`) and `scope`: Task Asks cover own and Workspace artifacts; Workspace Asks cover Workspace artifacts.

## Web UI

For cross-origin access, run `board start --allow-origin <origin>` with the exact UI origin. Set `window.__HERDR_BOARD__ = { apiBase, token }` before loading; HTTP/SSE use `Authorization: Bearer <token>`.

### Files and quick launch

`文件` uses `GET /api/fs/tree` and `GET /api/fs/file` (2 MiB text, 32 MiB images); `POST /api/fs/watch` leases expanded dirs over SSE; `localStorage` saves expansions, `VisibleTreeRow` virtualizes lists, `ContextMenu` offers shortcuts. Refresh on `overflow`, `unwatched-heavy`, `cap-reached` or `unsupported`; ETag/304 revalidates caches. `快捷启动` previews launch settings before opening `TerminalDrawer`; see `test/board-fs-offline-ui.test.ts`.

### Inbox, terminals and attention

- **Inbox** — Only `open` counts under 待处理; find answered `delivering` cards in 已归档 or 全部, and check `#item=<id>` or Timeline for the target and queue reason. A `working` target receives the answer when idle. `看板离线 · 重连中` signals lost SSE; `delivery_failed` appears under 投递异常.
- **Terminals** — `hc tree` groups history by status or Team / Run; `批量管理` excludes remote and Board targets. TUIs accept clicks and wheels, Shift-drag selects text and shells scroll history. Use interrupt, guarded `kill`/`rm` or [session summaries](#execution-steps).
- **Attention** — When `lifecycle.staleBuild` triggers `看板已更新，需重启`, plan an [upgrade](install-and-setup.md#upgrades) with the service owner.

## Security, native boundaries and artifacts

Same-origin setup exchanges `?token=` for an `HttpOnly; SameSite=Strict` cookie, strips the query and preserves `#item=<id>`. All `/api/*` except read-only `GET /api/health` require cookie/Bearer auth; mutations check `Origin`/`Sec-Fetch-Site`, and `host` stays restricted. Terminal endpoints reject remote, Board and non-live targets; `/api/terminals/send` caps text at 8192 chars without a shell; `POST /api/terminals/batch-clean` takes 1–100 local IDs children first, protects Board and live parents with unselected descendants, never retrying unknown outcomes. [Session adapters](adapters.md) verify canonical paths (up to 8 MiB); previews enforce whitelist, realpath and size limits, and `raw=1` uses auth, `nosniff`, `no-store` and sandbox CSP against SVG scripts.

Codex gets `--disable multi_agent`, Pi excludes subagent tools and AGY `PreToolUse` blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true` and writes carrying `ArtifactMetadata`. Register a preview with `board artifact add <path-or-url>` and attach it with `board ask --artifact <id>`.

`board.db` stores Artifact metadata. Asks and Artifacts carry `assetScope` (`workspace`/`task`) and a `scope` display label; Task `revision` increments on each change. `board artifact add/ls/rm` and `link`/`unlink` accept `--task-id <id>` or `--no-task` with the same binding, context and stale rules as `board ask`; `board task create --artifact <id>` links at creation. Nonempty `--name <slug>` is idempotent per scope; generated `id` isolates same names across Workspace and Task scopes. Referencing the Task's own or its Workspace's artifact changes no ownership and copies no token; another Task's private artifact is rejected. Removing a referenced artifact returns 409 with Task/Ask counts (`code: artifact_referenced`); unlink first, then `rm` removes metadata only. Local sources keep canonical realpath, HTTP(S) URLs are bookmarks, other schemes rejected. `/a/<readToken>/...` serves local files zero-copy with sandbox CSP (`allow-scripts allow-forms`), `nosniff`, `no-store`, bounded 256 KiB text/32 MiB file reads and realpath checks. SSE emits `artifacts` frames. `制品` offers filters, delete, sandboxed iframe, lightbox, allowlisted Markdown, bookmarks, download, `#artifact=<id>` links and inline inbox previews.