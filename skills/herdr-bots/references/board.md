# Kanban and ask board

The board is a single-instance local web UI with an Inbox-First Focus layout: a refined three-pane inbox and form canvas, plus a full terminal Kanban view. It works with Node.js 20+ and `hc`; no browser is required because `bots inbox` provides the full CLI fallback.

## Start, inspect and stop

```sh
bots board            # start in foreground (default action: start)
bots board --bg       # start or reuse via hc run --bg
bots board status --json
bots board stop --json
```

Options for `start` (default) are `--home <dir>`, `-g/--global`, `--host <addr>`, `--port <number>`, `--bg`, `--public-url <baseUrl>` and `--json`. `status` and `stop` accept workspace selection, the board address flags and `--json`.

- **Workspace `board` config**: `config.local.jsonc` (and `extends` layers) accepts a top-level object:

  ```jsonc
  {
    "board": {
      "host": "iface:tailscale0",
      "port": 4317,
      "publicUrl": "http://my-host:4317"
    }
  }
  ```

  Layers merge field by field (child overrides parent); `"publicUrl": null` clears an inherited value. Validation rejects non-objects, unknown keys, `board.__proto__`, empty or whitespace/control `host`, non-integer or out-of-range `port` (`0..65535`), and non-`http:`/`https:` `publicUrl`. Existing boolean switches (`defaults.board`, `bots[ref].board`, `roles[id].board`) keep their per-bot enable/disable behavior.
- **`iface:<name>` hosts**: `host` accepts a literal address/hostname or `iface:<name>` (for example `iface:tailscale0` or `iface:eth0`). Resolution reads Node `os.networkInterfaces()`, picks the interface's first non-internal IPv4 address, falls back to its first IPv4 address, and throws an actionable error naming the interface and available interfaces. Resolution is read-only for `resolve`, `config`, `doctor` and `board status`.
- **Precedence**: `bots board` flags (`--host`/`--port`/`--public-url`) > `BOTS_BOARD_HOST`/`BOTS_BOARD_PORT`/`BOTS_BOARD_PUBLIC_URL` > workspace top-level `board` (with `extends`) > defaults (`127.0.0.1`, `4317`, `null`). The same resolver feeds `board`, `run`, `resolve`, `team run`, `team resolve`, `ask` and `inbox`; `BOTS_BOARD_URL` and token links use `baseUrlFor`/`tokenUrlFor` with `publicUrl` when set, otherwise `http://<resolvedHost>:<port>` (mapping only `0.0.0.0`/`::` to `127.0.0.1`).
- **Non-loopback bind & discovery**: the server binds the resolved host and discovery probes the configured host plus `127.0.0.1` when distinct. Auth cookies, CSRF `Origin`/`Sec-Fetch-Site` checks (including the `publicUrl` origin), `/api/events` SSE, `/api/terminals/stream` and direct item links work over non-loopback IPs and `publicUrl`.
- Only one healthy board runs on the machine. Discovery checks the current workspace `.herdr-bots/runtime/board/server.json` and `GET /api/health`, then uses `hc ls --label kind=board --json` plus `hc get` to locate a live board in another workspace and read its `0600` `server.json`. If neither finds an instance, the default port health endpoint is probed for a foreground board started outside `hc`.
- A foreground board started inside an `hc` terminal temporarily labels that terminal with `kind=board`, `board_home`, `board_port`, `board_host` and `board_mode=foreground` so other workspaces reuse and register with it; the report populates `hcTerminal` with the labeled terminal ID. `SIGINT`, `SIGTERM` and `SIGHUP` (including `hc kill` and terminal close) trigger the same graceful shutdown: closing the `hc events` child and HTTP/SSE connections, removing `server.json` and `start.lock`, restoring the previous terminal labels and exiting cleanly. A port conflict waits briefly for the winning instance and reuses it instead of reporting a second board.
- Multiple workspaces register with the single instance through `POST /api/workspaces/register`. Card files stay in each workspace at `.herdr-bots/runtime/board/items/<id>.json`, and each terminal snapshot records its `workspace` (matching a registered workspace) plus `parent`/`kind` metadata so restarted boards still aggregate live bots and their children.
- The background process uses the fixed `hc` terminal name `bots-board` and always starts detached with `--no-parent --outlive-parent --no-notify --rm`, whether the first launch comes from a `herdr-app` Tab or a plain terminal. The auth token stays in `0600` `server.json` and is never placed in `hc` labels or process arguments. Stopping the board never kills live agent terminals.
- `--bg` without `hc` falls back to a detached Node process. `stop` calls the authenticated shutdown endpoint, waits for the process to exit, removes stale `server.json` files and cleans up finished board terminals. If the board process is still running and healthy after the timeout, `stop` keeps `server.json` and returns `stopped: false`, `running: true` with the pending PID.

