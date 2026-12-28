# Kanban and ask board

Single-instance local web UI plus a lightweight terminal inbox TUI and CLI fallback. Requires Node.js 22.19+ and `hc`, zero extra runtime dependencies; state lives under `.herdr-bots/runtime/board/`.

## Start, configure and lifecycle

```sh
bots board            # foreground; default action start
bots board --bg       # start or reuse via hc run --bg
bots board status --json
bots board stop --json
```

Options: `--home <dir>`, `-g/--global`, `--host <addr>`, `--port <number>`, `--bg`, `--public-url <baseUrl>`, `--json`. Configure top-level `board: { host, port, publicUrl }` in `config.local.jsonc` (`publicUrl: null` clears). `host` accepts IP/hostname/`iface:<name>` via `os.networkInterfaces()`; precedence: CLI > `BOTS_BOARD_HOST`/`PORT`/`PUBLIC_URL` > workspace `board` > defaults `127.0.0.1`, `4317`, `null` across board-aware commands.

One healthy board per host/port. Discovery checks workspace `runtime/board/server.json`, `hc` for another workspace's board, then the port; multiple workspaces share the page while cards stay in their workspace. Detached servers use hc name `bots-board` with `--no-parent --outlive-parent --no-notify --rm` (or detached Node without `hc`); stopping never kills live agent terminals.

Explicit `bots board`/`--bg` runs persistently (`autoShutdown: false`) and promotes a reused auto instance. Foreground interactive boards keep host `kind` and restore temporary labels on exit/signals. Top-level `bots run`/`bots team run` auto-start or reuse with `--internal-auto` when `hc` exists (`--no-board`/`board: false` disables; `board: true`/`--board` forces). Auto-managed boards track leases: at zero `activeSessions`, wait `BOTS_BOARD_IDLE_GRACE_MS` (default 30000 ms), then shut down and clean `server.json`/locks. `/api/health`, `/api/items` and SSE `ready`/`lifecycle` expose `{ activeSessions, sessions, autoShutdown, idleGraceMs, shutdownAt, staleBuild }`, where each `sessions` entry is the sanitized lease summary `{ sessionId, hcTerminal, bot, home, acquiredAt }` (no pid, token or credentials) and updates synchronously on acquire/release/reclaim; `bots board status --json` reports `autoShutdown`/`activeSessions`/`staleBuild`, and text output adds `update: available (restart board: bots board stop && bots board --bg)` while stale. Each board process snapshots `index.html`/`app.js`/`styles.css` at startup and always serves those bytes; a throttled low-frequency check compares the three assets and the running backend module against their startup SHA-256 digests, pushing `staleBuild` over SSE to connected pages and reporting it in health/items. `resolve` previews `action`, `mount`, `parent`, `attach`, `boardParent`, `link` read-only.

## Liveness and anti-stall

The engine reuses live `hc` snapshots/events and open asks, persists state in labels `bots.inbox_seq`, `bots.progress_seq`, `bots.nudged_seq`, `bots.stalled_seq`, `bots.state`, `bots.run_stalled_sig` so restarts resume without duplicates. `CreateBoardServerOptions` accepts `livenessEnabled` (default true), `livenessIdleDebounceMs` (5000) and `livenessCheckIntervalMs` (1000); timers `unref()` and clear on `stop()`. `GET /api/liveness` reports diagnostics; `--no-board`/`board: false` disables centralized monitoring while `reply`/`send`/`close`/`exec` keep working; delivery failures record once.

