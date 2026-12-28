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

One healthy board per host/port: discovery checks `runtime/board/server.json`, `hc`, then the port; workspaces share one page. Detached servers use hc name `bots-board` (`--no-parent --outlive-parent --no-notify --rm`); stopping never kills agent terminals. Explicit `start`/`--bg` persists; foreground interactive boards keep the host's non-board `kind` and restore labels on normal exit, SIGINT and SIGTERM, so child `bots reply` works and discovery is preserved. Top-level runs auto-start with `--internal-auto` (`--no-board`/`board: false` disables; `--board` forces). Auto boards wait `BOTS_BOARD_IDLE_GRACE_MS` (30000 ms) at zero `activeSessions` unless any workspace has a delivering Ask or `routing`/`working` Task, then shut down and clean `server.json`/locks. `/api/health`, `/api/items` and SSE `ready`/`lifecycle` expose `{ activeSessions, sessions, autoShutdown, idleGraceMs, shutdownAt, staleBuild, activeWork }` (sanitized leases); startup snapshots of `index.html`/`app.js`/`styles.css` yield `staleBuild` when assets or the backend module change.

`defaultWorkspace` starts as the host workspace; switch via sidebar, `POST /api/workspaces/default` or `board.defaultWorkspace`; manage registered directories via `GET /api/workspaces`, `POST /api/workspaces/{register,remove,default}` or the sidebar. Removal changes registration only — user files stay, stale entries remain removable, failures keep the previous boundary, and `~/.herdr-bots/` is used only when explicitly chosen.

## Navigation and workspace pages