## Session leases and auto-shutdown

- **Persistent vs auto-managed**: explicit `bots board` / `bots board --bg` runs in persistent mode (`autoShutdown: false`). Boards auto-started by `bots run` / `bots team run` pass the internal `--internal-auto` flag and run in auto-managed mode (`autoShutdown: true`) with an idle grace of `30_000` ms, overridable by the non-negative integer environment variable `BOTS_BOARD_IDLE_GRACE_MS`. Reusing an auto-managed board through an explicit `bots board` / `--bg` promotes it via `POST /api/lifecycle/persist` and cancels any pending idle timer.
- **Authenticated lease endpoints** (Bearer or cookie, CSRF for browser origins):
  - `POST /api/sessions/acquire` with `{ sessionId, pid?, hcTerminal?, home, bot? }` registers or refreshes a lease, sets `everAcquired`, cancels the idle timer, and returns `{ ok: true, sessionId, activeSessions, autoShutdown }`.
  - `POST /api/sessions/release` with `{ sessionId }` removes the lease and starts the idle timer when `autoShutdown && everAcquired && activeSessions === 0`.
  - `POST /api/lifecycle/persist` switches `autoShutdown` to `false` and clears the idle timer. `POST /api/workspaces/register` also accepts `{ persist: true }`.
  - `GET /api/health`, `GET /api/items`, the SSE `ready`/`lifecycle` initial events and `bots board status --json` expose the lifecycle snapshot `{ activeSessions, autoShutdown, idleGraceMs, shutdownAt }` (`shutdownAt` is an ISO timestamp during the active idle countdown and `null` otherwise). `GET /api/health` returns those lifecycle fields both directly and under `lifecycle`; `GET /api/items` and SSE `ready` carry `lifecycle`. The server broadcasts SSE `event: lifecycle` whenever `activeSessions`, `autoShutdown` or `shutdownAt` changes on acquire, release, passive reclamation, persist or idle timer start/cancel.
- **Runner binding**: top-level foreground `herdr-app` Tab launches ensure the detached board is running and spawn one lightweight `kind=board-link` child terminal under `<callerTabId>` (`--parent <callerTabId> --no-notify --rm`, no `--outlive-parent`, name `bots-board-<callerTabId>` sanitized to `<= 32` chars with a numeric suffix when a live name collides). The link process holds the launch's sole session lease with its own `hcTerminal` and PID, prints a concise status block with the clickable token `openUrl`, listens on no port, exits `0` after releasing its lease on `SIGINT`/`SIGTERM`/`SIGHUP`, and exits cleanly after retries when the target board disappears. Its health poll can be tuned with positive integers `BOTS_BOARD_LINK_POLL_MS` (default `2000`) and `BOTS_BOARD_LINK_MAX_MISSES` (default `3`); invalid values fail with an actionable error. `runner.ts` terminates the link in `finally` when the Bot exits; if spawning the link fails, the runner falls back to the wrapper PID lease so the Bot still launches. Plain-terminal direct foreground runs and nested subagents keep the wrapper PID lease, and managed `hc run --bg` runs (explicit `--bg`, async watcher launches and plain-terminal foreground `hc run --bg --json` + `hc attach`) acquire a lease bound to the spawned agent `hcTerminal` and PID after the launch returns, so the board follows the agent terminal until it finishes or is removed.
- **Reclamation**: the server checks leases on `hc events` (`finished`/`removed`) and on a periodic sweep whose interval shortens for small grace values. `hcTerminal` leases are reclaimed when the terminal is finished, removed or absent from live terminals (when `hc` is available), including `kind=board-link` terminals; PID-only leases are reclaimed when the PID is gone. When the last lease ends, the idle timer runs and its expiry invokes `controller.stop()`, closing HTTP/SSE/`hc events`, clearing timers, removing `server.json` and the start lock, and exiting `0` so `hc --rm` removes the board terminal.

## Ask for a decision

```sh
bots ask \
  --title "Choose the release scope" \
  --summary "Two options are ready for review." \
  --scope release-1 \
  --field "channel:select:Channel:stable,beta:required" \
  --field "notes:textarea:Notes:required" \
  --field "checks:multiselect:Checks:lint,tests:required" \
  --field "approve:boolean:Approve release:required" \
  --field "confirm_clean:boolean:已确认:required:default=true" \
  --field "tag_note:text:备注:default=v1:required" \
  --file .scratch/release/summary.md \
  --reply-to "$HC_TERMINAL_ID"
```