- Eligible local `kind=agent` nodes have a local `owner` or `reply_to`, unresolved `inbox_seq > progress_seq`, and stable `idle`/`done` status. They act only when the waiting set is empty: no live unfinished child agent they own, no live `kind=job` with their `owner`, no live local `reply_to` pipeline, no open ask with `replyTo` naming them.
- After one idle window the board sends one `[HARNESS_NUDGE] scope=<scope> | ...` and writes `bots.nudged_seq`; after another window with `stalled_seq < inbox_seq` it writes `bots.stalled_seq` and sends one `[STALLED] scope=<scope> target=<address> | ...` to `owner` (else `reply_to`). Unresolved `finished`/`error` immediately sends `[CRASHED] scope=<scope> target=<address> exit=<exitCode|reason> | ...` to the owner. New input starts a fresh round.
- A `labels.run` group with at least two live delegated agents, all idle past the window, no running job or open ask, and one member unclosed (`progress_seq < inbox_seq`, even after internal `send`) sends one signature-deduplicated `[RUN_STALLED] run=<runId> | ...` to the leader or, when stalled, its `owner`.
## Ask and CLI fallback

Direct user-facing sessions use `bots ask` for parallel decisions or structured forms; delegated children escalate to `labels.owner` with `[BLOCKED]`.

```sh
bots ask --title "Choose scope" --summary "Two options ready" --scope release-1 \
  --field "channel:select:Channel:stable,beta:required" --field "notes:textarea:Notes:required" \
  --field "checks:multiselect:Checks:lint,tests:required" --field "approve:boolean:Approve:required" \
  --field "tag:text:Tag:default=v1" --file .scratch/release/summary.md --reply-to "$HC_TERMINAL_ID"
```

`--field` uses `name:type:label[:opts][:required][:default=value]` for the five field types; option types need options, others accept `required`/`default=` freely. `--spec <file-or-json>` accepts `{ title, summary, scope, replyTo, fields, files, artifacts }`; `--file` stores canonical existing paths; text/Markdown/code previews up to 2 MiB, and `.png`/`.jpg`/`.jpeg`/`.webp`/`.gif`/`.svg`/`.bmp`/`.ico`/`.avif` images render up to 32 MiB. Output includes `id`, direct `url` (`?token=...#item=<id>` when running, else `null`), `boardRunning`, `replyTo`, `nextStep`/`guidance`; share `url` and await `[BOARD_REPLY]`.

```sh
bots inbox [--home <dir> | -g|--global]   # interactive TUI in a TTY
bots inbox ls [--status open|answered|all] [--json]
bots inbox show <id> [--json]
bots inbox reply <id> --answer "channel=beta" --answer "notes=Good" --json
bots inbox reply <id> --answers-json '{"channel":"beta","checks":["tests"]}' --no-send
```

Bare `bots inbox` connects to a running board or works offline; non-TTY without a subcommand exits with a hint. `ls/show/reply` share validation, atomic storage and `hc send` delivery (`--no-send` saves only). Delivered messages start `[BOARD_REPLY] id=<id> scope=<scope>` plus answers; busy targets wait, blocked/exited mark `delivery_failed`.

## Lightweight terminal TUI

In a `herdr-app` Tab, `kind=board-link` (name `bots-board-<tabId>`, parent labels/`--internal-parent-tab`) holds the single session lease and, in a TTY ≥40×10 without `BOTS_BOARD_LINK_PLAIN=1`, opens the packaged `@earendil-works/pi-tui` inbox over HTTP/SSE:

- **Status/title:** `herdr-bots board`, SSE state (`实时`/`重连`/`离线`), `activeSessions` with auto-shutdown countdown/persistent mode, pending/blocked counts, tokenized OSC 8 board link, OSC 0/2 title (`bots-board · N 待决 · N 阻塞`, restored when clear/exit); `o` copies selected card/board URL via OSC 52 and shows the link.
- **Inbox:** `w` cycles scope (`本树` → `本工作区` → `全部工作区`); `v` toggles pending/all; `j`/`k` select; detail shows title, summary, status, fields, attachment paths and artifact IDs with Web UI hints; `Enter` edits `text`/`textarea` (Ctrl+J newline)/`select`/`multiselect`/`boolean` with required validation and `s` submits (`[BOARD_REPLY]`); drafts survive SSE refreshes; `R` retries failed delivery; `q`/Ctrl+C/signals/board loss restore modes, release the lease and exit 0.
- **Plain fallback:** non-TTY, `BOTS_BOARD_LINK_PLAIN=1` or `<40×10` print the status block with `openUrl`.

