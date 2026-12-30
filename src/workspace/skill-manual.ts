import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runtimeEntries } from "../config/runtime-entries.js";
import { sessionVisibility, type SessionPromptProfile } from "./session-profile.js";
import { readSessionRules, sessionRuleSections } from "./session-rules.js";

const managedCommands = `## Run managed commands

\`bots exec [--name <name>] [--cwd <dir>] [--scope <scope>] [--wait] [--timeout <sec>] [--home <dir>|-g] [--json] -- <cmd...>\` runs slow builds, tests, servers and interactive commands in the background by default. The command runs without a shell; \`--\` separates it from subcommands and preserves argument/encoding fidelity on Linux and Windows. Logs and atomic JSON metadata live per job under \`<home>/.herdr-bots/runtime/jobs/\` (directory 0700, files 0600 or platform equivalent) with fields \`jobId\`, \`name\`, \`cwd\`, \`argv\`, \`owner\`, \`scope\`, \`runId\`, \`hcTerminal\`, \`pid\`, \`status\` (\`running\`/\`exited\`/\`stopped\`/\`failed\`), \`exitCode\`, \`signal\`, \`startedAt\`, \`finishedAt\` and \`logFile\`. With \`hc\` it launches \`hc run --bg --rm --json\` with labels \`kind=job\`, \`job=<jobId>\` and available \`owner\`, \`scope\`, \`run\`; it is visible under the parent as a child and belongs to the parent's active waiting set, then auto-removes its terminal on exit with no \`finished\` residue. On exit a live local owner receives one line: \`[JOB] id=<jobId> name=<name> exit=<code|signal> log=<logPath>\`.

- \`--wait\` waits and relays the exit code plus a log summary; \`--timeout <sec>\` (default 180, 0 waits forever) returns 124 while the job keeps running. Startup failures and missing commands fail clearly.
- \`bots exec ls [--all] [--json]\` merges live and recent (24 h) records with liveness reconciliation; \`bots exec log <job-id> [--tail <n>] [--json]\` prints full or tailed output; \`bots exec stop <job-id> [--json]\` checks caller ownership and target identity, gracefully terminates, updates metadata and keeps the log. Stop refuses cross-session, remote, unrelated/protected or stale targets and invalid ids.
- Every subcommand accepts \`--home <dir>\`/\`-g|--global\` and \`--json\`, and works without the board.`;

