# Board: tasks, asks, files and terminals

Single-instance local Web UI plus terminal inbox TUI and CLI fallback. Needs Node.js 22.19+ and `hc`, zero extra runtime dependencies; state lives under `.herdr-bots/runtime/board/`.

## Start, configure and lifecycle

```sh
bots board            # foreground; default action start
bots board --bg       # start or reuse via hc run --bg
bots board web        # ensure/reuse; Web link (open on TTY)
bots board tui        # ensure/reuse; TUI (link without TTY)
bots board status --json
bots board stop --json
```

Options: `--home`, `-g/--global`, `--host`, `--port`, `--bg`, `--public-url`, `--json`. Top-level `board: { host, port, publicUrl, defaultWorkspace }` (`null` clears; `host` accepts `iface:<name>`); precedence CLI > `BOTS_BOARD_HOST`/`PORT`/`PUBLIC_URL` > workspace `board` > defaults `127.0.0.1:4317`. `web` opens the token link on a TTY (`BOTS_BOARD_NO_OPEN=1` disables); `tui` attaches the TUI or prints the link without a TTY. `start`/`status` text adds Web URL, default workspace, registered count, status and command hints; `--json` shape is unchanged and `resolve` stays read-only.

One healthy board per host/port (discovery: `runtime/board/server.json`, `hc`, port); workspaces share one page. Detached servers use hc name `bots-board` (`--no-parent --outlive-parent --no-notify --rm`); stop never kills agents. Explicit `start`/`--bg` persists; foreground boards keep host `kind` and restore labels on exit/SIGINT/SIGTERM. Top-level runs auto-start with `--internal-auto` (`--no-board`/`board: false` disables; `--board` forces), waiting `BOTS_BOARD_IDLE_GRACE_MS` (30000 ms) at zero `activeSessions` unless an Ask is delivering or a `working` Task exists. `/api/health`, `/api/items` and SSE `ready`/`lifecycle` expose sanitized leases and `staleBuild` when assets or backend modules change.

`defaultWorkspace` starts at the host workspace; switch via sidebar, `POST /api/workspaces/default` or config. Manage registered dirs via `GET /api/workspaces`, `POST /api/workspaces/{register,remove,default}` or sidebar; removal only unregisters, stale entries stay removable, failures keep the previous boundary, and `~/.herdr-bots/` is only used when explicit.

## Navigation and workspace pages