## Web UI

Source `src/board-ui/` follows FSD (`app → widgets → features → entities → shared`) and builds offline into `scripts/assets/board/` with zero runtime dependencies and no CDN; Tailwind CSS v4 and `@xterm/xterm` CSS compile deterministically.

- **Files and quick launch:** `文件` lazily browses registered roots (`GET /api/fs/tree`; dirs first, heavy/hidden/symlink labels, truncated notice) and previews `GET /api/fs/file` (2 MiB text/Markdown/code, 32 MiB images/lightbox). Expanded dirs declare lease-bound `POST /api/fs/watch` sets (`clientId`,`home`,`paths`) over SSE `ready`/`fs`: ~200 ms batches, >32 dirs fold to `overflow` reconciling expanded dirs, `watchState` shows `watched`/`unwatched-heavy`/`cap-reached`/`unsupported` with manual refresh, SSE close releases refs. Per-home memory SWR honors `ETag`/304 without flicker; `localStorage` keeps only expanded paths and last workspace for hierarchical restore and stale cleanup; previews keep a 15-entry memory LRU with hot reload and deletion notice. Flattened `VisibleTreeRow` virtualizes >80 fixed-height rows preserving scroll/selection; `↑↓→←`/`Enter`/`Shift+F10`/`ContextMenu`/`Esc` match right-click menus (copy relative/absolute, launch at parent dir or root). `快捷启动` bars and header entry share one preview modal (bot/team, target, worktree/picker cwd, advanced fields); launch closes it, refreshes terminals, keeps view/workspace and opens `TerminalDrawer` on the receipt terminal interactively. Offline DOM tests cover the packaged bundle (`test/board-fs-offline-ui.test.ts`).

- **Inbox:** sidebar (views, workspace filter, blocked-terminal shortcuts, live connection badge), triage list (`j`/`k`), focus forms, delivery receipts, safe Markdown previews and `#item=<id>`. The connection badge opens a popover (outside click/`Esc`) listing leases with bot/default label, workspace short name, `hcTerminal` and online status; local-process leases show `本机进程`/`不可跳转`, while a live terminal lease closes the popover, switches to `运行终端` in `hc tree`, clears obstructing workspace/`全部 hc`/collapsed/finished filters and opens its `TerminalDrawer` (exited/missing shows an error toast). Empty state shows the auto-shutdown countdown. File attachments open a split preview: text/code via safe Markdown, images with MIME, dimensions, size and click-to-zoom `ImageLightbox`.
- **Terminal Kanban:** opens on `hc tree` with collapsible finished history, switchable to `状态列` or `Team / Run`; infrastructure terminals (`kind=board`, `board-link`) stay hidden. `批量管理` adds selection checkboxes across all three views with 全选已结束/全选当前/清空选择/退出, disables remote (`id` containing `/`) and board items as 不可管理, prunes stale selections after refresh, shows a pre-clean summary (total, active kill+rm count, finished rm count, terminal list) and reports per-item failures after refreshing snapshots and closing a cleaned terminal's drawer.
- **Terminal drawer:** interactive mode over `hc connect` framed streams with read-only observe fallback, selection copy, `Esc` focus isolation, gentle round interrupt and guarded `kill`/`rm`. Interactive focus uses a high-contrast (`#f8fafc`) blinking bar cursor while observe/snapshot hide it with a background-colored cursor and no inactive outline, leaving remote DECTCEM control intact. When `GET /api/terminals/transcript` has `available: true`, `摘要` renders Pi session summaries from workspace `runtime/sessions/` JSONL: model/thinking/token/cost/turn metadata, user cards, allowlisted `SafeMarkdown`, collapsible thinking, default-collapsed tool rows with `durationMs`/`isError`/expandable output and compaction boundaries.
- **Attention/snapshots:** working/idle/finished/navigation/neutral counts use slate tones; accents mark pending open asks, `delivery_failed`, `needs_attention`/blocked terminals and `isError`. A top-strip badge shows `看板已更新，需重启` (`bots board stop && bots board --bg`) when `lifecycle.staleBuild` is true. SSE frames carry `reason: "reset" | "update"`; `requestedAt` monotonic fencing drops stale responses overwriting submissions, terminal actions or drafts. Markdown uses an allowlisted node model.

