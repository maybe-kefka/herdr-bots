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

**Upgrade the Board first.** Restart with the updated package and reload the page before using `--message` or `--ack`. Older versions may treat messages as results or ignore receipts. Setup preserves existing Supervisor instructions. Merge template updates and start new sessions to load changed rules.

## Navigation and workspace pages

The sidebar links `任务`, `收件箱`, `制品`, `终端` and `工作区`. Use `显示全部 hc 终端` in `终端` for the global `hc` tree. Manage registered directories via the sidebar, `GET /api/workspaces` and `POST /api/workspaces/{register,remove,default}`. Workspace tabs show `Bots & Teams` launch cards, `文件` and local `Teams / Run` trees. Use `在此目录启动…` in the file tree or preview to launch there.

## Tasks, handlers and timeline

1. `bots task handlers --json` or `GET /api/task-handlers` lists `workspaces[]`, `defaultWorkspace` first. Check `issues`, local `taskHandler` entries in `ownHandlers`, then `defaultFallbackHandlers`.
2. `bots task create --title "..." --handler <name> [--workspace <dir>] [--cwd <dir>]` starts in `working`. Select even `router` explicitly. Specify the source workspace for ambiguous names. Agents see their Tasks by default. Use `bots task ls --all` for all Owners and `--status` to filter.
3. Humans or the current Owner can borrow with `bots task handoff <handler> --task-id <id> --workspace <defaultWorkspace> --cwd <targetWorkspace>`. Handoff increments `ownerEpoch`. Confirm archiving running Workers with `--force` or in the UI. Use an existing directory in the original, target or registered workspaces outside Bot, Team and runtime directories. Without `--cwd`, a Task at the outgoing workspace root moves to the new Handler root. Other Tasks keep their cwd. Follow-ups and retries retain it. A cwd different from the Handler root gets a fresh terminal. Cross-workspace Bot sessions use `borrowed/`.

Filter the Task Feed by status. Check the preselected Handler before publishing. Open a card or `#task=<id>` for description, files, launch diagnostics, retry, transfer and close. Cards and headers distinguish offline, awaiting input, active Workers and Owner activity. A busy shared terminal needs evidence to attribute work to a Task. Scroll up for `回到底部` above the floating composer.

Publish and follow up by pasting, dropping or picking files. Scroll the tags horizontally to preview or remove files. Each post accepts six nonempty PNG/JPEG/WebP/GIF, text, Markdown, JSON or PDF files up to 5 MiB each and 8 MiB total. Enter sends a follow-up, Shift+Enter adds a line. Sending reopens a closed Task.

`POST /api/tasks/:id/followup` accepts `message`, `attachments` (array of `{name,mime,data}` with base64 data), or both. Each message owns its files. `[TASK_FOLLOWUP]` includes names and paths. For `queued`, check the delivery `id` with `bots task show --task-id <id>`. Verify `unknown` before retrying. Only confirmed offline Owners restart.

### Execution steps

Task descriptions, messages, reports and conclusions use safe Markdown. Over three lines, choose `展开全文` or `收起`.

Event Flow shows verified [steps](adapters.md) for resident and per-task Owners and bound Workers (one leader per Team). Live rows update incrementally with two recent steps and active tools, or `工作中…` if uncertain. Expand history or tools. Completion folds steps above the conclusion.

Click an avatar, name or terminal ID for the cross-Task drawer (`GET /api/terminals/transcript?id=<terminal>`). Event Flow adds `taskId` and `roleId`. Resident rows show only steps within verified Task envelopes. Unknown boundaries end attribution.

### Owner updates

On `[TASK_DIGEST]`, resident Owners select each Task with `bots task use <id>` to read new events (`--json` supported). Inspect with `bots task use`, reset with `bots task use --clear`. Selection covers show, reply, handoff, done, Ask and dispatch. Cross-Task delivery or a digest makes it stale. Reselect or pass `--task-id <id>` once. Successful handoff or completion clears the matching selection, even if stale. Read history stays intact. Select reopened Tasks again.

Current Task events arrive directly. Other Tasks retain assignments, follow-ups, Ask answers and Worker reports in their Timelines. Once idle with jobs and deliveries clear, the Owner gets one digest per batch with IDs, titles, counts and types. Individual reminders wait for selection. Reading leaves events pending.

Use `bots task reply --task-id <id> --message "<update>"` for progress needing no reply (status unchanged), `--result` for milestone or final delivery or `--blocked` to escalate. `POST /api/tasks/:id/reply` takes the current Owner and one nonempty outcome. Worker blockers go to the starter for resolution. User waiting covers Owner escalation and all open Asks in this epoch.

All three accept repeated or comma-separated `--ack <eventId>` (API `ackEventIds`, nonempty array). Use `event_id` from assignments, follow-ups, Worker reports or reminders and `resume_event_id` on restart. Malformed IDs fail. Only distinct pending matches count. By default replies and Owner Asks cover confirmed deliveries before this turn. See `bots --skill --all`.

## Liveness and anti-stall

Assignment, handoff, resumption, follow-ups and current Worker results/blockers stay pending across dispatch. Handoff resets the epoch. Closing clears all.

After 9 s idle/done a live local Owner gets at most one `[HARNESS_NUDGE]` per event. Jobs and pending deliveries defer it. `GET /api/liveness` shows `ownerIdleDebounceMs` and `ownerTasks` by event (taskId, epoch, eventId, target, reason, state, optional since/error). Claims survive restart. Only status mismatch releases a claim. Check terminal and Timeline for `unknown`.

`CreateBoardServerOptions` defaults to `livenessEnabled`, `livenessCheckIntervalMs` 1000 and 5000 ms delegate debounce. Setting `livenessIdleDebounceMs` overrides both windows. Timers `unref()` and clear on stop. `--no-board` or `board: false` opts out.

