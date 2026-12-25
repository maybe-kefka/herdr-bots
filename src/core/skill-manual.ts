const references = new URL(
  import.meta.url.endsWith(".mjs") ? "../references/" : "../../skills/herdr-bots/references/",
  import.meta.url
);
const adapterGuide = new URL("how-to-adapt-new-cli.md", references);
const teamGuide = new URL("choosing-a-team.md", references);
const setupGuide = new URL("install-and-setup.md", references);
const botGuide = new URL("authoring-bots.md", references);
const teamsGuide = new URL("teams.md", references);
const boardGuide = new URL("board.md", references);

export const BOTS_SKILL_MANUAL = `# bots manual (herdr-bots)

Use \`bots <command> --help\` for exact flags. In a launched session, run \`bots\` directly. In a project shell, substitute \`node .agents/skills/herdr-bots/scripts/bots.mjs\`. Review workspace adapter code before diagnostics or previews. Node executes it with your permissions.

## Choose the next command

| Task | Inspect first | Act |
| --- | --- | --- |
| Ongoing conversation | \`bots resolve console --cwd . --json\` | \`bots run console --cwd .\` |
| One project | \`bots resolve coordinator --cwd . --json\` | \`bots run coordinator --cwd .\` |
| Local or peer bot | \`bots resolve <bot-ref> --cwd . --json\` | \`bots run <bot-ref> --cwd .\` |
| Team | \`bots team resolve <team> --all --cwd . --json\`, then preview the leader without \`--all\` | \`bots team run <team> --cwd .\` |
| Allowed child in this run | \`bots resolve --role <role> --cwd . --json\` | \`bots run --role <role> --cwd .\` |
| User decision or form | \`bots board status --json\` / \`bots resolve <bot> --json\` | \`bots ask ...\` or \`bots run <bot>\` (top-level runs auto-mount \`bots-board\` when \`hc\` is available) |

These examples start interactive sessions. For delegated work, add the handoff flags below to **both** commands. Check the plan before launching. Bare \`bots\` prints help.

## Delegate and verify

Confirm authorization, a direct owner and one writer per worktree. Console clarifies intent and verifies reports. Coordinator reads the target repository rules, executes directly or organizes permitted subtasks. Keep rework with the original assignee and scope.

[Choosing a team](${teamGuide.href}) covers when to split, how to check contracts and how to recover a partial delivery. In an active team, skip setup and follow [First assignment](${teamGuide.href}#first-assignment). Check \`bots team show "$BOTS_CURRENT_TEAM"\`, \`BOTS_CURRENT_ROLE\`, \`BOTS_TEAM_SPAWN\` and \`BOTS_TEAM_RUN_ID\`. Use only allowed roles. Find contracts in \`BOTS_TEAM_DIR\`.

\`\`\`sh
bots resolve reviewer --cwd . --bg --async --scope review-v1 --task "Check the diff and report evidence" --json
bots run reviewer --cwd . --bg --async --scope review-v1 --task "Check the diff and report evidence" --json
\`\`\`

1. Check \`home\`, \`cwd\`, \`mode\`, \`launch\`, \`cliCommand.trust\`, \`cliCommand.context\` and \`watcher.owner\`. Use \`--brief <file>\` for longer instructions. Keep secrets out of arguments.
2. Save the launch receipt separately. Record \`scope\`, \`owner\`, \`target\`, \`watcher\` and actual team \`runId\`. A top-level preview ID is provisional. \`pending\` means queued. Yield when only waiting remains.
3. On notification, inspect \`hc get <target>\` and \`hc read <watcher>\`. Successful submission is silent inside hc. \`sent\` confirms delivery. For \`delivery=blocked\`, let the operator handle the prompt in the original terminal. The watcher resumes on idle within \`--blocked-timeout\` (default 300 seconds). Inspect the original IDs before retrying failed or uncertain delivery.
4. Finish and verify agreed files before reporting. Match the reply address to \`labels.owner\` from \`hc get "$HC_TERMINAL_ID"\`. Use \`hc send "$OWNER" "$MESSAGE"\` for one scoped \`[RESULT]\` with evidence and limits or a \`[BLOCKED]\` escalation. Keep the same owner.
5. Verify actual outputs and exit codes. Leaders own internal reviews and cleanup. After acceptance, remove owned terminals and watchers with \`hc kill\` and \`hc rm\`.

Check \`terminalName\` in the background preview. Generated names that exceed 32 characters or violate hc syntax get a readable prefix and a short hash. The original \`--scope\` stays intact. An invalid explicit \`--name\` fails during preview.

Plain \`--bg\` waits for initial task delivery. With \`--async\`, use \`--watch <new-file>\` only when the direct assignee cannot reply. The first nonempty handoff file wakes the owner. See [delivery states, receipts and file handoffs](${teamsGuide.href}#asynchronous-handoff).

## Set up and select a workspace

\`\`\`sh
bots setup --home . --with-console --with-coordinator
bots doctor --home .
bots ls --home .
\`\`\`

Use Node.js 20+, hc and an authenticated coding CLI. Each template flag works independently. Plain setup creates the workspace alone. Setup refreshes offline schemas under \`runtime/schemas/\` and preserves existing configuration, bots and sessions. Use \`--extends <path>\` for a different initial parent or \`--ignore-repos\` to ignore repository memory.

- **Workspace selection.** Choose \`--home <dir>\` or \`-g|--global\` for the personal workspace \`~/.herdr-bots/\`. The two flags are mutually exclusive. Otherwise \`setup\` targets the current directory. Existing workspace selection uses \`$HERDR_BOTS_HOME\` then the nearest ancestor with \`.herdr-bots/\`. Ordinary projects skip the personal workspace.
- **Execution directory.** \`--cwd\` sets where the agent works. An ordinary bot, including the Console and Coordinator templates, defaults to its bot directory. Teams, child roles and calls with \`-g\` use the caller's cwd. Pass \`--cwd .\` for the current project.
- **Runtime.** Agents inherit \`HERDR_BOTS_HOME\` and the caller's \`.herdr-bots/runtime/bin/bots\` on \`PATH\`. When the CLI entry lives inside a linked Git worktree whose checkout differs from \`callerHome\`, the caller \`runtime/bin\` stays untouched and the shim materializes under \`.herdr-bots/runtime/bin-alt/<hash>/\` with that directory prepended instead. Windows uses \`bots\` for Git Bash and code-page-independent \`bots.cmd\` with \`herdr-bots-launcher.ps1\` for cmd and PowerShell. Previews leave the shim untouched.
- **Repository scripts.** During guided setup, read \`package.json\` scripts, hooks and package manager details without executing them. Reuse an equivalent entry such as \`npm run bots -- run console --cwd .\`. Skip projects without scripts support. Show the exact file, unused name and commands and get explicit consent before editing.
- **Optional global command.** Follow the [npm preflight](${setupGuide.href}#optional-global-command). Inspect \`npm prefix -g\` and back up conflicting launchers or package directories. npm may replace files on update. Never use \`--force\`. Copy with \`npm install -g --install-links <local Skill directory>\` and remove with \`npm uninstall -g herdr-bots\`. npm's install scope leaves workspace selection unchanged.

## Trace a launch

- **Bot source.** Try \`reviewer\`, a peer alias such as \`tools:reviewer\` or a direct path such as \`../tools:reviewer\`. Inspect \`bots peers\` and \`bot.dir\`. Shared aliases live in \`.herdr-bots/peers.jsonc\`; local top-level \`peers\` in \`.herdr-bots/config.local.jsonc\` override individual aliases. Private \`bots.local/\` and \`teams.local/\` override shared definitions. Managed peer sessions stay in the caller's \`runtime/sessions/\`.
- **Launch.** The caller reads \`.herdr-bots/config.local.jsonc\`. A new workspace sets \`defaults.launch\` to Pi. Use \`bots config [bot-ref] --json\` or \`bots config --role <team/role>\` to inspect the selected launch. Use \`bots config --edit\` in a terminal to create or edit \`launches.<name>\` and select a launch for a target. Explicit \`--launch <name>\` wins over a role, the exact bot reference and the workspace default. Each launch and its fallback entries can use inline settings or a name from \`launches\`. Command, env and args stay with their defining launch. Keep secrets out of settings and arguments. [Configure launches](${setupGuide.href}#4-configure-configlocaljsonc).
- **Overrides.** Preview \`--launch <name>\` (exclusive with \`--cli\`), \`--cli\`, \`--provider\`, \`--model\`, \`--thinking\`, \`--fallback [index]\` (first is 0), \`--mode ro\` or \`--ephemeral\` with the intended launch flags. An unknown launch name fails. Switching CLI discards the previous launch's options. Pass one-off native CLI arguments after \`--\` on \`run\`, \`resolve\`, \`team run\` and \`team resolve\` (for example \`bots run console --cwd . -- --continue\`); runtime passthrough allows session continuation flags and ordinary arguments while rejecting managed trust, permission, sandbox, tool, model, context and session-isolation flags, NUL bytes and \`--ephemeral\` combined with continuation.
- **Context.** Session rules always load. Inspect \`cliCommand.context.promptFiles\`, \`skillPaths\` and \`missingSkillPaths\`. The target repository supplies project rules. Bot and saved repository instructions follow. A team adds team and role instructions and selected team skills. Use \`--repo <path>\` to select saved memory or \`--no-repo\` to skip it.
- **Filters.** Check \`config.sources\`. Set \`defaults.context\` and \`defaults.skills\` by scope (\`cwd\`, \`bot\`, \`repo\`). Override by exact bot reference, then team role. Context takes booleans. Skills take booleans or directory names in a list. Empty lists disable the source. [Filter examples](${botGuide.href}#local-context-and-skill-filters).
- **Trust.** Review project code before setting \`trustedRoots\`. Policies are \`inherit\`, \`always\` and \`never\`. Pi accepts grants and denials. AGY grants trust to the current directory for one session. Codex marks the current directory trusted or untrusted with a per-launch override. Unsupported grants warn and unsupported denials stop the launch. Tool permissions remain separate. [Check project trust](${setupGuide.href}#project-trust).
- **Adapters.** \`bots adapters --json\` shows sources, binaries and capabilities. \`bots doctor\` checks configured binaries including fallbacks. [How to adapt a new CLI](${adapterGuide.href}).

## Ask the user on the board

\`bots board [start]\` (or \`--bg\`) runs the unique local Kanban and ask board; \`bots board status --json\` and \`bots board stop --json\` inspect or stop it. For parallel tasks waiting on a decision, structured choice, approval or form, use \`bots ask\` with \`--title\`, optional \`--summary\`, \`--scope\`, \`--reply-to\`, repeatable \`--field\`, \`--file\` and \`--spec\`. Its text and \`--json\` output contain \`id\`, \`url\`, \`boardRunning\`, \`replyTo\` and \`nextStep\`/\`guidance\`: send the direct URL to the user and wait for the \`[BOARD_REPLY]\` message after they submit. \`--field\` uses \`name:type:label[:opts][:required][:default=value]\` with \`text\`, \`textarea\`, \`select\`, \`multiselect\` and \`boolean\`; non-option types may omit options and order \`required\`/\`default=\` freely, and default values may contain colons. Use \`bots inbox ls/show/reply\` when no browser is available; it shares validation, atomic save and \`hc send\` delivery with the web form. Top-level \`run\` / \`team run\` auto-detect or start the unique \`bots-board\` when local \`hc\` is available, mount plain terminals with \`--parent <boardId> --outlive-parent --no-notify\`, and pass the non-sensitive \`BOTS_BOARD_URL\`; the single \`bots-board\` server always starts detached with \`--no-parent --outlive-parent --no-notify --rm\`. In a \`herdr-app\` Tab (caller terminal has non-empty \`labels["herdr.tab"]\`) top-level foreground launches the bot directly in the current Tab and spawns one lightweight \`kind=board-link\` child terminal (\`--parent <callerTabId> --no-notify --rm\`, name \`bots-board-<callerTabId>\` with collision suffix) that holds the sole session lease, prints a concise status block with the clickable token \`openUrl\`, releases on \`SIGINT\`/\`SIGTERM\`/\`SIGHUP\` or Bot exit, and falls back to the wrapper PID lease if spawn fails. Child derivations keep their original parent/owner, explicit \`--bg\` in a herdr Tab keeps \`--parent <callerTabId>\` and its own agent lease, plain terminals keep the board mount and foreground TTY \`hc run --bg\` + \`hc attach --history 200\`, and \`--no-board\` or config \`board: false\` disables. Foreground \`bots board\` reports its labeled \`hcTerminal\` and handles \`SIGHUP\` with the same graceful cleanup as \`SIGINT\`/\`SIGTERM\`. \`resolve\` stays strictly read-only and shows mount, parent, attach, \`boardParent\` (always null) and planned \`link\` metadata. The token stays in \`0600\` \`server.json\`, never in \`hc\` labels or arguments. Workspace \`config.local.jsonc\` (including \`extends\` layers) supports a top-level \`board\` object with \`host\`, \`port\` and \`publicUrl\`, merged field by field; \`publicUrl: null\` clears an inherited value, and \`host\` accepts \`iface:<name>\` resolved through pure Node \`os.networkInterfaces()\` to the first non-internal IPv4 address (falling back to the first IPv4 address) with actionable errors listing available interfaces. Precedence is \`bots board\` CLI flags (\`--host\`/\`--port\`/\`--public-url\`) > environment (\`BOTS_BOARD_HOST\`/\`BOTS_BOARD_PORT\`/\`BOTS_BOARD_PUBLIC_URL\`) > top-level \`board\` > defaults (\`127.0.0.1\`/\`4317\`/\`null\`) across \`board\`, \`run\`, \`resolve\`, \`team run\`, \`team resolve\`, \`ask\` and \`inbox\`. Non-loopback hosts and \`publicUrl\` feed binding, discovery, auth cookies, CSRF/Origin checks, SSE events, terminal streams and direct links. Explicit \`bots board\` / \`--bg\` instances stay persistent; boards auto-started by \`run\` / \`team run\` pass \`--internal-auto\` and track authenticated session leases: herdr Tab foreground launches hold a lease through their \`board-link\` terminal, plain-terminal direct foreground runs hold a lease on the wrapper PID, and \`hc run --bg\` runs hold a lease on the spawned agent \`hcTerminal\`. Once the last lease ends, auto-managed boards wait an idle grace (default 30 seconds, integer milliseconds via \`BOTS_BOARD_IDLE_GRACE_MS\`), then stop gracefully and remove \`server.json\` and the start lock; explicit board reuse promotes an auto-managed instance to persistent mode and cancels the idle timer. \`/api/sessions/acquire\`, \`/api/sessions/release\`, \`/api/lifecycle/persist\`, \`/api/health\`, \`/api/items\` and SSE \`lifecycle\` expose \`{ activeSessions, autoShutdown, idleGraceMs, shutdownAt }\`; the board Web UI shows a live tabular badge in \`.c-side-brand\`, and \`bots board status --json\` reports \`autoShutdown\` and \`activeSessions\`. [Board guide](${boardGuide.href}) covers the refined three-pane Web UI, terminal drawer, Markdown safety, multi-workspace registration, delivery retry/forwarding and security guardrails.

## Create bots and teams

\`\`\`sh
bots init <name> [--local] [--template console|coordinator] [--mode ro|rw] [--spawn allowed|forbidden] [--description <text>]
bots team ls [--json]
bots team init <team> [--bot <bot-ref>] [--local]
bots team show <team> [--json]
bots team resolve <team> [--role <role> | --all] [--cwd <dir>] [--json]
\`\`\`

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
