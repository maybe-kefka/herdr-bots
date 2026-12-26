# Kanban and ask board

The board is a single-instance local web UI with an Inbox-First Focus layout: a three-pane decision inbox and form canvas, plus a full terminal Kanban and interactive terminal drawer. It runs on Node.js 22.19+ and `hc` with zero extra runtime dependencies; `bots inbox` provides the same interactive TUI in a terminal and a full CLI fallback when no browser is available.

## Start, configure and stop

```sh
bots board            # start in foreground (default action: start)
bots board --bg       # start or reuse via hc run --bg
bots board status --json
bots board stop --json
```

Options for `start` are `--home <dir>`, `-g/--global`, `--host <addr>`, `--port <number>`, `--bg`, `--public-url <baseUrl>` and `--json`. `status` and `stop` accept workspace selection, the board address flags and `--json`.

### Workspace configuration

Add a top-level `board` object in `.herdr-bots/config.local.jsonc` (merged field by field across `extends`; `"publicUrl": null` clears an inherited value):

```jsonc
{
  "board": {
    "host": "iface:tailscale0",
    "port": 4317,
    "publicUrl": "http://my-host:4317"
  }
}
```

- **`iface:<name>` hosts**: `host` accepts a literal IP/hostname or `iface:<name>` (for example `iface:tailscale0` or `iface:eth0`), resolved via Node `os.networkInterfaces()` to the first non-internal IPv4 address (falling back to the first IPv4 address).
- **Precedence**: `bots board` CLI flags (`--host`/`--port`/`--public-url`) > `BOTS_BOARD_HOST`/`BOTS_BOARD_PORT`/`BOTS_BOARD_PUBLIC_URL` > workspace top-level `board` > defaults (`127.0.0.1`, `4317`, `null`). This resolver feeds `board`, `run`, `resolve`, `team run`, `team resolve`, `ask` and `inbox`.
- **Single-instance discovery**: Only one healthy board runs per host/port. Discovery checks the workspace `.herdr-bots/runtime/board/server.json`, then locates a live board in another workspace via `hc`, and falls back to probing the configured port. Multiple workspaces register automatically while keeping card files inside each workspace at `.herdr-bots/runtime/board/items/<id>.json`.
- **Detached server**: Background launches use the fixed `hc` terminal name `bots-board` with `--no-parent --outlive-parent --no-notify --rm` (or a detached Node process without `hc`). Stopping the board never kills live agent terminals.

### Persistent vs auto-managed lifecycle

- **Persistent mode**: Explicit `bots board` / `bots board --bg` runs persistently (`autoShutdown: false`). Reusing an auto-managed board via explicit `bots board` promotes it to persistent mode.
- **Auto-managed mode**: Boards auto-started by `bots run` / `bots team run` track active session leases (`activeSessions`). When the last lease ends, the board shuts down gracefully after `BOTS_BOARD_IDLE_GRACE_MS` (default `30000` ms) and cleans up `server.json`.
- `bots board status --json` reports `running`, `url`, `openUrl`, `hcTerminal`, `workspaces`, `autoShutdown` and `activeSessions`.

## Ask for a decision

Use `bots ask` in a **direct user-facing session** (such as Console, a directly launched Coordinator, or a standalone bot with no delegated owner) when parallel tasks wait on decisions or when a choice, approval or form is structured. Delegated child sessions still escalate decisions to `labels.owner` via `[BLOCKED]` rather than bypassing their owner.

```sh
bots ask \
  --title "Choose the release scope" \
  --summary "Two options are ready for review." \
  --scope release-1 \
  --field "channel:select:Channel:stable,beta:required" \
  --field "notes:textarea:Notes:required" \
  --field "checks:multiselect:Checks:lint,tests:required" \
  --field "approve:boolean:Approve release:required" \
  --field "confirm_clean:boolean:Confirmed:required:default=true" \
  --field "tag_note:text:Note:default=v1:required" \
  --file .scratch/release/summary.md \
  --reply-to "$HC_TERMINAL_ID"
```

- **Field syntax**: `--field` uses `name:type:label[:opt1,opt2][:required][:default=value]`.
  - Types: `text`, `textarea`, `select`, `multiselect`, `boolean`.
  - `select` and `multiselect` require options; `text`, `textarea` and `boolean` may omit options and order `required`/`default=` freely (`default=` values may contain colons).
  - `--spec <file-or-json>` accepts `{ "title", "summary", "scope", "replyTo", "fields": [...], "files": [...] }`; CLI flags override scalar fields and append extra fields.
- **Attachments**: `--file` validates existing regular files and stores canonical real paths. Preview endpoints serve only whitelisted card files up to 256 KiB.
- **Output and follow-up**: Text and `--json` output include `id`, `url` (direct `?token=<token>#item=<id>` link when running, else `null`), `boardRunning`, `replyTo` and `nextStep`/`guidance`. Send the direct `url` to the user and wait for `[BOARD_REPLY]`. If `url` is `null`, start the board with `bots board --bg` and share the link.