## Security and artifacts

Browser auth exchanges `?token=` for an `HttpOnly; SameSite=Strict` cookie and strips the query while keeping `#item=<id>`. All `/api/*` except `GET /api/health` require cookie/Bearer auth; mutations verify `Origin`/`Sec-Fetch-Site` (allowing `publicUrl`). Terminal endpoints reject remote addresses, board/link terminals and non-live interrupts; `POST /api/terminals/send` validates IDs and non-empty text up to 8192 chars via `hc connect` or argv `hc send` without a shell. `POST /api/terminals/batch-clean` accepts 1–100 selected local `ids` (remote 400), removes finished, kills live and waits before `rm` (retrying races), reports per-item results, blocks board terminals and selected live parents with unselected live descendants, processes children first, and uses `hc connect` RPCs or CLI fallback without retrying unknown outcomes. Transcript reads validate auth, read canonical `.jsonl` under registered workspace `runtime/sessions/`, skip system messages, bound reads (8 MiB) and return `available: false` otherwise. File previews enforce card whitelist, canonical realpath, 2 MiB text/code cap and 32 MiB image cap (413); image metadata returns `kind`, MIME and `rawUrl`, and `raw=1` streams bytes with auth, `nosniff`, `no-store` and sandbox CSP (`default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; sandbox`) so SVG cannot run scripts. `GET /api/health` is an unauthenticated read-only probe exposing the sanitized `sessions` summary; restrict `host` exposure accordingly. All state stays inside `.herdr-bots/`.

```sh
bots artifact add <path-or-url> [--name <slug>] [--title <text>] [--scope <slug>] [--entry <relpath>] [--home <dir>|-g] [--json]
bots artifact ls [--scope <slug>] [--home <dir>|-g] [--json]
bots artifact rm <id> [--home <dir>|-g] [--json]
bots ask --artifact <id> --artifact <id> ...
```

Metadata stores atomically at `.herdr-bots/runtime/board/artifacts/<id>.json` (`0600`/`0700`); local sources keep canonical realpath, URLs become bookmarks, other schemes are rejected. Kinds: `.html`/`.htm` and `--entry`/`index.html` dirs → `html`; images → `images`; `.md`/`.markdown` → `markdown`; other files/dirs → `file`; URLs → `url`. `--name <slug>` (`^[a-z0-9][a-z0-9_-]{0,63}$`) is an idempotency key; unnamed adds allocate `art-<base36>-<hex>`; `ls` sorts by `updatedAt` desc; `rm` removes metadata only.

Local artifacts serve zero-copy at `/a/<readToken>/...` with `Content-Security-Policy: sandbox allow-scripts allow-forms`, `nosniff`, `no-referrer`, `no-store`, bounded directory/text (256 KiB)/file (32 MiB) responses and realpath checks rejecting traversal/symlinks without leaking host paths. Artifact APIs require auth plus mutation CSRF; SSE emits `artifacts` frames with `reason`. Web UI adds a `制品` view (filters, delete confirm, sandboxed HTML iframe, image gallery/lightbox, allowlisted Markdown, bookmark cards, download), `#artifact=<id>` links and inline collapsible inbox previews preserving drafts.
