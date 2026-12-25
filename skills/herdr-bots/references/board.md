# Kanban and ask board

The board is a single-instance local web UI with an Inbox-First Focus layout: a three-pane decision inbox and form canvas, plus a full terminal Kanban and interactive terminal drawer. It runs on Node.js 20+ and `hc` with zero extra runtime dependencies; `bots inbox` provides a full CLI fallback when no browser is available.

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
bots inbox ls [--status open|answered|all] [--json]
bots inbox show <id> [--json]
bots inbox reply <id> --answer "channel=stable" --answer "notes=Looks good" --answer "checks=lint,tests" --answer "approve=true" --json
bots inbox reply <id> --answers-json '{"channel":"beta","notes":"Later","checks":["tests"],"approve":false}' --no-send
```

`bots inbox reply` shares validation, atomic storage and `hc send` delivery with the web form (`--no-send` saves without sending). Delivered messages start with `[BOARD_REPLY] id=<id> scope=<scope>` followed by each answered field. If `replyTo` is busy, delivery waits; if blocked or exited, the card marks `delivery_failed` for retry or forwarding to another live terminal.

## Web UI overview

The UI is compiled offline into `skills/herdr-bots/scripts/assets/board/` (zero runtime dependencies, no CDN requests):

- **Three-pane inbox**: Sidebar (views, workspace filter, blocked-terminal shortcuts, and live active-session connection badge), middle triage list (`j`/`k` navigation), and right focus canvas for forms, delivery receipts and side-by-side safe Markdown file previews (`#item=<id>` direct selection).
- **Terminal Kanban**: Opens on `hc tree` (live parent-child hierarchy with collapsible finished history) with one-click switching to status columns (`状态列`) or `Team / Run` grouping. Board infrastructure terminals (`kind=board`, `kind=board-link`) are hidden from Kanban.
- **Interactive terminal drawer**: Live manageable terminals open in interactive mode (`交互`) over `hc connect` framed streams with read-only observe (`只读`) fallback, text selection and clipboard copy (`Ctrl+Shift+C` / `Cmd+C` / toolbar button), `Esc` focus isolation, gentle round interrupt (`中断`, without killing the process), and backend-guarded `kill`/`rm` actions.

## Launch integration

`bots resolve`, `bots run`, `bots team resolve` and `bots team run` accept `--board` and `--no-board`; `bot.jsonc` and `config.local.jsonc` (`defaults`, `bots[ref]`, `roles[team/role]`) accept `board?: boolean` (unset = auto when `hc` is available).

- **Plain terminals / SSH / tmux**: Top-level runs ensure `bots-board` is running, mount the agent under it (`--parent <boardId> --outlive-parent --no-notify`) and pass `BOTS_BOARD_URL`. Interactive foreground TTY runs auto-attach (`hc attach --history 200`); `Ctrl+\` detaches cleanly with a reconnect hint.
- **`herdr-app` Tabs**: When the caller terminal carries `labels["herdr.tab"]`, top-level foreground runs execute directly in the current Tab so child agents remain visible under the Tab, while spawning one lightweight `kind=board-link` child terminal under the Tab to hold the session lease and print the clickable `openUrl`. Explicit `--bg` keeps `--parent <callerTabId>` and its own agent lease.
- **Child derivations**: Launches inside a Bot/Team session keep their original parent, `owner` label and notifications while reusing `BOTS_BOARD_URL`.
- **Read-only previews**: `resolve` never writes files or launches terminals; it reports `board.action` (`reuse`, `will-start`, `disabled`), `mount`, `parent`, `attach`, `boardParent` and planned `link` metadata.

## Security model

- Loopback default (`127.0.0.1`); high-entropy token stored only in `0600` `server.json`, never in `hc` labels or process arguments.
- Browser auth exchanges `?token=` for an `HttpOnly; SameSite=Strict` cookie and strips the token from the address bar while preserving `#item=<id>`.
- All `/api/*` routes except minimal `GET /api/health` require valid cookie or Bearer auth; mutating routes verify `Origin` / `Sec-Fetch-Site` (allowing configured `publicUrl` origin).
- Terminal control endpoints enforce manageability guards (rejecting remote addresses, board/link terminals and non-live interrupt targets).
- File previews enforce the per-card `files` realpath whitelist and 256 KiB cap; Markdown rendering uses an allowlisted node model with no raw HTML injection.
- All `hc` calls use argument arrays with no shell interpolation. State stays strictly inside `.herdr-bots/` (Zero Global State).