## CLI fallback: inbox

```sh
bots inbox [--home <dir> | -g|--global]   # interactive TUI in a terminal
bots inbox ls [--status open|answered|all] [--json]
bots inbox show <id> [--json]
bots inbox reply <id> --answer "channel=stable" --answer "notes=Looks good" --answer "checks=lint,tests" --answer "approve=true" --json
bots inbox reply <id> --answers-json '{"channel":"beta","notes":"Later","checks":["tests"],"approve":false}' --no-send
```

In an interactive terminal, bare `bots inbox` opens the same TUI as `board-link`: it connects to a discovered running board, or reads and writes the workspace's `.herdr-bots/runtime/board/items/` directly with shared validation and delivery when no board is running. Non-TTY invocations without a subcommand exit non-zero with a short hint instead of hanging. `bots inbox ls/show/reply` and their `--json` outputs stay compatible. `bots inbox reply` shares validation, atomic storage and `hc send` delivery with the web form (`--no-send` saves without sending). Delivered messages start with `[BOARD_REPLY] id=<id> scope=<scope>` followed by each answered field. If `replyTo` is busy, delivery waits; if blocked or exited, the card marks `delivery_failed` for retry or forwarding to another live terminal.

## Terminal TUI: board-link and inbox

The `herdr-app` Tab `kind=board-link` child terminal holds the single session lease and, in an interactive terminal at least 40×10 without `BOTS_BOARD_LINK_PLAIN=1`, opens the packaged `@earendil-works/pi-tui` console directly over the single board's HTTP + SSE service:

- **Views and scope**: `1`/`2`/`3` or `Tab` switch between the Inbox, Bot tree and Activity feed; `w` cycles scope `本树` → `本工作区` → `全部工作区`. The header keeps SSE state (`实时`/`重连`), scope, `activeSessions` with auto-shutdown countdown or persistent mode, pending/blocked counts and the board URL visible.
- **Inbox**: `j`/`k` select cards, `v` cycles pending / delivery-failed / archived / all, and `Enter` opens the form. `text`, `textarea` (multiline with Chinese IME), `select`, `multiselect` and `boolean` fields are edited through pi-tui inputs and modals; required validation and `s` submit post to the board (`[BOARD_REPLY]`). Drafts live outside the item list, so SSE refreshes never discard in-progress answers. `R` retries failed delivery, `T` forwards to another live terminal, and `f` opens a scrollable attachment preview through the whitelisted file endpoint (256 KiB limit, Markdown/plain wrapping). Markdown attachments containing ```` ```mermaid ```` fenced blocks lazy-load `lovely-mermaid` and replace each block with Unicode box-drawing terminal art (invalid syntax or terminal width overflow falls back to the original source with a clear label; plain Markdown renders synchronously without loading the Mermaid chunk).
- **Bot tree**: `j`/`k` select live terminals from the real `hc tree` hierarchy (groups, turns, collapsible finished history with `h` and `Enter`), `p` peeks a scrollable read snapshot, `m` opens a pi-tui input to send via `POST /api/terminals/send`, `i` sends a gentle interrupt without killing the process, `x` confirms removing one finished terminal and `X` confirms removing finished terminals in scope. Board and board-link terminals are protected.
- **Activity feed**: aggregates child terminal creation/status/finish (with exit codes), card creation, `[BOARD_REPLY]` submission/delivery and radio sends in a fixed 200-entry ring; `j`/`k` browse and `Enter` jumps to the card or terminal. `g` toggles between the event list and a Mermaid sequence diagram of the current scope (dispatch, state transitions, blocking, `bots ask`, `[BOARD_REPLY]`, radio sends and interrupts); the diagram lazy-loads `lovely-mermaid`, scrolls with `j`/`k`、`PgUp`/`PgDn` and `Home`/`End`, refreshes automatically on new SSE events or `w` scope changes, and shows clear empty/narrow-terminal hints (switching back keeps list selection and `Enter` jump).
- **Sidebar alerts and Web UI**: OSC 0/2 updates the terminal title (`bots-board · 2 待决 · 1 阻塞`, restored to `bots-board` when clear and on exit) so the sidebar shows pending work without attaching; `o` displays/copies the current card direct URL or board `openUrl` with OSC 8 links and OSC 52 clipboard fallback. `q`, `Ctrl+C`, `SIGINT`/`SIGTERM`/`SIGHUP` or board loss restore terminal modes/cursor, release the lease and exit 0.
- **Plain fallback**: non-TTY, `BOTS_BOARD_LINK_PLAIN=1` or terminals smaller than 40×10 print the concise status block with `openUrl`; `bots resolve` stays read-only. Runner passes the parent Tab root with `--internal-parent-tab <tabId>` and the `parent_tab` label.

## Web UI overview

The UI lives in `src/board-ui/` as Feature-Sliced Design layers (`app → widgets → features → entities → shared`, enforced by tests) and is compiled offline by `npm run build` into `skills/herdr-bots/scripts/assets/board/` (zero runtime dependencies, no CDN requests; Tailwind CSS v4 and the xterm stylesheet are compiled deterministically into `styles.css`):

- **Three-pane inbox**: Sidebar (views, workspace filter, blocked-terminal shortcuts, and live active-session connection badge), middle triage list (`j`/`k` navigation), and right focus canvas for forms, delivery receipts and side-by-side safe Markdown file previews (`#item=<id>` direct selection).
- **Terminal Kanban**: Opens on `hc tree` (live parent-child hierarchy with collapsible finished history) with one-click switching to status columns (`状态列`) or `Team / Run` grouping. Board infrastructure terminals (`kind=board`, `kind=board-link`) are hidden from Kanban.
- **Interactive terminal drawer**: Live manageable terminals open in interactive mode (`交互终端`) over `hc connect` framed streams with read-only observe (`只读终端`) fallback, text selection and clipboard copy (`Ctrl+Shift+C` / `Cmd+C` / toolbar button), `Esc` focus isolation, gentle round interrupt (`中断`, without killing the process), and backend-guarded `kill`/`rm` actions. When `GET /api/terminals/transcript` reports `available: true`, the drawer also offers a `摘要` tab with a Pi session summary: compact model/thinking/token/cost/turn metadata, user cards, allowlisted `SafeMarkdown` assistant text, collapsible thinking blocks, default-collapsed tool-call rows (tool name, argument summary, `durationMs`, `isError` highlight, expandable arguments/output) and compaction boundaries; it refreshes on terminal `turn`/`status` SSE changes or manual refresh without polling loops.
- **Monochrome attention discipline**: working/idle/finished states, navigation and neutral counts use a restrained slate scale; cobalt/amber/red accents stay reserved for pending open `bots ask` cards, `delivery_failed`, `needs_attention`/blocked terminals and `isError` tool failures.
- **Snapshot consistency**: SSE broadcasts carry `reason: "reset" | "update"` (initial and reconnect full snapshots are `reset`, incremental changes `update`), and `app/providers/` reconciles items/terminals with a `requestedAt` monotonic fence so older in-flight snapshots cannot overwrite newer local submissions, terminal actions or drafts.