`--field` uses `name:type:label[:opt1,opt2][:required][:default=value]`. Supported types are `text`, `textarea`, `select`, `multiselect` and `boolean`. Select and multiselect fields require options; `text`, `textarea` and `boolean` accept an omitted options segment, empty `::` placeholder, and `required` / `default=value` in either order. `default=` values may contain colons (URLs, timestamps); a trailing `:required` or `:req` still marks the field required, and boolean defaults accept `true`/`false`. Defaults are validated against the field type and options. `--spec <file-or-json>` accepts a complete JSON form `{ "title", "summary", "scope", "replyTo", "fields": [...], "files": [...] }`; `fields` entries accept `name`, `type`, `label`, `required`, `options` and `defaultValue`. CLI options override scalar values from the spec and append additional fields.

`--file` validates that each path is an existing regular file and stores its canonical real path. The card preview endpoint only reads paths listed in that whitelist and caps each preview at 256 KiB.

`bots ask` writes the card atomically with mode `0600`, registers the current workspace with a running board and prints both text and `--json` output containing:

- `id` and `item` (the stored card),
- `url`: the direct `?token=<token>#item=<id>` link when the board is running, otherwise `null`,
- `boardRunning` and `replyTo`,
- `nextStep` and `guidance`: send the direct URL to the user, then wait for the `[BOARD_REPLY]` message.

When `url` is `null`, start the board with `bots board` (or `bots board --bg`) and share the printed link. Give the direct URL to the user as-is; the browser exchanges the token for an `HttpOnly; SameSite=Strict` cookie and removes the token from the address bar while keeping `#item=<id>`.

## CLI fallback: inbox

```sh
bots inbox ls [--status open|answered|all] [--json]
bots inbox show <id> [--json]
bots inbox reply <id> --answer "channel=stable" --answer "notes=Looks good" --answer "checks=lint,tests" --answer "approve=true" --json
bots inbox reply <id> --answers-json '{"channel":"beta","notes":"Later","checks":["tests"],"approve":false}' --no-send
```

`bots inbox reply` uses the same validation, atomic save and `hc send` delivery path as the web form. `--no-send` saves the answers without delivering. The delivered message starts with `[BOARD_REPLY] id=<id> scope=<scope>` and includes each answered field; newlines, backslashes and pipes in values are escaped as `\n`, `\\` and `\|`. If `replyTo` is busy (`working`), delivery stays queued without counting polling ticks as attempts; if it is blocked or exited, the card becomes `delivery_failed` and can be retried or forwarded to another live terminal.

## Web UI

The frontend source lives in `src/board-ui/` (Preact, `@xterm/xterm` + `@xterm/addon-fit`, and `marked` through a strict allowlist renderer in `src/core/board-markdown.ts`). `npm run build` bundles it offline into `skills/herdr-bots/scripts/assets/board/{index.html,app.js,styles.css}`; `assets/board/` is not maintained. Preact, xterm and marked are development dependencies only, so the packaged Skill remains zero-runtime-dependency and fully offline with no CDN fonts, scripts or styles.