- **Sidebar:** brand connection dot shows SSE state and offline/reconnect notices (delivering cards marked offline while SSE drops). Accordion: `任务` (Task Feed), `收件箱` (`待处理`/`投递异常`/`已归档`/`全部`), `制品`, `终端`, `工作区`; deep links, previews, replies and drawers remain. Only `终端` has `显示全部 hc 终端` and the global `hc` parent → child tree. Workspaces add (`+`), set-default and remove-stale.
- **Workspace page:** three same-width tabs — `Bots & Teams` (cards: name, `ro`/`rw`, `taskHandler`, summary, default CLI/preset, launch), `文件`, `Teams / Run` (that workspace's Team Run trees and standalone sessions). Headers/content align to a centered 1240px width; tab switches do not jump.
- **Files (`文件`):** rounded read-only tree + preview; single tree-header refresh; hover/context menu and preview-header `在此目录启动…` launch in that directory; lazy loading, caches, watch and path safety remain.

## Tasks, handlers and timeline

1. **Discover.** `bots task handlers --json` and `GET /api/task-handlers` list every registered path in `workspaces[]`, even uninitialized ones. The first group is `defaultWorkspace`. Each group's `ownHandlers` come from local `bot.jsonc` declarations (`taskHandler` with session and capabilities). Other groups also list the default group's declarations as `defaultFallbackHandlers`. Check optional `issues` for scan errors.
2. **Create.** Use `bots task create --title "..." --handler <name> [--workspace <dir>] [--cwd <dir>]`. Select `router` explicitly for triage. Same-name Handlers require a source workspace. Tasks start in `working`. Humans see all tasks. Agents see active ownership by terminal or a resident match on Bot home, name and task cwd. `bots task ls --all` removes that filter. `--status` independently selects all, working, waiting or done.
3. **Hand off.** Prefer local capabilities. To borrow, run `bots task handoff <handler> --task-id <id> --workspace <defaultWorkspace> --cwd <targetWorkspace>`. Use an existing directory under the original, target or registered workspace, outside internal Bot, Team and runtime directories. Omitting `--cwd` keeps the task directory unless it equals the original workspace root, in which case it follows the Handler. Follow-ups and retries retain the result. A cwd different from the Handler root always gets a fresh terminal. Cross-workspace Bot sessions are isolated under `borrowed/`.

CLI and Board share `runtime/board/tasks/<id>/`. Only the current Owner terminal or a human may hand off. Handoff advances `ownerEpoch` and requires `--force` or UI confirmation to archive running Workers. Follow-ups wait for busy Owners and drafts. For `queued` events, check the `id` in `bots task show --task-id <id>`. Only confirmed `missing` or `exited` allows recovery. For `unknown`, verify non-delivery before retrying.

- **Task Feed (`任务`):** shortest-column masonry with tabs `全部`/`待审批`/`进行中`/`已完成`; `+ 发布任务` restores the last valid selection or picks the first available Handler by workspace. Submission requires a selection. It accepts Ctrl+V screenshots and uploads (≤5 MiB each, ≤6 files). The centered detail modal shows image-left/Timeline-right or one column for text-only tasks.
- **Timeline:** resident Owners show only this task's events, clean replies and inline Asks — never shared terminal output. `per-task` Owners and bound Workers stream live over SSE while running, then collapse to the conclusion; a `bots team run ... --task-id` occupies one top-level leader floor; participant names open terminal drawers.

## Liveness and anti-stall

State persists in `bots.inbox_seq`, `bots.progress_seq`, `bots.nudged_seq`, `bots.stalled_seq`, `bots.state`, `bots.run_stalled_sig` so restarts resume without duplicates. `CreateBoardServerOptions` accepts `livenessEnabled` (true), `livenessIdleDebounceMs` (5000), `livenessCheckIntervalMs` (1000); timers `unref()` and clear on stop. `GET /api/liveness` reports diagnostics; `--no-board`/`board: false` disables central monitoring while `reply`/`send`/`close`/`exec` work; failures record once.

- Local `kind=agent` nodes with local `owner`/`reply_to`, unresolved `inbox_seq > progress_seq` and stable `idle`/`done` act only with an empty waiting set. It includes owned agents and `kind=job` children, incoming `reply_to` pipelines, open Asks and pending `reply`/`send` deliveries.
- One idle window sends `[HARNESS_NUDGE] scope=<scope> | ...` (`bots.nudged_seq`); another window with `stalled_seq < inbox_seq` sends `[STALLED] scope=<scope> target=<address> | ...` to `owner` (else `reply_to`). Unresolved `finished`/`error` immediately sends `[CRASHED] scope=<scope> target=<address> exit=<exitCode|reason> | ...` to the owner. A `labels.run` group with two or more idle delegated members and no pending delivery, running job or open Ask sends one deduplicated `[RUN_STALLED] run=<runId> | ...` to the leader or its `owner`.

## Ask, TUI and CLI fallback

Use `bots ask` for decisions (`--field name:type:label[:opts][:required][:default=value]`, `--spec`, `--file`). Share the URL in direct sessions. For per-task Owners and running bound Workers in the current epoch, it inherits `$BOTS_TASK_ID`. Resident Owners select `--task-id <id>` for task operations, including `bots ask --task-id <id>`. Their profile keeps `taskId` null. Other delegates escalate to their starter. Stale or inactive Workers, former Owners, unauthorized callers and humans cannot create task Asks. Inbox and Timeline share one answer. By default `[BOARD_REPLY]` goes to the asker. Workers still report `[RESULT]` or `[BLOCKED]` to their starter.

`bots inbox` opens the terminal TUI (`kind=board-link` holds its lease). Board and offline `bots inbox ls/show/reply` share validation, storage and a single delivery claim. `--no-send` only saves. Busy or draft waits keep the Ask `delivering` with unchanged attempts. Blocked or exited targets mark `delivery_failed`.

## Web UI

Source `src/board-ui/` follows FSD and builds offline into `scripts/assets/board/` without runtime dependencies or CDN.

### Files and quick launch

`文件` lazily browses roots (`GET /api/fs/tree`) and previews (`GET /api/fs/file`, 2 MiB text/32 MiB images). Expanded dirs declare lease-bound `POST /api/fs/watch` sets over SSE `ready`/`fs` (~200 ms batches, >32 dirs fold to `overflow`, `watchState` shows `watched`/`unwatched-heavy`/`cap-reached`/`unsupported`, SSE close releases refs). Per-home memory SWR honors `ETag`/304; `localStorage` keeps expanded paths and last workspace; previews use a 15-entry LRU. `VisibleTreeRow` virtualizes >80 rows; `ContextMenu` and keyboard shortcuts match context menus. `快捷启动` is a two-column target modal (Bot/Team, mode, cwd worktree picker, optional `--task`, `mode`/`launch`/`--task-id`/`--scope`/`--name`) with live resolve preflight and terminal/async submit; launch opens `TerminalDrawer`; offline tests cover `test/board-fs-offline-ui.test.ts`.

### Inbox, terminals and attention

- **Inbox:** views, workspace filter, triage (`j`/`k`), focus forms, delivery receipts, safe Markdown, `#item=<id>` and attachment previews. The connection-badge popover lists leases; a live lease jumps to `运行终端` in `hc tree` and opens its `TerminalDrawer`. Delivering cards mark `看板离线 · 重连中` while SSE drops and clear after reconnect.
- **Terminals:** `hc tree` with collapsible finished history and `状态列`/`Team / Run` views; infrastructure terminals stay hidden; `批量管理` adds checkboxes, disables remote (`/`) and board items and reports per-item results. The drawer offers `hc connect` streams with observe fallback, copy, `Esc` isolation, interrupt and guarded `kill`/`rm`; transcripts render Pi session JSONL summaries from `runtime/sessions/` with allowlisted Markdown.
- **Attention:** accents mark pending asks, `delivery_failed`, blocked and `isError`; a `看板已更新，需重启` badge shows when `lifecycle.staleBuild` is true. SSE frames carry `reason: "reset" | "update"`; `requestedAt` fencing drops stale responses overwriting edits.

## Security, native boundaries and artifacts

Auth exchanges `?token=` for an `HttpOnly; SameSite=Strict` cookie and strips the query while keeping `#item=<id>`. All `/api/*` except `GET /api/health` require cookie/Bearer auth; mutations verify `Origin`/`Sec-Fetch-Site`. Terminal endpoints reject remote addresses, board/link targets and non-live interrupts; `/api/terminals/send` caps text at 8192 chars without a shell. `POST /api/terminals/batch-clean` handles 1–100 selected local ids (children first), protects board terminals and selected live parents with unselected descendants, and never retries unknown outcomes. Transcripts read canonical `.jsonl` under registered workspaces (8 MiB cap). File previews enforce whitelist, realpath, 2 MiB/32 MiB caps; `raw=1` uses auth, `nosniff`, `no-store` and sandbox CSP so SVG cannot run scripts. `/api/health` is an unauthenticated read-only probe; restrict `host` accordingly. Artifact APIs require auth + CSRF; state stays inside `.herdr-bots/`.

Native tool boundaries keep scheduling, artifacts and asks inside `bots`: Codex always receives `--disable multi_agent`, Pi excludes native subagent tools, and AGY's `PreToolUse` hook blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true`, and `write_file`/`edit_file` carrying `ArtifactMetadata`, pointing to `bots ask`, `bots exec` and `bots artifact` while ordinary commands and writes keep their permissions.

Atomic metadata lives at `.herdr-bots/runtime/board/artifacts/<id>.json` (`0600`/`0700`); local sources keep canonical realpath, URLs are bookmarks, other schemes rejected; `--name <slug>` is an idempotency key and `rm` removes metadata only. Local artifacts serve zero-copy at `/a/<readToken>/...` with `Content-Security-Policy: sandbox allow-scripts allow-forms`, `nosniff`, `no-referrer`, `no-store`, bounded directory/text (256 KiB)/file (32 MiB) responses and realpath checks rejecting traversal/symlinks without leaking host paths. SSE emits `artifacts` frames; the `制品` view adds filters, delete, sandboxed iframe, lightbox, allowlisted Markdown, bookmarks, download, `#artifact=<id>` links and inline inbox previews.