## Launch integration

`bots resolve`, `bots run`, `bots team resolve` and `bots team run` accept `--board` and `--no-board`; `bot.jsonc` and `config.local.jsonc` (`defaults`, `bots[ref]`, `roles[team/role]`) accept `board?: boolean` (unset = auto when `hc` is available).

- **Plain terminals / SSH / tmux**: Top-level runs ensure `bots-board` is running, mount the agent under it (`--parent <boardId> --outlive-parent --no-notify`) and pass `BOTS_BOARD_URL`. Interactive foreground TTY runs auto-attach (`hc attach --history 200`); `Ctrl+\` detaches cleanly with a reconnect hint.
- **`herdr-app` Tabs**: When the caller terminal carries `labels["herdr.tab"]`, top-level foreground runs execute directly in the current Tab so child agents remain visible under the Tab, while spawning one lightweight `kind=board-link` child terminal under the Tab to hold the session lease and run the Bot tree TUI (or print the clickable `openUrl` status block in non-TTY/plain mode). Explicit `--bg` keeps `--parent <callerTabId>` and its own agent lease.
- **Child derivations**: Launches inside a Bot/Team session keep their original parent, `owner` label and notifications while reusing `BOTS_BOARD_URL`.
- **Read-only previews**: `resolve` never writes files or launches terminals; it reports `board.action` (`reuse`, `will-start`, `disabled`), `mount`, `parent`, `attach`, `boardParent` and planned `link` metadata.

## Security model

- Loopback default (`127.0.0.1`); high-entropy token stored only in `0600` `server.json`, never in `hc` labels or process arguments.
- Browser auth exchanges `?token=` for an `HttpOnly; SameSite=Strict` cookie and strips the token from the address bar while preserving `#item=<id>`.
- All `/api/*` routes except minimal `GET /api/health` require valid cookie or Bearer auth; mutating routes verify `Origin` / `Sec-Fetch-Site` (allowing configured `publicUrl` origin).
- Terminal control endpoints enforce manageability guards (rejecting remote addresses, board/link terminals and non-live interrupt targets). `POST /api/terminals/send` requires auth and CSRF checks, validates terminal IDs and non-empty text up to 8192 characters, and uses `hc connect` `terminal.send` or argument-array `hc send` without shell interpolation.
- `GET /api/terminals/transcript?id=<id>&limit=<n>` uses the same Cookie/Bearer auth, terminal ID and remote-address validation as `/api/terminals/read` (`limit` defaults to 60 and clamps to 1..200). It reads only the newest `.jsonl` inside the Pi `--session-dir` whose canonical realpath lies under a registered workspace `.herdr-bots/runtime/sessions/`, skips system messages, bounds text/tool output and file reads (8 MiB) and returns `200 { available: false, ... }` for non-Pi terminals, missing files or out-of-whitelist paths.
- File previews enforce the per-card `files` realpath whitelist and 256 KiB cap; Markdown rendering uses an allowlisted node model with no raw HTML injection.
- All `hc` calls use argument arrays with no shell interpolation. State stays strictly inside `.herdr-bots/` (Zero Global State).