- **Refined three-pane shell (Inbox-First Focus)**: a minimal top strip shows the current workspace/view title, SSE status dot, an "all hc terminals" switch and the inbox/Kanban toggle. The left sidebar brand header (`.c-side-brand`, aligned to the `52px` `.c-top-strip`) keeps four core views (pending, delivery failed, archived, all), workspace filtering and a blocked-terminal quick link that appears only when blocked terminals exist, and renders a compact tabular-numeric connection badge beside `herdr-bots` / `board`: calm cobalt when `activeSessions > 0`, subtle amber during the auto-shutdown countdown (`autoShutdown && activeSessions === 0 && shutdownAt`), and neutral muted for a persistent zero or auto-managed idle state. The badge updates live from SSE `lifecycle` without reloading and exposes the accessible `title`/`aria-label` text `{n} 个活跃连接维持看板运行（归零后 {sec}s 自动关闭）`, `0 个活跃连接（看板将在 {sec}s 内自动关闭）`, `0 个活跃连接（自动托管模式）` or `{n} 个活跃连接（常驻模式，不会自动关闭）`. The middle column lists compact two-line cards (status dot + title; workspace · bot · time/delivery state) navigable with `j`/`k`. The right focus canvas shows the card title, metadata, summary, and either the five-type decision form or the answered delivery receipt; `#item=<id>` selects the card and highlights it.
- **Forms and Markdown preview**: fields use hairline borders and `:focus-visible` rings without machine schema field-name noise. Attached files stay collapsed as chips; selecting one loads the whitelisted preview into a side-by-side Markdown pane in the focus canvas. The renderer accepts only safe semantic Markdown nodes and `http:`/`https:`/`mailto:`/relative links; raw HTML, scripts, iframes, event handlers and `javascript:`/`data:`/`vbscript:`/`file:` URLs never become DOM elements or attributes. Drafts survive SSE re-renders and are keyed per workspace/item.
- **Full Kanban**: a three-mode switcher opens on `hc tree` by default, with `状态列` (four status columns: Working, Needs Attention, Idle, Finished) and `Team / Run` one click away. `hc tree` builds a real parent-child forest from `hc` parent links through the shared pure `src/core/terminal-tree.ts` module: missing or `null` parents become roots, cycles break safely, siblings sort by `needs_attention > working > idle > finished` then address, rows draw vertical/horizontal connectors with collapse chevrons, status dots, title plus address pill, compact agent/where/turn/state metadata and inline open-ask badges, and finished-only root subtrees collapse into a bottom `已结束历史终端 (N)` section that expands in one click. Row clicks open the terminal inspector drawer while chevrons toggle collapse. Terminal data comes from `hc ls --all --json` plus `hc get` labels/dimensions and `hc events --json` updates over SSE; `kind=board` and `kind=board-link` terminals are filtered from every Kanban scope (and rejected by the terminal kill/rm API) while remaining visible to `hc ls`/`hc events` for lease reclamation. Registered workspace membership and parent links are retained so a restarted board still lists live bots, and terminal views carry `cols`/`rows` when `hc` reports them.
- **Terminal inspector drawer**: uses `@xterm/xterm` with `disableStdin: true` and `@xterm/addon-fit`, plus local Nerd Font fallbacks without external downloads. Live terminals open an authenticated `EventSource` to `GET /api/terminals/stream?id=<id>&history=200`, which validates the same cookie/Bearer auth and terminal ID as `/api/terminals/read` and clamps `history` to `0..2000`, then spawns a read-only `hc attach --observe --history <n> <id>` and emits SSE `meta` (`mode: live`, real `cols`/`rows` with `80×24` fallback), base64 `chunk` events carrying raw ANSI and split UTF-8 bytes losslessly, `size` events on dimension changes, `: ping` heartbeats, and `end` when the observer exits. Client disconnect, response error, observer exit and board stop terminate the observer (`SIGTERM`, escalated to `SIGKILL` after a short grace period) and clear heartbeat/termination timers and connection listeners. Finished terminals or snapshot-ended streams emit `meta` (`mode: snapshot`) + `end` (`reason: finished`) and fall back to `GET /api/terminals/read` (which returns the snapshot plus `cols`/`rows`). The drawer resizes xterm to true `cols × rows`, expands the terminal surface for smooth horizontal and vertical scrolling on `.terminal-surface-wrap`, and routes wheel input in capture phase through `src/core/terminal-scroll.ts`: `DOM_DELTA_PIXEL`/`LINE`/`PAGE` deltas normalize cleanly, horizontal wheel and `Shift + wheel` scroll the wrapper, upward wheel first returns the wrapper to the top and then scrolls xterm scrollback, downward wheel first returns xterm to `baseY` and then scrolls the wrapper down, and upward wheel pauses auto-follow until both layers return to the bottom while native scrollbar dragging and text selection stay intact. New chunks auto-scroll unless the user scrolled up; the drawer shows honest `LIVE · <cols>×<rows>` / `CONNECTING` / `RECONNECTING` / `SNAPSHOT` status and offers a `展开`/`收起` full-width toggle. `刷新` restarts the live stream or re-reads the finished snapshot; the copyable `$ hc attach <id> | 复制` command bar, lightweight label metadata and backend-guarded `kill`/`rm` actions remain. Press `Esc` to close the drawer or split preview.

## Launch integration

`bots resolve`, `bots run`, `bots team resolve` and `bots team run` accept `--board` and `--no-board`. `bot.jsonc` and `config.local.jsonc` settings (`defaults`, `bots[ref]`, `roles[team/role]`) accept `board?: boolean`; unset means automatic. CLI flags override configuration: `--no-board` disables and `--board` enables (when both are supplied the last one wins), then explicit config `false`/`true` for `defaults`, `bots[ref]` and `roles[team/role]`, then default automatic, which enables the board when a local `hc` is available. Without `hc`, or when disabled, launches fall back to the previous no-board behavior without error.

