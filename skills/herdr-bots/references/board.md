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

Set `board.host` (also `iface:<name>`), `port`, `publicUrl` and `defaultWorkspace`. CLI flags override `BOTS_BOARD_HOST`/`PORT`/`PUBLIC_URL`, then config, then `127.0.0.1:4317`. Use `BOTS_BOARD_NO_OPEN=1` to print the Web URL. Workspaces share one Board per host/port. Change the host workspace default via sidebar or `POST /api/workspaces/default`. Removing a workspace only unregisters it.

Explicit starts persist. Foreground exit/SIGINT/SIGTERM restores host labels. Detached `bots-board` uses `--no-parent --outlive-parent --no-notify --rm`. Auto boards (`--internal-auto`) stop after `BOTS_BOARD_IDLE_GRACE_MS` (30000 ms) without leases, delivering Asks or working Tasks. See `/api/health` for `staleBuild` and leases.

**Upgrade the Board first.** Restart with the updated package and reload the page before using `--message`. An older Board can interpret it as a result. Setup preserves existing Supervisor instructions. Merge template updates and start new sessions to load changed rules.

## Navigation and workspace pages

The sidebar links `任务`, `收件箱`, `制品`, `终端` and `工作区`. Use `显示全部 hc 终端` in `终端` for the global `hc` tree. Manage registered directories via the sidebar, `GET /api/workspaces` and `POST /api/workspaces/{register,remove,default}`. Workspace tabs show `Bots & Teams` launch cards, `文件` and local `Teams / Run` trees. Use `在此目录启动…` in the file tree or preview to launch there.

## Tasks, handlers and timeline

1. `bots task handlers --json` or `GET /api/task-handlers` lists `workspaces[]`, `defaultWorkspace` first. Check `issues`, local `taskHandler` entries in `ownHandlers`, then `defaultFallbackHandlers`.
2. `bots task create --title "..." --handler <name> [--workspace <dir>] [--cwd <dir>]` starts in `working`. Select even `router` explicitly. Specify the source workspace for ambiguous names. Agents see their Tasks by default. Use `bots task ls --all` for all Owners and `--status` to filter.
3. Humans or the current Owner can borrow with `bots task handoff <handler> --task-id <id> --workspace <defaultWorkspace> --cwd <targetWorkspace>`. Handoff increments `ownerEpoch`. Confirm archiving running Workers with `--force` or in the UI. Use an existing directory in the original, target or registered workspaces outside Bot, Team and runtime directories. Without `--cwd`, a Task at the outgoing workspace root moves to the new Handler root. Other Tasks keep their cwd. Follow-ups and retries retain it. A cwd different from the Handler root gets a fresh terminal. Cross-workspace Bot sessions use `borrowed/`.

In the Task Feed, filter by `全部`/`待审批`/`进行中`/`已完成`. Publishing restores the last valid Handler or selects the first available one. Check the selection before submitting. Open a Task Feed card or `#task=<id>`. Read the description, files and launch diagnostics above the Timeline. Retry failed starts, transfer or close from this page. Click images to zoom, Esc to close and `任务` to return.

Publish and follow up by pasting, dropping or picking files. Scroll the tags horizontally to preview or remove files. Each post accepts six nonempty PNG/JPEG/WebP/GIF, text, Markdown, JSON or PDF files up to 5 MiB each and 8 MiB total. Enter sends a follow-up, Shift+Enter adds a line. Sending reopens a closed Task.

`POST /api/tasks/:id/followup` accepts `message`, `attachments` (array of `{name,mime,data}` with base64 data), or both. Each message owns its files. `[TASK_FOLLOWUP]` includes names and paths. For `queued`, check the delivery `id` with `bots task show --task-id <id>`. Verify `unknown` before retrying. Only confirmed offline Owners restart.

### Execution steps

A `resident` Owner shares only Task events, messages, reports and Asks. Both `per-task` Owners and bound Workers show verified Pi steps, one leader row per Team. Live rows refresh incrementally and show two recent completed steps plus active tools. Expand history or a tool for details. Completion folds the process above the conclusion. Click an avatar, name or terminal ID for the interactive drawer.

Fresh background Pi runs for dedicated Owners and individual Workers isolate sessions under `task-runs/<UUID>`. Team roles keep separate directories. Existing sessions and explicit `--continue` retain prior directory rules. A Task transcript requires a matching first user message from the runner (`[TASK]` with `task_id` and `task_dir`). Missing steps or uncertain ownership (including repeated same-Bot runs in a shared directory) show `工作中…` while running.

### Owner updates

On assignment or follow-up, the current Owner of an open Task can send `bots task reply --task-id <id> --message "<update>"`. This adds `Owner 回复` and preserves `working` or `waiting`. For delivery use `--result` (working), for blockers `--blocked` (waiting). Choose one nonempty option. `POST /api/tasks/:id/reply` takes the Owner actor and one of `message`, `result`, `blocked`.

## Liveness and anti-stall

Each open Task tracks its latest assignment, handoff, resumption, user follow-up or Worker completion/blocker in this epoch. One subsequent Owner update, report, Ask, transfer or closure covers earlier events. Dispatch alone leaves a response pending.

A live local Owner continuously idle/done for 9 s receives at most one `[HARNESS_NUDGE] task_id=<id>` per trigger. Own jobs and incoming or outgoing deliveries defer it. Check `GET /api/liveness` for `ownerIdleDebounceMs` and `ownerTasks` (`taskId`, `epoch`, `eventId`, `target`, `reason`, `state`, optional `since` or `error`). The Board claims each event before sending. Even after restart, `unknown` may mean a missed reminder. Check terminal and Timeline and respond manually if needed. Only an explicit status mismatch resets the timer after a send attempt.

`CreateBoardServerOptions` defaults to `livenessEnabled`, `livenessCheckIntervalMs` 1000 and 5000 ms delegate debounce. Setting `livenessIdleDebounceMs` overrides both windows. Timers `unref()` and clear on stop. `--no-board` or `board: false` opts out.

Local delegates with `bots.inbox_seq` above `bots.progress_seq` wait on agents, `kind=job`, open Asks, pending delivery and `reply_to` pipelines. An empty waiting set and stable idle trigger a nudge (`bots.nudged_seq`), then `[STALLED]` to the owner (`bots.stalled_seq`). Early exits trigger `[CRASHED]`, idle runs `[RUN_STALLED]`. Labels including `bots.state` and `bots.run_stalled_sig` survive restarts.

## Ask, TUI and CLI fallback

Share the `bots ask` URL in direct sessions. Only per-task Owners and running bound Workers in the current epoch inherit `$BOTS_TASK_ID`. A resident Owner uses `bots ask --task-id <id>`. Other delegates escalate to their starter. Inbox and Timeline share one answer. By default `[BOARD_REPLY]` goes to the asker. Workers report `[RESULT]` or `[BLOCKED]` to their starter.

`bots inbox` opens the TUI (`kind=board-link` holds its lease). Offline `bots inbox ls/show/reply` shares storage and delivery claims. `--no-send` only saves. Busy targets or drafts keep Asks `delivering`. Blocked or exited targets cause `delivery_failed`.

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