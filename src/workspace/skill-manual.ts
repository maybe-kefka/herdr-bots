import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runtimeEntries } from "../config/runtime-entries.js";
import { sessionVisibility, type SessionPromptProfile } from "./session-profile.js";
import { readSessionRules, sessionRuleSections } from "./session-rules.js";
import { fullManual as compose, managedCommands } from "@herdr-bots/cli/skill-manual";

const managed = ", and works without the board";

function fullManual(): string {
  const boardGuide = pathToFileURL(join(runtimeEntries().referencesDir, "board.md"));
  return compose({
    access: "Live policy and the current Owner epoch govern access.",
    decisions: `| User decision or form | \`bots board status --json\` / \`bots resolve <bot> --json\` | \`bots ask ...\` and \`bots inbox\` (online or offline) |
`,
    previews: `| Board artifacts | \`bots artifact ls --json\` | \`bots artifact add <path-or-url> --name <slug>\` or \`bots ask --artifact <id>\` |
`,
    managed,
    supervision: ` The supervisor tracks each Task separately.`,
    protectedTargets: `board/`,
    protectedKinds: `board/board-link, `,
    delivery: ` Cross-Task Worker reports appear in the Timeline while awaiting selection.`,
    setup: `bots setup --home . --with-supervisor --with-router --with-inspector
bots task handlers --home . --json
bots task ls [--all] [--status all|working|waiting|done] [--json]
bots task create --title <text> [--prompt <text>] --handler <name> [--workspace <dir>] [--cwd <dir>] [--parent-task-id <id>] [--json]
bots task use [<id> | --clear] [--json]
bots task show [<id> | --task-id <id>] [--json]
bots task handoff <handler> [--task-id <id>] [--workspace <dir>] [--cwd <dir>] [--force] [--json]
bots task reply [--task-id <id>] [--ack <eventId>]... (--message <text> | --result <text> | --blocked <text>) [--json]
bots task done [--task-id <id>] [--result <text>] [--json]
bots task followup <id> --message <text> [--json]`,
    templates: `Handlers include \`--with-supervisor\` (rw spawn=self, resident delivery/coordination/review) and \`--with-router\` (ro spawn=false, per-task routing). Other bots`,
    toolFields: `\`ctx.boardUrl\`, `,
    guides: `## Ask the user on the board

- **User decisions.** Whenever the next step requires a user decision, choice, approval or confirmation, send a structured \`bots ask\` with explicit fields or options (\`--title\`, \`--summary\`, \`--scope\`, \`--reply-to\`, repeatable \`--field\`, \`--file\`, \`--spec\`). In direct sessions share the returned \`url\` if available. Offline, share the Ask ID and use \`bots inbox\`. Wait for \`[BOARD_REPLY]\`. \`--field\` uses \`name:type:label[:opts][:required][:default=value]\` (\`text\`, \`textarea\`, \`select\`, \`multiselect\`, \`boolean\`; non-option types may omit options and order \`required\`/\`default=\` freely).
  - For one choice, run \`bots ask --title "Release channel" --field "channel:select:Channel:stable,beta:required"\`
  - For multiple choices, run \`bots ask --title "Release checks" --field "checks:multiselect:Checks:lint,tests,build:required"\`
- **Task Asks.** For per-task Owners and running bound Workers in the current ownerEpoch, \`bots ask\` inherits \`$BOTS_TASK_ID\`. Resident Owners use the selected Task or override once with \`bots ask --task-id <id>\`. For a standalone Ask, first clear the selection with \`bots task use --clear\` or keep it and pass \`bots ask --no-task\` for one call. Timeline and inbox share a single answer. The Board and offline inbox share a single delivery claim. The Ask stays \`delivering\` during busy or draft waits. By default \`[BOARD_REPLY]\` returns directly to the asker, including a bound team leader. Workers still report \`[RESULT]\` or \`[BLOCKED]\` to their starter. Other delegates escalate missing decisions to their starter. Former Owners and inactive or stale Workers cannot create task Asks.
- **Board artifacts (\`bots artifact\`):** Register local HTML prototype directories, screenshot folders, Markdown reports or http/https preview URLs with \`bots artifact add <path-or-url> [--name <slug>] [--title <text>] [--scope <slug>] [--entry <relpath>] [--home <dir>|-g] [--json]\`, list with \`bots artifact ls [--scope <slug>]\`, and remove metadata only with \`bots artifact rm <id>\`. Metadata is stored atomically per workspace under \`.herdr-bots/runtime/board/artifacts/<id>.json\` (\`0600\`); \`--name <slug>\` updates the same readable id and refreshes \`updatedAt\` while keeping \`createdAt\` and \`readToken\`. Local artifacts stream zero-copy from \`/a/<readToken>/...\` with \`Content-Security-Policy: sandbox allow-scripts allow-forms\` (an opaque null origin with \`allow-same-origin\` omitted), \`X-Content-Type-Options: nosniff\`, \`Referrer-Policy: no-referrer\`, \`Cache-Control: no-store\`, bounded entries/text/file size and per-request path/realpath checks. Link artifacts to an ask card with repeatable \`bots ask --artifact <id>\` or \`--spec\` \`artifacts\`; the board Web UI adds a \`制品\` view and \`#artifact=<id>\` direct links, and the inbox renders inline collapsible previews while keeping form drafts.
- **CLI fallback and TUI (\`bots inbox\`):** Bare \`bots inbox\` opens the lightweight packaged inbox TUI in a terminal (status bar, OSC 8 links, OSC 0/2 title alerts, pending/all inbox, \`w\` scope and five field types with draft protection), discovering a running board or using offline workspace items; non-TTY exits clearly and \`bots inbox ls/show/reply\` stays scriptable with shared validation, atomic save and \`hc send\` delivery. In a \`herdr-app\` Tab, the foreground runner keeps the current terminal and holds its own lease while connected. An explicitly launched internal \`kind=board-link\` terminal holds a separate lease and opens this TUI focused on the current Bot tree. Non-TTY output, \`BOTS_BOARD_LINK_PLAIN=1\` or terminals below 40×10 print the plain status block with \`openUrl\`. Delivering Web UI cards mark \`看板离线 · 重连中\` while SSE drops and clear the notice after reconnect. Web UI adds a \`文件\` view with lazy browsing/preview (\`ETag\`/304 SWR, SSE lease-bound watch batches/overflow/degraded states with manual refresh, restored expansions, memory preview LRU hot reload, virtualized keyboard tree, context menus) and one preview modal from directory hover/context menus and the preview header that opens an interactive \`TerminalDrawer\` in the current view; it also adds a session-lease popover on the connection badge to jump into \`hc tree\` and open live terminal drawers, split file previews (2 MiB text/Markdown/code and 32 MiB images with lightbox), and guarded terminal actions; \`POST /api/terminals/batch-clean\` cleans only explicitly selected local terminals (finished direct \`rm\`, live \`kill\` then wait/retry before \`rm\`), blocks board items and selected live parents with unselected live descendants, and reports per-item results. The terminal drawer shows a high-contrast blinking bar cursor only in interactive mode, hiding it in observe/snapshot mode without touching remote DECTCEM control.
- **Liveness and anti-stall (\`bots board\`):** The single-instance board reuses live \`hc\` snapshots/events and open asks, persisting state in labels \`bots.inbox_seq\`, \`bots.progress_seq\`, \`bots.nudged_seq\`, \`bots.stalled_seq\`, \`bots.state\` and \`bots.run_stalled_sig\` so restarts resume without duplicate notices. Local delegated \`kind=agent\` nodes with a local \`owner\` or \`reply_to\` and unresolved input (numeric \`inbox_seq > progress_seq\`) that stay idle/done accumulate the debounce window; working, blocked and error states do not. Once the node's waiting set is empty — no pending collaboration delivery, no live unfinished child agent owned by it, no live \`kind=job\` terminal owned by it, no live local terminal whose \`reply_to\` points at it, and no open ask with \`replyTo\` naming it — the board sends one \`[HARNESS_NUDGE]\` to the node (marking \`nudged_seq\`), then after another stable window one \`[STALLED]\` to its local report target (\`owner\`, else \`reply_to\`) while marking \`stalled_seq\`. A delegate with unresolved input that finishes or errors sends immediate \`[CRASHED]\` with \`exit=<exitCode|reason>\`. A run with at least two live delegated members, all stably idle and with no pending collaboration delivery, running job or open ask, where at least one member has not closed to the run leader, sends one signature-deduplicated \`[RUN_STALLED] run=<runId>\` to the leader or its owner. \`CreateBoardServerOptions\` accepts \`livenessEnabled\` (default true), \`livenessIdleDebounceMs\` (default 5000 ms) and \`livenessCheckIntervalMs\` (default 1000 ms); timers call \`unref()\` and clear on stop, \`GET /api/liveness\` exposes \`enabled\` and diagnostics, delivery failures are recorded once and not retried every tick, and \`--no-board\` disables centralized monitoring while \`reply\`/\`send\`/\`close\`/\`exec\` keep working.
- **Board lifecycle & config (\`bots board\`):** Start the persistent service explicitly with \`bots board\` (foreground) or \`bots board --bg\`. Check \`bots board status --json\` and stop with \`bots board stop --json\`. \`bots board web\` and \`bots board tui\` start or reuse the service and open the Web UI or terminal inbox. Both print a link without a TTY (\`BOTS_BOARD_NO_OPEN=1\` disables browser launch).
  - \`bots run\` and \`bots team run\` only discover a running Board. They register the workspace, expose \`BOTS_BOARD_URL\` and acquire leases as needed. Otherwise they run silently offline with native foreground interaction. \`--no-board\` or \`board: false\` skips discovery and connection. \`bots task\`, \`bots ask\`, \`bots inbox\` and \`bots artifact\` work locally. A running Board adds direct links, notifications, digests and Web previews.
  - Configure top-level \`board: { host, port, publicUrl, defaultWorkspace }\` in \`.herdr-bots/config.local.jsonc\` (\`host\` accepts \`iface:<name>\` via Node \`os.networkInterfaces()\`); precedence is CLI flags > \`BOTS_BOARD_HOST\`/\`PORT\`/\`PUBLIC_URL\` > workspace \`board\` > defaults (\`127.0.0.1:4317\`). Each board process serves startup snapshots of \`index.html\`/\`app.js\`/\`styles.css\` and reports \`staleBuild\` and \`sessions\` on \`/api/health\`, \`/api/items\` lifecycle, SSE \`ready\`/\`lifecycle\` and \`bots board status\`, prompting a restart with \`bots board stop && bots board --bg\` when those assets or its running backend module change on disk. Board starts with \`defaultWorkspace\` equal to its host workspace; configure \`board.defaultWorkspace\` (relative paths resolve from the config file, \`null\` clears) or switch it and add/remove registered workspaces through \`GET /api/workspaces\`, \`POST /api/workspaces/{register,remove,default}\` and the sidebar; only registration changes, user files stay untouched, stale entries remain removable, failures keep the previous valid boundary, and the personal workspace is only used when explicitly chosen. The sidebar accordion groups tasks, inbox, artifacts, the global terminal tree and workspaces; workspace pages offer \`Bots & Teams\`, \`文件\` and \`Teams / Run\` tabs at a shared 1240px alignment, and \`快捷启动\` is a two-column target modal with live resolve preflight and terminal/async-dispatch submit. \`resolve\` stays strictly read-only. See the [Board guide](${boardGuide.href}) for full Web UI, interactive terminal, mount modes and security details.

## Create bots and teams

\`\`\`sh
bots init <name> [--local] [--template router|supervisor|coordinator|implementer|inspector] [--mode ro|rw] [--spawn false|true|self|global|<allowlist>] [--description <text>]
bots task handlers [--json]
bots team ls [--json]
bots team init <team> [--bot <bot-ref>] [--local]
bots team show <team> [--json]
bots team resolve <team> [--role <role> | --all] [--cwd <dir>] [--json]
\`\`\`

Declare \`taskHandler: { session: "resident"|"per-task", capabilities: [...] }\` in \`bot.jsonc\` to accept Tasks. The Board and \`bots task handlers --json\` share the live catalog.

1. **Choose a Handler.** Inspect \`workspaces[]\` (all registered paths, \`defaultWorkspace\` first), even for an empty project. Prefer the target's \`ownHandlers\`. If none fit, its \`defaultFallbackHandlers\` list the default workspace's declarations. Creation requires \`--handler\`, even for \`router\`. Use \`--workspace\` to disambiguate names. The Task Feed restores the last valid selection or picks the first available Handler. Confirm the Handler before publishing.
2. **List Tasks.** New tasks start in \`working\`. Humans see all tasks. Agents see active ownership by terminal or a resident match on workspace, Bot name and cwd. Use \`bots task ls --all\` for all Owners. Status filtering is independent.
3. **Delegate.** \`bots task\` and the Board share \`runtime/board/tasks/<id>/\`. Launches pass \`BOTS_TASK_ID\` and \`BOTS_TASK_DIR\`. Only the current Owner among agents may dispatch (\`bots run <bot> --task-id <id>\` or \`bots team run <team> --task-id <id>\`), hand off, post task replies or close. A team binds only its leader.
4. **Hand off.** To borrow a Handler, run \`bots task handoff <handler> --task-id <id> --workspace <defaultWorkspace> --cwd <targetWorkspace>\`. The source supplies the definition. Choose an existing directory within the original, target or registered workspaces outside internal Bot, Team and runtime directories. Without \`--cwd\`, a task at the outgoing Owner's workspace root moves to the new Handler's root. Other tasks keep their cwd. Follow-ups and retries reuse that directory. Check \`bots task show --task-id <id>\` for \`delivery=queued\` and the delivery ID. Only a confirmed missing or exited Owner triggers recovery. A cwd different from the Handler workspace gets a fresh terminal. Cross-workspace Bot session data stays separate. Handoff increments \`ownerEpoch\` and detaches the previous Owner. Running Workers require \`--force\` to archive their bindings.

### Switch Tasks as a resident Owner

Use \`bots task use <id>\` to select a Task for this terminal, workspace and Owner epoch. It returns unread event bodies and IDs and marks the events read. Add \`--json\` for structured output. Inspect with \`bots task use\` and reset with \`bots task use --clear\`. A valid selection supplies the ID for \`bots task show\`, \`reply\`, \`handoff\`, \`done\`, \`bots ask\`, \`bots run\` and \`bots team run\`. Explicit \`--task-id <id>\` overrides only one call. Successful handoff or completion clears the matching selection (even if stale) and preserves read history. Select a reopened Task again.

Events for the selected Task arrive immediately. Other Tasks retain Owner-bound \`[TASK]\`, \`[TASK_FOLLOWUP]\`, \`[BOARD_REPLY]\` and bound Worker \`[RESULT]\` or \`[BLOCKED]\` in their own Timelines. With a running Board, once idle with jobs and deliveries clear, expect a single \`[TASK_DIGEST]\` listing IDs, titles, counts and types for that batch. Delivery of another Task or a digest makes the selection stale. Reselect or specify an ID before writing.

Switch to each listed Task in turn. Until selection, the digest replaces individual reminders. Reading leaves responses pending. Use \`--ack <eventId>\` on replies for events you address, including events read this turn.

### Follow a Task

Open \`#task=<id>\` from the Task Feed or choose \`查看任务\` on a linked inbox Ask. It opens the Task detail and updates the link. A notice appears if the Task is unavailable. The header and card distinguish an active Worker, a pending Ask and verified Owner activity. A busy shared terminal with uncertain attribution is labeled as shared. Read the description and attachments above the Timeline. Scroll up to reveal \`回到底部\` above the floating composer. The publishing and follow-up fields both accept paste, drop and file selection (PNG/JPEG/WebP/GIF, plain text, Markdown, JSON or PDF, up to six nonempty files, 5 MiB each, 8 MiB total). Scroll the tags horizontally. Each follow-up keeps its own files and can contain just attachments. Sending on a closed Task reopens it. Check the file paths in \`[TASK_FOLLOWUP]\`.

Descriptions, follow-ups, Owner and Worker messages, results, blockers, closing notes and conclusions render as safe Markdown. Longer blocks show the first three lines. Use \`展开全文\` or \`收起\` to toggle. Short blocks stay visible.

Event Flow shows verified Pi, Codex, AGY or custom adapter steps. Expand older steps and tool details. The last two completed steps and active tools remain visible until completion, then the process folds above the conclusion. Missing or ambiguous steps show \`工作中…\` while running. Start new sessions for launch identification. Pi isolates fresh dedicated background runs under \`task-runs/<UUID>\` or Team role directories. Explicit continuation retains native selection.

For \`GET /api/terminals/transcript?id=<terminal>\`, the drawer opened from an avatar, name or terminal ID shows a bounded terminal-wide summary, potentially spanning Tasks. Event Flow adds \`taskId\` and \`roleId\`. The server admits only verified Task segments for a resident Owner. Other Tasks, unknown input, truncated boundaries and compaction end attribution. Raw resident streams stay outside the Timeline.

### Reply as the current Owner

If connecting to an older Board, update it, restart and reload the page first. Older versions may treat a message as a result or ignore explicit acknowledgements. Setup preserves existing Supervisor files, so merge template changes and start fresh sessions for new instructions.

Acknowledge assignment and \`[TASK_FOLLOWUP]\` promptly with \`bots task reply --task-id <id> --message "<update>"\`. Only the current Owner of an open Task can send this progress update. It needs no immediate answer and preserves \`working\` or \`waiting\`. For an answer, send a structured \`bots ask\`. Use exactly one nonempty reply option per call. Use \`bots task reply --result\` for milestone or final delivery, \`--blocked\` to escalate a blocker to the user and \`bots task done\` to close. Per-task Owners may inherit \`$BOTS_TASK_ID\`.

A Worker reports blockers to its starter. The Owner can resolve, close or reassign the work. Reports remain in the Timeline. A Task waits for an explicit Owner escalation or unanswered Asks. Check **all** open Asks in this epoch before expecting work to resume.

Each assignment, handoff, resumption, user follow-up and current Worker completion or blocker needs a response, even after dispatch. Copy \`event_id\` from \`[TASK]\`, \`[TASK_FOLLOWUP]\`, bound Worker reports or reminders. A follow-up that restarts the Owner can carry a second \`resume_event_id\`. Include it if handling both events.

Use \`bots task reply --task-id <id> --ack <eventId> --message "<update>"\` to address just that event. All three reply modes accept \`--ack ev-1 --ack ev-2\` or \`--ack ev-1,ev-2\`. For \`POST /api/tasks/:id/reply\`, add \`"ackEventIds":["ev-1","ev-2"]\`. Empty lists and malformed IDs fail. Duplicate IDs count once. Only pending IDs in this Task and epoch count, even if none match.

Without \`--ack\`, replies and the Owner's own Asks acknowledge only events confirmed delivered to that terminal before its current working turn. In-flight, same-turn or uncertain deliveries stay pending. Review \`bots task show --task-id <id> --json\` and respond explicitly when needed. Timeline receipts store the actual IDs. Legacy responses without receipts retain Timeline order. Handoff starts a new epoch and closing clears all.

With a running Board, a local live Owner idle/done for 9 seconds gets at most one \`[HARNESS_NUDGE] task_id=<id> | event_id=<eventId>\` per pending event, including across restarts. Own jobs and pending deliveries in either direction defer it. Inspect \`GET /api/liveness\` for \`ownerIdleDebounceMs\` and \`ownerTasks\` (Task, epoch, event, target, reason, state, timing or error). An explicit \`livenessIdleDebounceMs\` overrides both Owner and delegate windows. An \`unknown\` send may have been lost. Check the terminal and Timeline and respond manually if needed. The Board preserves the claim to avoid duplicates.`,
  });
}

export const BOTS_SKILL_MANUAL = /* @__PURE__ */ fullManual();

export function renderManual(profile?: SessionPromptProfile): string {
  if (!profile) return fullManual();

  const visible = sessionVisibility(profile);
  const sections = sessionRuleSections(visible, readSessionRules());
  const facts = [
    profile.audience, profile.taskRole, profile.taskId && `task=${profile.taskId}`, profile.mode, profile.cli,
    profile.team && `${profile.team.team}/${profile.team.role}`,
    `spawn=${profile.spawnSummary}`, `board=${profile.boardEnabled}`,
  ].filter(Boolean).join(" · ");
  return [
    "# bots manual (herdr-bots) — Active session",
    facts,
    "Use `bots <command> --help` for exact flags or `bots --skill --all` for the full manual.",
    ...(visible.owner ? [
      "`bots task ls` lists your own tasks by default. Use `bots task ls --all` for all Owners.",
    ] : []),
    ...sections.map(({ heading, body }) => `## ${heading}\n\n${body}`),
    managedCommands(managed),
  ].join("\n\n") + "\n";
}