Local delegates with `bots.inbox_seq` above `bots.progress_seq` wait on agents, `kind=job`, open Asks, pending delivery and `reply_to` pipelines. An empty waiting set and stable idle trigger a nudge (`bots.nudged_seq`), then `[STALLED]` to the owner (`bots.stalled_seq`). Early exits trigger `[CRASHED]`, idle runs `[RUN_STALLED]`. Labels including `bots.state` and `bots.run_stalled_sig` survive restarts.

## Ask, TUI and CLI fallback

For required user decisions, choices, approvals and confirmations, send a structured `bots ask`. Share the URL in direct sessions. Per-task Owners and running bound Workers in this epoch inherit `$BOTS_TASK_ID`. Resident Owners use the selection or `bots ask --task-id <id>`. Other delegates escalate to their starter. For a standalone Ask, resident Owners can clear the selection first or use `bots ask --no-task` once. The inbox shares the Timeline answer. Choose `查看任务` to open the linked Task at `#task=<id>`. A notice appears if unavailable. `[BOARD_REPLY]` defaults to the asker. Workers report `[RESULT]` or `[BLOCKED]` to their starter.

Repeat `--field` for `text | textarea | select | multiselect | boolean` or use `--spec`.

```sh
bots ask --title "Channel" --field "channel:select:Channel:stable,beta:required"
bots ask --title "Checks" --field "checks:multiselect:Checks:lint,tests:required"
```

`bots inbox` opens the TUI (`kind=board-link` holds its lease). Offline `bots inbox ls/show/reply` shares storage and delivery claims. `--no-send` only saves. Busy targets or drafts keep Asks `delivering`. Blocked or exited targets cause `delivery_failed`.

## Web UI

Source `src/board-ui/` follows FSD and builds offline into `scripts/assets/board/` without runtime dependencies or CDN.

### Files and quick launch

`文件` uses `GET /api/fs/tree` and `GET /api/fs/file` (2 MiB text/32 MiB images). `POST /api/fs/watch` leases expanded dirs over SSE (`ready`/`fs`, ~200 ms batches, >32 dirs yield `overflow`, states `watched`/`unwatched-heavy`/`cap-reached`/`unsupported`). Disconnect frees leases. Per-home ETag/304 caching, `localStorage` paths/workspace, 15-preview LRU. `VisibleTreeRow` virtualizes >80 rows. `ContextMenu` supports shortcuts. `快捷启动` previews Bot/Team, cwd, worktree, task, mode, launch, scope and name before terminal or async dispatch. Launch opens `TerminalDrawer`. See `test/board-fs-offline-ui.test.ts`.

### Inbox, terminals and attention

- **Inbox:** views, workspace filter, triage (`j`/`k`), focus forms, delivery receipts, safe Markdown, `#item=<id>` and attachment previews. The connection-badge popover lists leases; a live lease jumps to `运行终端` in `hc tree` and opens its `TerminalDrawer`. Delivering cards mark `看板离线 · 重连中` while SSE drops and clear after reconnect.
- **Terminals** — `hc tree` groups history by status or Team / Run. `批量管理` excludes remote and Board targets and reports each result. In the drawer, interactive TUIs receive clicks and wheels. Shift-drag selects text. Ordinary shells scroll history. Observe fallback supports copying. Use interrupt, guarded `kill`/`rm` or [session summaries](#execution-steps) with allowlisted Markdown.
- **Attention:** accents mark pending asks, `delivery_failed`, blocked and `isError`; a `看板已更新，需重启` badge shows when `lifecycle.staleBuild` is true. SSE frames carry `reason: "reset" | "update"`; `requestedAt` fencing drops stale responses overwriting edits.

## Security, native boundaries and artifacts

Auth exchanges `?token=` for an `HttpOnly; SameSite=Strict` cookie and strips the query while keeping `#item=<id>`. All `/api/*` except `GET /api/health` require cookie/Bearer auth; mutations verify `Origin`/`Sec-Fetch-Site`. Terminal endpoints reject remote addresses, board/link targets and non-live interrupts; `/api/terminals/send` caps text at 8192 chars without a shell. `POST /api/terminals/batch-clean` handles 1–100 selected local ids (children first), protects board terminals and selected live parents with unselected descendants, and never retries unknown outcomes. [Session adapters](adapters.md) verify canonical paths and read up to 8 MiB of entries. File previews enforce whitelist, realpath, 2 MiB/32 MiB caps; `raw=1` uses auth, `nosniff`, `no-store` and sandbox CSP so SVG cannot run scripts. `/api/health` is an unauthenticated read-only probe; restrict `host` accordingly. Artifact APIs require auth + CSRF; state stays inside `.herdr-bots/`.

Codex gets `--disable multi_agent`, Pi excludes subagent tools and AGY `PreToolUse` blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true` and writes carrying `ArtifactMetadata`. Use `bots ask`, `bots exec` and `bots artifact`.

Atomic metadata lives at `.herdr-bots/runtime/board/artifacts/<id>.json` (`0600`/`0700`); local sources keep canonical realpath, HTTP(S) URLs are bookmarks, other schemes rejected; `--name <slug>` is an idempotency key and `rm` removes metadata only. Local artifacts serve zero-copy at `/a/<readToken>/...` with `Content-Security-Policy: sandbox allow-scripts allow-forms`, `nosniff`, `no-referrer`, `no-store`, bounded directory/text (256 KiB)/file (32 MiB) responses and realpath checks rejecting traversal/symlinks without leaking host paths. SSE emits `artifacts` frames; the `制品` view adds filters, delete, sandboxed iframe, lightbox, allowlisted Markdown, bookmarks, download, `#artifact=<id>` links and inline inbox previews.