- **Top-level Bot mounting**: when enabled at top level, `bots run <bot>` / `bots team run <team>` ensures the unique `bots-board` is running and mounts the launched `hc` terminal with `--parent <boardTerminalId> --outlive-parent --no-notify` (both for `--bg` and foreground TTY launches), passing the non-sensitive base URL in `BOTS_BOARD_URL`. Stopping/restarting `bots-board` leaves these bots alive.
- **herdr-app Tab top-level launches**: a top-level launch whose caller `$HC_TERMINAL_ID` has a non-empty `labels["herdr.tab"]` from `hc get <id> --json` treats the current Tab as the agent root. Foreground `bots run` / `bots team run` runs the CLI directly in that Tab without an `hc run --bg` wrapper or `hc attach`, so its spawned subagents remain visible under the Tab, while ensuring the single detached `bots-board` (`--no-parent --outlive-parent --no-notify --rm`) and spawning one `kind=board-link` child terminal (`--parent <callerTabId> --no-notify --rm`, no `--outlive-parent`) that holds the lease and reports the board status/open URL. Multiple Tabs share the same detached board, so `activeSessions` tracks each live link independently (`0 -> 1 -> 2 -> 1 -> 0`) and the idle timer runs after the last link ends or is killed. Closing a Tab terminates its link automatically; exiting a Bot terminates its link in the runner `finally`. Explicit `--bg` keeps `--parent <callerTabId>` with its own agent-terminal lease and does not spawn an extra link. Plain terminals, SSH and tmux without `herdr.tab` keep the board mount and TTY attach behavior.
- **Child agent derivation**: launches detected inside a Bot/Team session (`BOTS_CURRENT_BOT`/`BOTS_CURRENT_TEAM`/`BOTS_CURRENT_ROLE`, or an `$HC_TERMINAL_ID` terminal whose `labels.kind` is `agent`) never override `parent` with the board. They keep the original parent Agent, `owner` label, and parent-child notifications, while still reusing the board and `BOTS_BOARD_URL`.
- **Foreground TTY auto attach**: a top-level launch without `--bg` in an interactive TTY (`process.stdin.isTTY && process.stdout.isTTY`) starts the agent via `hc run --bg --json --parent <boardId> --outlive-parent --no-notify ...` and immediately runs `hc attach --history 200 <id>` with inherited stdio. If the target exits immediately (`hc get` not live), its real output is printed from `hc read` and its real exit code returned. If `hc attach` returns while the terminal is still `live` (user `Ctrl+\` detach), the command returns 0 and prints a one-line reconnect hint with `<id>` and `hc attach <id>`. Non-TTY launches fall back to direct foreground spawn.
- **`resolve` stays strictly read-only**: it reports `board.action` (`reuse`, `will-start`, `disabled`), `reason`, `topLevel`, `mount` (`board`/`agent`/`null`), `parent`, `attach`, `attachCommand`, `boardParent` (always `null` because `bots-board` starts detached), planned `link` metadata (`{ name, parent }` for a top-level foreground `herdr-app` Tab launch, otherwise `null`) and the `hcTerminal` id when reusing, without writing files or launching terminals (read-only `hc` queries supply discovery and planned names).

## Security model

- Default bind address `127.0.0.1`; high-entropy token stored with mode `0600`.
- Browser authentication exchanges `?token=` for an `HttpOnly; SameSite=Strict` cookie and redirects to `/` while keeping the fragment.
- Every `/api/*` route except the minimal `GET /api/health` (`{ ok, pid, home, port, activeSessions, autoShutdown, idleGraceMs, shutdownAt, lifecycle }`) requires a valid cookie or `Authorization: Bearer <token>`. Terminal kill/rm endpoints reject remote addresses, the board terminal and `kind=board-link` terminals, in addition to the UI hiding them from Kanban.
- Mutating requests check `Origin` and `Sec-Fetch-Site` against the local origin (`publicUrl` origin is also allowed) to prevent cross-site request forgery from another page.
- File previews accept only paths listed in the card's `files` whitelist, re-check `realpath` equality and enforce the preview size limit. Markdown documents render through an allowlisted node renderer with no unsanitized HTML injection.
- All `hc` invocations use argument arrays; no command string is assembled through a shell.
- No global configuration files are read or written. State stays inside the selected workspace `.herdr-bots/` directory; the board never falls back to `~/.config/herdr-bots` or silently to `~/.herdr-bots`.