- **Sidebar:** brand connection dot shows SSE state and offline/reconnect notices (delivering cards marked offline while SSE drops). Accordion: `任务` (Task Feed), `收件箱` (`待处理`/`投递异常`/`已归档`/`全部`), `制品`, `终端`, `工作区`; deep links, previews, replies and drawers remain. Only `终端` has `显示全部 hc 终端` and the global `hc` parent → child tree. Workspaces add (`+`), set-default and remove-stale.
- **Workspace page:** three same-width tabs — `Bots & Teams` (cards: name, `ro`/`rw`, `taskHandler`, summary, default CLI/preset, launch), `文件`, `Teams / Run` (that workspace's Team Run trees and standalone sessions). Headers/content align to a centered 1240px width; tab switches do not jump.
- **Files (`文件`):** rounded read-only tree + preview; single tree-header refresh; hover/context menu and preview-header `在此目录启动…` launch in that directory; lazy loading, caches, watch and path safety remain.

## Tasks, handlers and timeline

`bot.jsonc` may declare `"taskHandler": { "session": "resident" | "per-task", "capabilities": ["..."] }`; runtime and Schema share validation. The Board, publish selector, router and `bots task handlers --json` scan registered workspaces live, list `defaultWorkspace` first, distinguish same-name Handlers by workspace, and reject unowned or invalid declarations.

`bots task ls|show|create|handlers|handoff|reply|done|followup [--json]` and the Board API share one store under `runtime/board/tasks/<id>/` (attachments in `files/`). A Task has at most one current Owner and any number of bound Workers; each handoff increments `ownerEpoch`. Without `--handler`, the default workspace `router` takes the task; an explicit Handler launches directly. Launches and handoffs pass `BOTS_TASK_ID`/`BOTS_TASK_DIR`. Follow-ups reach the current Owner; an offline Owner is relaunched with a Timeline event. Only the current Owner (`HC_TERMINAL_ID`), Board UI or human CLI may hand off; a running Worker rejects it unless `--force`/UI confirms, pruning stale bindings while old Workers keep reporting to their starter; Workers, old Owners and stale epochs fail without losing ownership. `bots ask --task-id <id>` shares one Ask between Timeline and inbox (either side answers, both sync, one delivery).

- **Task Feed (`任务`):** shortest-column masonry with tabs `全部`/`待审批`/`进行中`/`已完成`; `+ 发布任务` routes automatically or lists real Handlers grouped by default/other workspace and accepts Ctrl+V screenshots and uploads (≤5 MiB each, ≤6 files). The centered detail modal shows image-left/Timeline-right or one column for text-only tasks.
- **Timeline:** resident Owners show only this task's events, clean replies and inline Asks — never shared terminal output. `per-task` Owners and bound Workers stream live over SSE while running, then collapse to the conclusion; a `bots team run ... --task-id` occupies one top-level leader floor; participant names open terminal drawers.

## Liveness and anti-stall

State persists in `bots.inbox_seq`, `bots.progress_seq`, `bots.nudged_seq`, `bots.stalled_seq`, `bots.state`, `bots.run_stalled_sig` so restarts resume without duplicates. `CreateBoardServerOptions` accepts `livenessEnabled` (true), `livenessIdleDebounceMs` (5000) and `livenessCheckIntervalMs` (1000); timers `unref()` and clear on `stop()`. `GET /api/liveness` reports diagnostics; `--no-board`/`board: false` disables centralized monitoring while `reply`/`send`/`close`/`exec` keep working; delivery failures record once.

- Eligible local `kind=agent` nodes have a local `owner` or `reply_to`, unresolved `inbox_seq > progress_seq`, and stable `idle`/`done` status. They act only when the waiting set is empty: no live child agent they own, no live `kind=job` with their `owner`, no live local terminal whose `labels.reply_to` names them, and no open ask with `replyTo` naming them.
- One idle window sends `[HARNESS_NUDGE] scope=<scope> | ...` (`bots.nudged_seq`); another window with `stalled_seq < inbox_seq` sends `[STALLED] scope=<scope> target=<address> | ...` to `owner` (else `reply_to`). Unresolved `finished`/`error` immediately sends `[CRASHED] scope=<scope> target=<address> exit=<exitCode|reason> | ...` to the owner. A `labels.run` group with two or more idle delegated members and no running job/open ask sends one deduplicated `[RUN_STALLED] run=<runId> | ...` to the leader or its `owner`.

## Ask, TUI and CLI fallback

Direct user-facing sessions use `bots ask` (`--field name:type:label[:opts][:required][:default=value]`, `--spec`, `--file`) and await `[BOARD_REPLY]`; children escalate `[BLOCKED]` to `labels.owner`. Task Owners bind an inline Ask with `--task-id <id>`; non-owners, Workers and stale epochs are rejected. `bots inbox` opens the packaged terminal TUI (`kind=board-link` holds its lease) or works offline; `bots inbox ls/show/reply` share validation, atomic storage and `hc send` delivery (`--no-send` saves only); blocked/exited targets mark `delivery_failed`.

## Web UI

Source `src/board-ui/` follows FSD and builds offline into `scripts/assets/board/` without runtime dependencies or CDN.

### Files and quick launch

`文件` lazily browses roots (`GET /api/fs/tree`; dirs first, heavy/hidden/symlink labels, truncated notice) and previews `GET /api/fs/file` (2 MiB text, 32 MiB images). Expanded dirs declare lease-bound `POST /api/fs/watch` sets (`clientId`,`home`,`paths`) over SSE `ready`/`fs`: ~200 ms batches, >32 dirs fold to `overflow`, `watchState` shows `watched`/`unwatched-heavy`/`cap-reached`/`unsupported` with tree-header refresh, SSE close releases refs. Per-home memory SWR honors `ETag`/304; `localStorage` keeps only expanded paths and last workspace; previews use a 15-entry LRU with hot reload. `VisibleTreeRow` virtualizes >80 rows preserving scroll/selection; `↑↓→←`/`Enter`/`Shift+F10`/`ContextMenu`/`Esc` match right-click menus. `快捷启动` is a two-column target-card modal (Bot/Team segment, `ro`/`rw`, cwd worktree quick-switch and subdirectory picker, optional `--task`, collapsed `mode`/`launch`/`--task-id`/`--scope`/`--name`) with live resolve preflight (`cli · preset/model · mode · trust`) fencing stale responses and toggling terminal launch vs async dispatch. Launch keeps view/workspace and opens `TerminalDrawer` interactively; offline tests cover the packaged bundle (`test/board-fs-offline-ui.test.ts`).

### Inbox, terminals and attention

- **Inbox:** views, workspace filter, triage (`j`/`k`), focus forms, delivery receipts, safe Markdown, `#item=<id>` and attachment previews. The connection-badge popover lists leases; a live lease jumps to `运行终端` in `hc tree` and opens its `TerminalDrawer`. Delivering cards mark `看板离线 · 重连中` while SSE drops and clear after reconnect.
- **Terminals:** `hc tree` with collapsible finished history and `状态列`/`Team / Run` views; infrastructure terminals stay hidden; `批量管理` adds checkboxes, disables remote (`/`) and board items and reports per-item results. The drawer offers `hc connect` streams with observe fallback, copy, `Esc` isolation, interrupt and guarded `kill`/`rm`; transcripts render Pi session JSONL summaries from `runtime/sessions/` with allowlisted Markdown.
- **Attention:** accents mark pending asks, `delivery_failed`, blocked and `isError`; a `看板已更新，需重启` badge shows when `lifecycle.staleBuild` is true. SSE frames carry `reason: "reset" | "update"`; `requestedAt` fencing drops stale responses overwriting edits.

## Security, native boundaries and artifacts

Browser auth exchanges `?token=` for an `HttpOnly; SameSite=Strict` cookie and strips the query while keeping `#item=<id>`. All `/api/*` except `GET /api/health` require cookie/Bearer auth; mutations verify `Origin`/`Sec-Fetch-Site` (allowing `publicUrl`). Terminal endpoints reject remote addresses, board/link targets and non-live interrupts; `POST /api/terminals/send` validates IDs and non-empty text up to 8192 chars without a shell. `POST /api/terminals/batch-clean` accepts 1–100 selected local `ids` (remote 400), removes finished, kills live and waits before `rm`, blocks board terminals and selected live parents with unselected live descendants, processes children first, and uses `hc connect` RPCs or CLI fallback without retrying unknown outcomes. Transcript reads validate auth, read canonical `.jsonl` under registered workspace `runtime/sessions/`, skip system messages, bound reads (8 MiB) and fall back to `available: false`. File previews enforce card whitelist, canonical realpath, 2 MiB text and 32 MiB image caps (413); `raw=1` streams with auth, `nosniff`, `no-store` and sandbox CSP (`default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; sandbox`) so SVG cannot run scripts. `GET /api/health` is an unauthenticated read-only probe exposing the sanitized `sessions` summary; restrict `host` exposure accordingly. Artifact APIs require auth plus mutation CSRF; all state stays inside `.herdr-bots/`.

Native tool boundaries keep scheduling, artifacts and asks inside `bots`: Codex always receives `--disable multi_agent`, Pi excludes native subagent tools, and AGY's `PreToolUse` hook blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true`, and `write_file`/`edit_file` carrying `ArtifactMetadata`, pointing to `bots ask`, `bots exec` and `bots artifact` while ordinary commands and writes keep their permissions.

Atomic metadata lives at `.herdr-bots/runtime/board/artifacts/<id>.json` (`0600`/`0700`); local sources keep canonical realpath, URLs are bookmarks, other schemes rejected; `--name <slug>` is an idempotency key and `rm` removes metadata only. Local artifacts serve zero-copy at `/a/<readToken>/...` with `Content-Security-Policy: sandbox allow-scripts allow-forms`, `nosniff`, `no-referrer`, `no-store`, bounded directory/text (256 KiB)/file (32 MiB) responses and realpath checks rejecting traversal/symlinks without leaking host paths. SSE emits `artifacts` frames; the `制品` view adds filters, delete, sandboxed iframe, lightbox, allowlisted Markdown, bookmarks, download, `#artifact=<id>` links and inline inbox previews.