## Artifacts and the opaque-origin sandbox

```sh
bots artifact add <path-or-url> [--name <slug>] [--title <text>] [--scope <slug>] [--entry <relpath>] [--home <dir>|-g] [--json]
bots artifact ls [--scope <slug>] [--home <dir>|-g] [--json]
bots artifact rm <id> [--home <dir>|-g] [--json]
bots ask --artifact <id> --artifact <id> ...   # or "artifacts": [...] in --spec
```

- **Storage (Zero Global State):** Artifact metadata is written atomically (`temp + rename`) to `<home>/.herdr-bots/runtime/board/artifacts/<id>.json` with `0600` files and a `0700` directory. `source` stores the canonical `realpath` for local targets (zero copy) or the validated `http:`/`https:` URL for external bookmarks; other URL schemes (`javascript:`, `data:`, `file:` and so on) are rejected.
- **Kinds:** local `.html`/`.htm` files and directories with `--entry` or `index.html` become `html`; image files and directories containing images without an HTML entry become `images`; `.md`/`.markdown` files become `markdown`; other files/directories become `file`; http/https URLs become `url`.
- **Idempotency and listing:** `--name <slug>` matches `^[a-z0-9][a-z0-9_-]{0,63}$` and is the readable id and idempotency key: a repeated `add` updates the same record, keeps `createdAt` and `readToken`, and refreshes `updatedAt`. Unnamed adds allocate `art-<base36>-<hex>`. `ls` sorts by `updatedAt` descending and reports whether each local target still exists. `rm` removes metadata only and always keeps source files and directories.
- **Sandbox routing:** Each local artifact receives a high-entropy `readToken` (`randomBytes(24).toString("base64url")`) kept only in its `0600` metadata. `GET /a/<readToken>` for a directory redirects `302` to `/a/<readToken>/`, which resolves the stored entry (default `index.html`) so relative `./app.js` and `./styles.css` requests resolve under the same token; single-file artifacts serve directly at `/a/<readToken>` or `/a/<readToken>/<basename>`. Unknown tokens return `404`.
- **Security headers and checks:** Every `/a/*` response, including `302` redirects and `403`/`404`/`405`/`413` errors, sends `Content-Security-Policy: sandbox allow-scripts allow-forms` (the opaque `null` origin, with `allow-same-origin` absent), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. Every request normalizes and re-verifies the canonical `realpath` under the artifact root, rejecting NUL bytes, `..`/encoded traversal, absolute paths and escaping symlinks without leaking host paths. Single-file responses cap at 32 MiB (`413`); MIME types cover common web assets and fall back to `application/octet-stream`.
- **Authenticated APIs:** `GET /api/artifacts` aggregates all registered workspaces with `workspace`, `sandboxPath`, `isDirectory` and `exists`; `GET /api/artifacts/<id>/entries?home=<workspace>` returns bounded directory entries (`500` files, depth `6`, escaping symlinks skipped); `GET /api/artifacts/<id>/text?home=<workspace>` reads Markdown/text up to `256 KiB` with a `truncated` flag; `POST /api/artifacts/remove` and `DELETE /api/artifacts/<id>?home=<workspace>` delete metadata only. All require the existing Cookie/Bearer auth, and mutations require the same-origin CSRF check.
- **Live updates and Web UI:** SSE `/api/events` includes artifacts in the initial `ready` snapshot and emits `artifacts` frames with `reason: "reset"` on connect and `"update"` when CLI/file changes alter the snapshot (CLI `add`/`rm` re-register the workspace to refresh immediately; polling catches direct file edits). The Web UI adds a restrained slate `制品` sidebar view with workspace/scope/search filters, delete confirmation, HTML sandbox iframe with open/copy/refresh actions, image file/directory gallery with thumbnails and previous/next navigation, Markdown rendering through the allowlisted `MarkdownView`, external URL bookmark cards with `target="_blank" rel="noopener noreferrer"`, and file info/download links. `#artifact=<id>` opens the artifact view directly; inbox cards show linked artifact chips and an inline collapsible preview while form drafts stay intact.
