# Kanban and ask board

The board is a single-instance, zero-dependency local web UI with two views: a live Kanban of local `hc` terminals and an ask/inbox queue for structured user decisions, approvals and forms. It works with Node.js 20+ and `hc`; no browser is required because `bots inbox` provides the full CLI fallback.

## Start, inspect and stop

```sh
bots board            # start in foreground (default action: start)
bots board --bg       # start or reuse via hc run --bg
bots board status --json
bots board stop --json
```

Options for `start` (default) are `--home <dir>`, `-g/--global`, `--host <addr>` (default `127.0.0.1`), `--port <number>` (default `4317`), `--bg`, `--public-url <baseUrl>` and `--json`. `status` and `stop` accept workspace selection and `--json`.

- The board listens on `127.0.0.1:4317` by default. Use `--public-url` when a reverse proxy or SSH tunnel exposes another base URL for direct item links.
- Only one healthy board runs on the machine. Discovery first checks the current workspace `.herdr-bots/runtime/board/server.json` and `GET /api/health`, then uses `hc ls --label kind=board --json` plus `hc get` to locate a live board in another workspace and read its `0600` `server.json`. If neither finds an instance, the default port health endpoint is probed for a foreground board started outside `hc`.
- A foreground board started inside an `hc` terminal temporarily labels that terminal with `kind=board`, `board_home`, `board_port`, `board_host` and `board_mode=foreground` so other workspaces reuse and register with it; graceful stop restores the previous labels. A port conflict waits briefly for the winning instance and reuses it instead of reporting a second board.
- Multiple workspaces register with the single instance through `POST /api/workspaces/register`. Card files stay in each workspace at `.herdr-bots/runtime/board/items/<id>.json`.
- The background process uses the fixed `hc` terminal name `bots-board` with `--no-parent --no-notify --outlive-parent --rm`. The auth token stays in `0600` `server.json` and is never placed in `hc` labels or process arguments.
- `--bg` without `hc` falls back to a detached Node process. `stop` calls the authenticated shutdown endpoint, waits for the process to exit, removes stale `server.json` files and cleans up finished board terminals. If the board process is still running and healthy after the timeout, `stop` keeps `server.json` and returns `stopped: false`, `running: true` with the pending PID.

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
  --field "owner:text:Owner:default=release-bot" \
  --file .scratch/release/summary.md \
  --reply-to "$HC_TERMINAL_ID"
```

`--field` uses `name:type:label[:opt1,opt2][:required][:default=value]`. Supported types are `text`, `textarea`, `select`, `multiselect` and `boolean`. Select and multiselect fields require options. Defaults are validated against the field type and options. `--spec <file-or-json>` accepts a complete JSON form `{ "title", "summary", "scope", "replyTo", "fields": [...], "files": [...] }`; `fields` entries accept `name`, `type`, `label`, `required`, `options` and `defaultValue`. CLI options override scalar values from the spec and append additional fields.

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

The single-page app lives in `assets/board/` and is mirrored into `skills/herdr-bots/scripts/assets/board/` by `npm run build`.

- **Header**: primary workspace, registered workspaces, SSE status, pending badge and a checkbox to switch between the current workspace (default) and all local `hc` terminals.
- **Kanban**: columns Working, Needs Attention, Idle and Finished. Terminal data comes from `hc ls --all --json` plus `hc get` labels and `hc events --json` updates over SSE. Selecting a card opens a drawer with live `hc read` output, all labels, a copyable `hc attach <id>` command and kill/rm actions.
- **Ask / Inbox**: `open` items and `delivery_failed` items stay pinned at the top. Links with `#item=<id>` expand and highlight the matching card. Cards preview whitelisted files, render all five field types with required validation, and atomically save answers before delivering `[BOARD_REPLY]`. Delivery state moves through `delivering`, `delivered` or `delivery_failed`; failed deliveries offer retry and forwarding to a live terminal.

## Launch integration

`bots resolve`, `bots run`, `bots team resolve` and `bots team run` accept `--board`. `bot.jsonc` and `config.local.jsonc` settings (`defaults`, `bots[ref]`, `roles[team/role]`) also accept `board?: boolean`, default `false`; config layers override the bot manifest baseline and the CLI flag enables it explicitly.

- `resolve --board` stays strictly read-only: it reports `board.action` as `reuse` or `will-start` without spawning processes or writing files.
- `run --board` idempotently ensures the unique board is running before launching the agent and passes the non-sensitive base URL in `BOTS_BOARD_URL`. The token is never included in the environment or `hc` arguments; `bots ask` reads it from the `0600` `server.json` or discovers it through `hc`.

## Security model

- Default bind address `127.0.0.1`; high-entropy token stored with mode `0600`.
- Browser authentication exchanges `?token=` for an `HttpOnly; SameSite=Strict` cookie and redirects to `/` while keeping the fragment.
- Every `/api/*` route except the minimal `GET /api/health` (`{ ok, pid, home, port }`) requires a valid cookie or `Authorization: Bearer <token>`. Terminal kill/rm endpoints reject remote addresses and the board terminal itself, in addition to the UI hiding them.
- Mutating requests check `Origin` and `Sec-Fetch-Site` against the local origin (`publicUrl` origin is also allowed) to prevent cross-site request forgery from another page.
- File previews accept only paths listed in the card's `files` whitelist, re-check `realpath` equality and enforce the preview size limit.
- All `hc` invocations use argument arrays; no command string is assembled through a shell.
- No global configuration files are read or written. State stays inside the selected workspace `.herdr-bots/` directory; the board never falls back to `~/.config/herdr-bots` or silently to `~/.herdr-bots`.