function fullManual(): string {
  const { referencesDir } = runtimeEntries();
  const guide = (name: string) => pathToFileURL(join(referencesDir, name));
  const sessionsGuide = guide("adapters.md");
  const adapterGuide = guide("how-to-adapt-new-cli.md");
  const teamGuide = guide("choosing-a-team.md");
  const setupGuide = guide("install-and-setup.md");
  const botGuide = guide("authoring-bots.md");
  const teamsGuide = guide("teams.md");
  const boardGuide = guide("board.md");
  return `# bots manual (herdr-bots)

Use \`bots <command> --help\` for exact flags. In a launched session, run \`bots\` directly. In a project shell, substitute \`node .agents/skills/herdr-bots/scripts/bots.mjs\`. Review workspace adapter code before diagnostics or previews. Node executes it with your permissions.

\`bots resolve\` previews \`sessionProfile\` and the planned \`sessionRulesPath\` without writing files. Pi, Codex and AGY use the same session rules. The reserved \`BOTS_SESSION_PROFILE\` summary tailors \`bots --skill\` to the active session. Live policy and the current Owner epoch govern access. Outside a session or with \`bots --skill --all\`, you get the full manual.

## Choose the next command

| Task | Inspect first | Act |
| --- | --- | --- |
| Scoped work | \`bots resolve implementer --cwd . --json\` | \`bots run implementer --cwd .\` |
| Coordinate one assignment | \`bots resolve coordinator --cwd . --json\` | \`bots run coordinator --cwd .\` |
| Local or peer bot | \`bots resolve <bot-ref> --cwd . --json\` | \`bots run <bot-ref> --cwd .\` |
| Team | \`bots team resolve <team> --all --cwd . --json\`, then preview the leader without \`--all\` | \`bots team run <team> --cwd .\` |
| Allowed child in this run | \`bots resolve --role <role> --cwd . --json\` | \`bots run --role <role> --cwd .\` |
| User decision or form | \`bots board status --json\` / \`bots resolve <bot> --json\` | \`bots ask ...\` and \`bots inbox\` (online or offline) |
| Visible skills and tools | \`bots skills ls --json\` / \`bots tools ls --all --json\` | \`bots skills read <name> [subpath]\`, \`bots tools show <name>\`, \`bots tools run <name> --input <json>\` |
| Board artifacts | \`bots artifact ls --json\` | \`bots artifact add <path-or-url> --name <slug>\` or \`bots ask --artifact <id>\` |
| Managed commands | \`bots exec ls --json\` / \`bots exec log <job-id> --tail 20\` | \`bots exec [--name <name>] [--wait] -- <cmd...>\`, \`bots exec stop <job-id>\` |
| Report, route or close | \`bots reply --help\` / \`bots send --help\` / \`bots close --help\` | \`bots reply --result "<text>"\`, \`bots send <target> [message]\`, \`bots close <target...> [--tree]\` |

These examples start interactive sessions. For delegated work, add the handoff flags below to **both** commands. Check the plan before launching. Bare \`bots\` prints help.

${managedCommands}

## Delegate and verify

Confirm authorization, a direct owner and one writer per shared target. The supervisor tracks each Task separately. The coordinator handles one assignment independently or as a team leader and verifies deliverables before acceptance. Keep rework with the original assignee and scope.

Spawn policy: \`bot.jsonc\` \`spawn\` is \`false\`/\`true\`/\`"self"\`/\`"global"\` or an allowlist of bot names and \`team:<name>\`; local config \`bots.<ref>.spawn\` can override or append a workspace map (\`.\`, \`global\`, peer alias or path). Runtime checks both the live caller policy and propagated \`BOTS_CURRENT_SPAWN\`, blocks \`ro\` spawning \`rw\`, and rejects cwds inside \`.herdr-bots/{bots,bots.local,teams,teams.local,runtime}\`.\n\n[Choosing a team](${teamGuide.href}) covers when to split, how to check contracts and how to recover a partial delivery. In an active team, skip setup and follow [First assignment](${teamGuide.href}#first-assignment). Check \`bots team show "$BOTS_CURRENT_TEAM"\`, \`BOTS_CURRENT_ROLE\`, \`BOTS_TEAM_SPAWN\` and \`BOTS_TEAM_RUN_ID\`. Use only allowed roles or child teams (\`team:<name>\`), which run with a fresh run ID, \`BOTS_PARENT_TEAM_RUN_ID\` and \`BOTS_TEAM_CHAIN\` cycle checks. Find contracts in \`BOTS_TEAM_DIR\`.

\`\`\`sh
bots resolve reviewer --cwd . --bg --async --scope review-v1 --task "Check the diff and report evidence" --json
bots run reviewer --cwd . --bg --async --scope review-v1 --task "Check the diff and report evidence" --json
\`\`\`

1. Check \`home\`, \`cwd\`, \`mode\`, \`launch\`, \`cliCommand.trust\`, \`cliCommand.context\` and \`watcher.owner\`. Use \`--brief <file>\` for longer instructions. Keep secrets out of arguments.
2. Save the launch receipt separately. Record \`scope\`, \`owner\`, \`target\`, \`watcher\` and actual team \`runId\`. A top-level preview ID is provisional. \`pending\` means queued. Yield when only waiting remains.
3. On notification, inspect \`hc get <target>\` (and \`hc read <watcher>\` when launched with \`--watch\`). Successful submission is silent inside hc. \`sent\` confirms delivery. For \`delivery=blocked\`, let the operator handle the prompt in the original terminal. The watcher resumes on idle within \`--blocked-timeout\` (default 300 seconds). Inspect the original IDs before retrying failed or uncertain delivery.
4. Finish and verify agreed files before reporting. Use \`bots reply --result "<summary>"\` for one scoped \`[RESULT]\` with evidence and limits or \`bots reply --blocked "<reason>"\` for \`[BLOCKED]\`; it resolves \`--to\` > \`labels.reply_to\` > \`labels.owner\`, rejects self/remote/board/non-live targets, wraps \`--file\` paths as \`ref=\` and updates \`bots.inbox_seq\`, \`bots.progress_seq\` and \`bots.state\` on confirmation. Add \`--stdin\` for multiline bodies and \`--json\` for a receipt. Keep the same owner.
5. Verify actual outputs and exit codes. Use \`bots send <target> [message] [--handoff]\` for same-run pipeline/mesh peers or parent rework; exact address wins, then role, then scope or name within your collaboration boundary, ambiguity lists candidates and out-of-boundary targets are rejected. Leaders own internal reviews and cleanup. After acceptance, close owned terminals (and any \`--watch\` watcher) with \`bots close <target...> [--tree]\`, which guards board/board-link, remote, self, ancestors and unselected active descendants and cleans children before parents.

For \`bots reply\` and \`bots send\`, a busy recipient or an unfinished draft can delay delivery. On \`queued\`, save the \`id\` and wait while the original delivery continues. For \`unknown\`, confirm non-delivery with the recipient before retrying. Cross-Task Worker reports appear in the Timeline while awaiting selection. Only confirmed delivery advances delivery status. Input received after submission stays pending.

Check \`terminalName\` in the background preview. Generated names that exceed 32 characters or violate hc syntax get a readable prefix and a short hash. The original \`--scope\` stays intact. An invalid explicit \`--name\` fails during preview. Use \`--reply-to <target>\` with \`--bg\` to set the \`reply_to\` label for a pipeline or fan-out aggregation terminal while keeping the creator as \`owner\`.

Plain \`--bg\` waits for initial task delivery and initializes the target \`bots.inbox_seq\`. With \`--async\`, pure-delivery watchers (no \`--watch\`) start with \`--rm\` and remove themselves after the delivery notice or failure report; failure notices include a single-line \`reason=\` and point to the original target. Use \`--watch <new-file>\` only when the direct assignee cannot reply: it retains the watcher for \`hc read\`, and the first nonempty handoff file wakes the owner. See [delivery states, receipts and file handoffs](${teamsGuide.href}#asynchronous-handoff).

## Set up and select a workspace

\`\`\`sh
bots setup --home . --with-coordinator --with-implementer
bots setup --home . --with-supervisor --with-router --with-inspector
bots task handlers --home . --json
bots task ls [--all] [--status all|working|waiting|done] [--json]
bots task create --title <text> [--prompt <text>] --handler <name> [--workspace <dir>] [--cwd <dir>] [--parent-task-id <id>] [--json]
bots task use [<id> | --clear] [--json]
bots task show [<id> | --task-id <id>] [--json]
bots task handoff <handler> [--task-id <id>] [--workspace <dir>] [--cwd <dir>] [--force] [--json]
bots task reply [--task-id <id>] [--ack <eventId>]... (--message <text> | --result <text> | --blocked <text>) [--json]
bots task done [--task-id <id>] [--result <text>] [--json]
bots task followup <id> --message <text> [--json]
bots doctor --home .
bots ls --home .
\`\`\`

Use Node.js 22.19+, hc and an authenticated coding CLI. Choose templates independently. Handlers include \`--with-supervisor\` (rw spawn=self, resident delivery/coordination/review) and \`--with-router\` (ro spawn=false, per-task routing). Other bots include \`--with-coordinator\` (coordinate one assignment, rw \`spawn="self"\`), \`--with-implementer\` (scoped work, rw \`spawn=false\`), \`--with-inspector\` (independent review, ro \`spawn=false\`). Plain setup creates the workspace alone. Setup refreshes offline schemas under \`runtime/schemas/\` and preserves existing configuration, bots and sessions. Use \`--extends <path>\` for a different initial parent or \`--ignore-repos\` to ignore repository memory.

- **Workspace selection.** Choose \`--home <dir>\` or \`-g|--global\` for the personal workspace \`~/.herdr-bots/\`. The two flags are mutually exclusive. Otherwise \`setup\` targets the current directory. Existing workspace selection uses \`$HERDR_BOTS_HOME\` then the nearest ancestor with \`.herdr-bots/\`. Ordinary projects skip the personal workspace.
- **Execution directory.** \`--cwd\` sets where the agent works. Single-bot \`run\`/\`resolve\`, non-session \`skills\`/\`tools\`, teams, child roles and \`-g\` all default to the caller's current directory. An explicit \`--cwd <dir>\` overrides it. For launches, choose the workspace root or a project directory outside the internal Bot, Team and runtime directories.
- **Runtime.** Agents inherit \`HERDR_BOTS_HOME\` and the caller's \`.herdr-bots/runtime/bin/bots\` on \`PATH\`. When the CLI entry lives inside a linked Git worktree whose checkout differs from \`callerHome\`, the caller \`runtime/bin\` stays untouched and the shim materializes under \`.herdr-bots/runtime/bin-alt/<hash>/\` with that directory prepended instead. Windows uses \`bots\` for Git Bash and code-page-independent \`bots.cmd\` with \`herdr-bots-launcher.ps1\` for cmd and PowerShell. Setup refreshes offline schemas under \`runtime/schemas/\` and tool types at \`runtime/types/tool.d.ts\`. Previews leave the shim untouched.
- **Repository scripts.** During guided setup, read \`package.json\` scripts, hooks and package manager details without executing them. Reuse an equivalent entry such as \`npm run bots -- run implementer --cwd .\`. Skip projects without scripts support. Show the exact file, unused name and commands and get explicit consent before editing.
- **Optional global command.** Follow the [npm preflight](${setupGuide.href}#optional-global-command). Inspect \`npm prefix -g\` and back up conflicting launchers or package directories. npm may replace files on update. Never use \`--force\`. Copy with \`npm install -g --install-links <local Skill directory>\` and remove with \`npm uninstall -g herdr-bots\`. npm's install scope leaves workspace selection unchanged.

## Trace a launch

- **Bot source.** Try \`reviewer\`, a peer alias such as \`tools:reviewer\` or a direct path such as \`../tools:reviewer\`. Inspect \`bots peers\` and \`bot.dir\`. Shared aliases live in \`.herdr-bots/peers.jsonc\`; local top-level \`peers\` in \`.herdr-bots/config.local.jsonc\` override individual aliases. Private \`bots.local/\` and \`teams.local/\` override shared definitions. Managed peer sessions stay in the caller's \`runtime/sessions/\`.
- **Launch.** The caller reads \`.herdr-bots/config.local.jsonc\`. A new workspace sets \`defaults.launch\` to Pi. Use \`bots config [bot-ref] --json\` or \`bots config --role <team/role>\` to inspect the selected launch. Use \`bots config --edit\` in a terminal to create or edit \`launches.<name>\` and select a launch for a target. Explicit \`--launch <name>\` wins over a role, the exact bot reference and the workspace default. Each launch and its fallback entries can use inline settings or a name from \`launches\`. Command, env and args stay with their defining launch. Keep secrets out of settings and arguments. [Configure launches](${setupGuide.href}#4-configure-configlocaljsonc).
- **Overrides.** Preview \`--launch <name>\` (exclusive with \`--cli\`), \`--cli\`, \`--provider\`, \`--model\`, \`--thinking\`, \`--fallback [index]\` (first is 0), \`--mode ro\` or \`--ephemeral\` with the intended launch flags. An unknown launch name fails. Switching CLI discards the previous launch's options. Pass one-off native CLI arguments after \`--\` on \`run\`, \`resolve\`, \`team run\` and \`team resolve\` (for example \`bots run implementer --cwd . -- --continue\`); runtime passthrough allows session continuation flags and ordinary arguments while rejecting managed trust, permission, sandbox, tool, model, context and session-isolation flags, NUL bytes and \`--ephemeral\` combined with continuation.
- **Context subjects.** Four context subjects (\`repo\`, \`bot\`, \`team\`, \`role\`) share one four-piece layout: optional \`AGENTS.md\`, \`AGENTS.local.md\`, \`skills/\` and \`tools/\`, probed with controlled-path and symlink checks. Bot accepts legacy \`memory.local.md\`; repo local rules follow shared rules; team selects only named members; role auto-discovers its own \`roles/<role>/skills/\` and \`roles/<role>/tools/\`. Prompts inject in one order: \`session → bot → repo → team → role\`, shared before local within each subject. The caller configures \`BOTS_CURRENT_REPO\` and \`--repo <path>\` or \`--no-repo\`; the target \`cwd\` keeps only CLI native rules and \`.agents/skills/\`, never \`cwd/tools\`.
- **Launch context.** Session rules always load. Inspect \`cliCommand.context.promptFiles\`, \`skillPaths\` and \`missingSkillPaths\`. The target repository supplies project rules. AGY loads \`AGENTS.md\` from \`cwd\` up to the repository root and lists the remaining instructions in \`cliCommand.composedPrompt.sources\`. Bot, repo, team and role prompts follow the unified order above.
- **Skills and tools.** \`plan.skills\` lists resolved Skills with source and files; each effective name appears once with precedence \`cwd < repo < bot < team < role\` (built-in \`bots-cli\` stays first; role-private > selected team > bot > repo > cwd). \`plan.tools\` reports \`available\`, \`blocked\` (\`ro\` filtering), \`filtered\` and \`missingToolPaths\`. \`bots skills ls\` / \`bots skills read <name> [subpath]\` and \`bots tools ls\` / \`bots tools show <name>\` / \`bots tools run <name>\` read the active session identity (\`HERDR_BOTS_HOME\`, \`BOTS_CURRENT_BOT\`, \`BOTS_CURRENT_TEAM\`/\`BOTS_CURRENT_ROLE\`, \`BOTS_CURRENT_MODE\`, \`BOTS_CURRENT_REPO\`) or explicit \`--bot\` / \`--team --role\` / \`--mode\` / \`--cwd\` / \`--home\` / \`-g\`; omitted \`--cwd\` uses the caller's current directory. Tools consume the same context subject stack with priority \`repo < bot < team < role\` (compact \`role/team > bot > repo\`): role \`tools/\` auto-discovers alongside legacy relative \`roles.<role>.tools\` paths in \`team.jsonc\`, team loads only selected entries, within a layer \`*.local.*\` overrides shared names and same-layer same-nature duplicates fail, and final \`ro\` gating hides and rejects every \`rw\` tool (including role tools). A short \`<available_tools>\` index (name, mode, description) is injected when tools exist; \`bots tools show <name>\` loads the full \`inputSchema\` JSON Schema on demand. Tool execution receives \`ctx\` (\`ctx.home\`, \`ctx.cwd\`, \`ctx.bot\`, \`ctx.team\`, \`ctx.role\`, \`ctx.runId\`, \`ctx.mode\`, \`ctx.boardUrl\`, \`ctx.hcTerminalId\`). Tool modules use native Node import for \`.ts\`/\`.mts\`/\`.mjs\`/\`.js\` under controlled \`.herdr-bots/\` layers; configured tool paths stay relative inside the bot/team directory, and module top-level/factory code must be side-effect free because resolve, \`bots tools ls/show\` and \`doctor\` import metadata while \`bots tools run\` executes \`run\`. Settings and tool sources: \`bots --skill\` reflects the same subject stack as launch and query commands.
- **Filters.** Check \`config.sources\`. Set \`defaults.context\` and \`defaults.skills\` by scope (\`cwd\`, \`bot\`, \`repo\`). Override by exact bot reference, then team role. Context takes booleans. Skills take booleans or directory names in a list. Empty lists disable the source. [Filter examples](${botGuide.href}#local-context-and-skill-filters).
- **Trust.** Review project code before setting \`trustedRoots\`. Policies are \`inherit\`, \`always\` and \`never\`. Pi accepts grants and denials. AGY grants trust to the current directory for one session. Codex marks the current directory trusted or untrusted with a per-launch override. Unsupported grants warn and unsupported denials stop the launch. Tool permissions remain separate. [Check project trust](${setupGuide.href}#project-trust).
- **Adapters.** \`bots adapters --json\` shows sources, binaries and capabilities. \`bots doctor\` checks configured binaries including fallbacks. [How to adapt a new CLI](${adapterGuide.href}). For optional \`session-observability\`, see [Session adapters](${sessionsGuide.href}).

## Ask the user on the board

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

With a running Board, a local live Owner idle/done for 9 seconds gets at most one \`[HARNESS_NUDGE] task_id=<id> | event_id=<eventId>\` per pending event, including across restarts. Own jobs and pending deliveries in either direction defer it. Inspect \`GET /api/liveness\` for \`ownerIdleDebounceMs\` and \`ownerTasks\` (Task, epoch, event, target, reason, state, timing or error). An explicit \`livenessIdleDebounceMs\` overrides both Owner and delegate windows. An \`unknown\` send may have been lost. Check the terminal and Timeline and respond manually if needed. The Board preserves the claim to avoid duplicates.

[Author a bot](${botGuide.href}) for reusable instructions and skills. [Configure a team](${teamsGuide.href}) to bind existing bots to roles. Roles can narrow permissions. Each child must be reachable from the leader. Use \`roles["team/role"]\` in local config to override the bot, launch, trust or base context.

## Read and write durable knowledge

\`\`\`sh
bots repo ls [--json]
bots repo path [--cwd <dir> | --repo <path>] [--json]
bots repo read [--cwd <dir> | --repo <path>] [--file AGENTS.md]
bots repo write [--cwd <dir> | --repo <path>] [--file AGENTS.md] [--append] [--content <text>]
bots memory path [<bot-ref>] [--file AGENTS.local.md]
bots memory read [<bot-ref>] [--file AGENTS.local.md]
bots memory write [<bot-ref>] [--file AGENTS.local.md] [--append] [--content <text>]
bots doc read <bot-ref> [--file AGENTS.md]
bots doc write <bot-ref> [--file AGENTS.md] [--append] [--content <text>]
\`\`\`

Read first. Writes replace content unless \`--append\` is set. Omit \`--content\` to read stdin. Exclude secrets, personal information and scratch notes.

- \`repo\` stores target knowledge in the caller's \`repos/<repo-path>/\`. Git worktrees share the main checkout's memory. Inside the caller's workspace, use \`--repo .\` on both memory commands and launches to include the current project.
- \`memory\` stores one bot's local notes. Custom files must match \`*.local.*\`. \`AGENTS.local.md\` wins when both memory files exist. \`setup --migrate\` backs up and renames a lone \`memory.local.md\`.
- \`doc\` manages bot definitions. Shared writes and shared \`init\` require a cwd inside the owning repository. Personal shared writes require a cwd inside \`~/.herdr-bots/\`. Repository and bot memory can be written from another workspace.
`;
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
    managedCommands,
  ].join("\n\n") + "\n";
}
