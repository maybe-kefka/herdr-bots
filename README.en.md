<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

[![skills.sh · herdr-bots](https://img.shields.io/badge/skills.sh-herdr--bots-111111)](https://skills.sh/maybe-kefka/herdr-bots/herdr-bots)
![Node.js >= 22.19](https://img.shields.io/badge/node-%3E%3D22.19-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178C6?logo=typescript&logoColor=white)
![Agents](https://img.shields.io/badge/agents-pi%20%7C%20agy%20%7C%20codex%20%7C%20custom-6E56CF)
![Zero Global State](https://img.shields.io/badge/state-zero%20global%20config-0EA5E9)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

[简体中文](README.md) · **English**

[Quick Start](#quick-start) · [How it works](#how-it-works) · [Teams and async handoff](#teams-and-async-handoff) · [More docs](#more-docs)

</div>

---

When you ask an agent to implement a feature, you want it to edit files and run tests. For a second opinion, you might prefer another model that follows your review checklist and leaves the code alone.

With `herdr-bots`, you can save each setup as a bot with its own instructions, skills and tool permissions. Once you’ve set up a reviewer, run `bots run reviewer` whenever you need another review.

## Quick Start

The example uses [Pi](https://pi.dev/) with its default model already configured. Install Node.js 22.19+ and [herdr-core](https://github.com/herdrdev/herdr-core) (`hc`). Background tasks rely on `hc`, and `bots doctor` checks for it. You can also switch to Codex, AGY or a [custom adapter](skills/herdr-bots/references/how-to-adapt-new-cli.md).

From your project root, install the Skill with the [skills.sh CLI](https://skills.sh/docs/cli), choosing your coding agent and project scope if prompted. For an offline install, copy the entire [Skill directory](skills/herdr-bots/) to `.agents/skills/herdr-bots/`.

```bash
npx skills add maybe-kefka/herdr-bots --skill herdr-bots
```

Project use needs zero installation: no installer script, no project bin, no project `npm install -D` and no `npx` download path. After adding the Skill, run the bundled CLI directly from the project root with Node:

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs setup --with-console --with-coordinator
```

If the Skill lives elsewhere, adjust `node <actual-skill-path>/scripts/bots.mjs`; on Windows cmd/PowerShell and paths with spaces, the same direct `node <skill-dir>\scripts\bots.mjs` form works. You do not need a global `bots` command: from a project root use `node .agents/skills/herdr-bots/scripts/bots.mjs`, and inside agent sessions launched by `run` use `bots` directly because the internal runtime shim prepends `.herdr-bots/runtime/bin/` to `PATH`. Install a global command only when you want `bots` outside projects, using the optional local npm package below.

When creating a new `.herdr-bots/config.local.jsonc`, `setup` writes the default `defaults.launch` using Pi’s configured model; an existing config file is preserved. Run `node .agents/skills/herdr-bots/scripts/bots.mjs config --edit` to edit interactively. Inspect the Console bot you just added with `config console --json`, or inspect a configured team role (for example, `config --role iteration/spec-reviewer` in this repository's built-in team). Use `extends` to inherit shared settings explicitly. See [launches and proxies](skills/herdr-bots/references/install-and-setup.md#4-configure-configlocaljsonc).

Check your environment and launch plan. The `resolve` command is read-only. Use `--cwd .` to work in the current project. Like other local bots, both templates default to their own bot directories.

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs doctor
node .agents/skills/herdr-bots/scripts/bots.mjs resolve console --cwd .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve coordinator --cwd .
```

Run `node .agents/skills/herdr-bots/scripts/bots.mjs run console --cwd .` to start a conversation. With your permission, Console can delegate a task and take your next request as soon as the task is queued. To work directly with the Coordinator on one project, run `node .agents/skills/herdr-bots/scripts/bots.mjs run coordinator --cwd .`. Pi keeps their sessions separate.

Either `--with-*` flag works on its own. Running `setup` alone initializes the workspace and preserves existing bots, settings and sessions. Below, `bots` stands for `node .agents/skills/herdr-bots/scripts/bots.mjs` (or the `bots` command inside an agent session or optional global install).

## How it works

### Global entry, personal workspace and project workspace

This repository uses **zero project install**: the complete Skill directory is the offline, zero-dependency bundled CLI. `setup` only maintains the `.herdr-bots/` workspace and never writes host `package.json`, lockfiles, `node_modules`, persistent `PATH`, project bins (such as `.herdr-bots/bin/bots`) or global directories. Existing project entries such as `.herdr-bots/bin/bots`, configuration and user files are preserved; inspect, back up and remove old entries manually when migrating.

`-g/--global` is the bots **personal workspace** selector and is completely independent of npm's `-g` install scope. The personal workspace lives at `~/.herdr-bots/` and is selected explicitly with `-g` / `--global` on `setup`, `config`, `ls`, `peers`, `adapters`, `doctor`, `init`, `repo`, `memory`, `doc`, `resolve`, `run` and `team` subcommands. It is mutually exclusive with `--home` and takes precedence over `$HERDR_BOTS_HOME`. Running `bots run <bot> -g` or `bots resolve <bot> -g` defaults to the caller's cwd; `--cwd` overrides it. An existing `~/.herdr-bots/` is never inherited implicitly by ordinary projects under home, and the personal workspace does not grant shared-bot write access to the entire home directory; edit shared bots from inside `~/.herdr-bots/`.

If you want a `bots` command outside projects, you can install the local Skill directory as a private npm package offline. The Skill ships a minimal `package.json` (`name=herdr-bots`, `private=true`, `bin.bots=./scripts/bots.mjs`, no dependencies or install hooks; never publish it). Before installing, inspect `npm prefix -g` for existing launchers (Unix `bin/bots*`; Windows `bots`/`bots.cmd`/`bots.ps1` in the prefix root) and package directories (Unix `lib/node_modules/herdr-bots`; Windows `node_modules/herdr-bots`). Verified on npm 11: a fresh install reports `EEXIST` and preserves a hand-written launcher (and a foreign package directory alongside it), while a foreign package directory alone can be replaced or deleted by npm; updating an existing npm install can also overwrite an edited launcher. Back up or move conflicts first and never use `--force`. Legacy global artifacts from earlier development builds are not cleaned automatically; inspect, back up and remove them manually so `PATH` has only one `bots`.

Once clear of conflicts, install or remove the package offline:

```bash
npm install -g --install-links <local Skill directory>
npm uninstall -g herdr-bots
```

`--install-links` copies the package into the npm prefix so it survives source deletion or movement and uninstalls cleanly; a plain local directory install may link the source, break if moved and leave a dangling bin link on uninstall. Packing offline with `npm pack` and installing the local `.tgz` produces the same copy. npm global installation provides the command only and does not select a workspace; selection remains governed by `--home`, `-g/--global`, `$HERDR_BOTS_HOME` or ancestor discovery. Use only supported entry points; do not hand-write launchers on unsupported platforms.

Launching child bots creates the internal runtime shim at `<caller>/.herdr-bots/runtime/bin/bots` and prepends its directory to the child `PATH`. When the CLI entry lives inside a linked Git worktree whose checkout differs from `callerHome`, the caller `runtime/bin` stays untouched and the shim is materialized under `<caller>/.herdr-bots/runtime/bin-alt/<sha256(nodePath + "\0" + cliPath).slice(0, 12)>/`, which is prepended instead. On Windows it creates `bots` (Git Bash/POSIX), code-page-independent `bots.cmd` (cmd/PowerShell) and the internal ASCII helper `herdr-bots-launcher.ps1`, preserving console code page, environment, cwd, special arguments and real exit codes. Dry-run `resolve` commands stay strictly read-only.

To add native CLI arguments for one launch, append `-- <cli-args...>` to `bots run`, `bots resolve`, `bots team run` or `bots team resolve`; `npm run bots -- run console --cwd . -- --continue` works too. Runtime passthrough allows session continuation (Pi/AGY `--continue`/`-c`/`--resume`/`-r`/`--session`/`--session-id`/`--fork`/`--conversation`, Codex `resume --last`/`resume <id>`/`fork`) and ordinary non-managed arguments, while rejecting flags that bypass trust, permission, sandbox, tool, model, context or session-isolation boundaries (`-c` is `--continue` on Pi/AGY and `--config` on Codex), NUL bytes, and `--ephemeral` combined with continuation; static `launch.args` validation keeps its strict rules. Both `resolve` command previews and the `--bg` `hc` command show the final arguments.

### Create a reviewer

Create a bot named `reviewer` for your own use. The second command appends a rule to `.herdr-bots/bots.local/reviewer/AGENTS.md`; you can also edit that file directly.

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs init reviewer --local --mode ro --spawn forbidden
node .agents/skills/herdr-bots/scripts/bots.mjs doc write reviewer --append --content 'Compare the changes with the tests. Flag changes in behavior that lack test coverage. Cite the file, line number and steps to reproduce each issue. Only read files and query Git. Leave the working tree untouched.'
```

How `--mode ro` works depends on the adapter. Pi disables its `edit` and `write` tools, for example, but can still run shell commands. Use an OS sandbox if you need strict filesystem write restrictions.

Omit `--local` to create the bot in `.herdr-bots/bots/` and share it through Git. Use `bots config --edit` to create or edit a local `launches.<name>`, then select it for the workspace, a bot or a role. Each of `defaults.launch`, `bots[ref].launch` and `roles[team/role].launch` also accepts a complete inline launch. A `fallback` array can mix names and inline launches, such as `["backup", { "cli": "pi" }]`. Each entry supplies its own command, environment and arguments.

Preview the instructions and skills the bot will load, then start your review:

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs resolve reviewer --cwd .
node .agents/skills/herdr-bots/scripts/bots.mjs run reviewer --cwd .
```

### What the reviewer loads

The reviewer follows the target project’s `AGENTS.md` alongside its own review instructions, skills and local notes. It can also reuse project notes saved with `bots repo`. You can [select instructions and skills by source](skills/herdr-bots/references/authoring-bots.md#local-context-and-skill-filters).

The CLI resolves the workspace in order: explicit `--home` or `-g/--global`, then `HERDR_BOTS_HOME`, then the nearest `.herdr-bots/` walking up from the current directory (skipping the personal workspace at `~/.herdr-bots/` for ordinary projects). Running the bundled Skill directly keeps workspace files inside `.herdr-bots/` and leaves the repository’s root `.gitignore` alone.

For bots in another repository, define shared peer aliases in `.herdr-bots/peers.jsonc`, override individual aliases under top-level `peers` in the caller's `.herdr-bots/config.local.jsonc`, or use `<path>:<bot>`. Sessions stay isolated in the caller's `runtime/sessions/`.

Each launch also injects bundled session rules telling the bot to run slow commands in the background, resume on notifications and stay available for messages. These rules are prompt instructions and remain active even when context or skill filters are disabled.

### Skills and tools capability layer

`bots skills ls/read` and `bots tools ls/show/run` bring identity-scoped Skills and Tools into the CLI itself, so any coding CLI that can run commands shares one view across repositories—including an external repository without `herdr-bots` or `node_modules`. Sessions inherit `HERDR_BOTS_HOME`, `BOTS_CURRENT_BOT`, `BOTS_CURRENT_TEAM`/`BOTS_CURRENT_ROLE`, `BOTS_CURRENT_MODE` and `BOTS_CURRENT_REPO`; outside a session pass `--bot` or `--team --role` with `--cwd`, `--home`/`-g` and `--mode`. Skills reuse the exact discovery and filter rules of `bots resolve`; `bots skills read <name> [subpath]` reads `SKILL.md` or a relative file inside a visible Skill and rejects filtered Skills, `..` segments and symlink escapes.

Tools load only from controlled `.herdr-bots/` assets: `<teamDir>/tools/` assigned by `team.jsonc` role `tools` names or relative paths, `<botDir>/tools/` plus `bot.jsonc` path entries, and saved repository `tools/`. Priority is `role/team > bot > repo`, with `*.local.*` overriding the same name within a layer. Tool modules load through native Node `import()` for `.ts`/`.mts`/`.mjs`/`.js` and default-export a plain object or zero-import factory `(s) => ({ name, description, mode, inputSchema, run })`, where `s` builds standard JSON Schema. `bots tools show <name>` prints the full schema and example; `bots tools run <name> --input <json|->` or repeatable `--arg key=value` validates and converts input, then supplies `ctx` (`home`, `cwd`, `bot`, `team`, `role`, `runId`, `mode`, `boardUrl`, `hcTerminalId`). A `ro` session hides and rejects every `rw` tool; `--all` and `bots resolve --json` mark blocked and filtered entries plus `missingToolPaths`.

When tools exist, launches inject a compact `<available_tools>` index (name, `mode`, one-line description) and direct progressive calls to `bots tools show` → `bots tools run`. Codex composed prompts also guide `bots skills read <name>`; AGY mirrors visible Skills as physical files under `<bundleDir>/.agents/skills/<normalized-folder>/` for native discovery, writes session hooks to `<bundleDir>/.agents/hooks.json` for PreInvocation reminders and PreToolUse native-subagent/bypass guards, and splits composed `AGENTS.md` over 20 KB by section into extra `--add-dir` layers (keeping a single oversized section intact); Pi keeps native `--skill` and appends a materialized small prompt slice at launch. Codex adds `--disable multi_agent` when the effective spawn policy is `forbidden`. AGY PreInvocation reminders default to every 35 steps and can be overridden at runtime with `BOTS_AGY_REMIND_STEPS` (`0` disables step triggers); PreToolUse guards deny native subagents and direct bare `pi`/`agy`/`codex` launches through `hc run`. `bots setup` refreshes offline types at `.herdr-bots/runtime/types/tool.d.ts`, and `bots doctor` validates configured tool modules. [Configuration and authoring](skills/herdr-bots/references/authoring-bots.md#skills-and-tools)

### Kanban and ask board

When parallel tasks wait on a user decision, `bots board` runs the unique local Kanban and ask board (default `127.0.0.1:4317`, native Node.js APIs and SSE, no added runtime dependencies). `bots board [start] [--bg]`, `bots board status --json` and `bots board stop --json` manage the single instance. It reads no global config: discovery checks the current workspace `0600` `runtime/board/server.json` and `hc ls --label kind=board`, registering additional workspaces with the same page while card files stay under each workspace's `runtime/board/items/`. The refined three-pane Inbox-First Focus Web UI (pending/failed/archived/all views, workspace filter, on-demand blocked terminals, a live active-connection badge in the top-left `.c-side-brand`, two-line inbox cards with `j`/`k`, five field types with side-by-side Markdown previews, full Kanban and an `@xterm/xterm` inspector drawer) lives in `src/board-ui/` in strict Feature-Sliced Design layers (`app → widgets → features → entities → shared`) and is bundled offline by `npm run build` (esbuild + Tailwind CSS v4) into `skills/herdr-bots/scripts/assets/board/`; `tailwindcss`, `@tailwindcss/node`, `@tailwindcss/oxide`, `preact`, `@xterm/xterm`, `@xterm/addon-fit` and `marked` are `devDependencies` only. The board follows monochrome attention discipline: regular states and navigation stay on a slate scale, while accents are reserved for pending open asks, `delivery_failed`, `needs_attention`/blocked terminals and `isError` tool failures. When `GET /api/terminals/transcript` reports available, the terminal drawer offers `[ 摘要 | 交互终端 | 只读终端 ]`: the summary tab renders Pi v3 JSONL metadata (model, thinking level, cumulative tokens, cost, turns), user cards, allowlisted `SafeMarkdown` assistant text, collapsible thinking blocks, default-collapsed tool-call rows with `isError` markers and compaction boundaries. The endpoint uses the same Cookie/Bearer auth as `/api/terminals/read`, reads only Pi sessions whose canonical realpath lies under a registered workspace `.herdr-bots/runtime/sessions/`, and returns `available: false` for ordinary terminals. SSE broadcasts carry `reason: "reset" | "update"` (initial/reconnect snapshots are `reset`, incremental changes `update`) and the frontend reconciles snapshots behind a monotonic `requestedAt` fence so older in-flight responses never overwrite newer local submissions, terminal actions or drafts. Markdown renders through the allowlist model in `src/core/board-markdown.ts` without injecting unsanitized HTML. A `@earendil-works/pi-tui` TUI (devDependency only, bundled offline as the `skills/herdr-bots/scripts/bots.mjs` entry plus lazy `scripts/chunks/` chunks with runtime dynamic `import()` alongside `lovely-mermaid` and the board server) powers the `herdr-app` Tab `board-link` terminal and interactive `bots inbox`: `1`/`2`/`3` or `Tab` switches Inbox / Bot-tree console / 200-entry activity feed (`g` toggles a Mermaid sequence diagram), `w` cycles `tree` → `workspace` → `all`, and the header shows SSE state, active sessions with auto-shutdown countdown, pending/blocked counts and the board URL; it edits all five field types with draft protection, previews whitelisted attachments (embedding Markdown `mermaid` fences as terminal box art), offers `p` peek, `m` send, `i` gentle interrupt, `x`/`X` finished-terminal cleanup, OSC 0/2 sidebar title alerts and `o` URL/clipboard actions. Non-TTY, `BOTS_BOARD_LINK_PLAIN=1` and terminals below 40×10 fall back to the concise status block.

Manage board artifacts with `bots artifact add <path-or-url> [--name <slug>] [--title <text>] [--scope <slug>] [--entry <relpath>] [--json]`, `bots artifact ls [--scope <slug>] [--json]` and `bots artifact rm <id> [--json]`: per-workspace metadata is written atomically to `.herdr-bots/runtime/board/artifacts/<id>.json` (`0600`), local files and directories serve zero-copy at `/a/<readToken>/...` (`Content-Security-Policy: sandbox allow-scripts allow-forms`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, per-request path normalization and `realpathSync` re-checks, 32 MiB single-file cap), and http/https URLs open directly as bookmark cards. `--name <slug>` updates idempotently and refreshes `updatedAt`; `rm` removes metadata only and keeps sources. The board Web UI adds a restrained `制品` view with `#artifact=<id>` direct links, and inbox decision cards show `bots ask --artifact <id>` (repeatable, plus `--spec` `artifacts`) chips with inline collapsible previews. See the [board guide](skills/herdr-bots/references/board.md).

Use `bots ask` for structured questions, approvals and forms: `--title`, `--summary`, `--scope`, `--reply-to`, repeatable `--field` (`text`, `textarea`, `select`, `multiselect`, `boolean`; `text`/`textarea`/`boolean` may omit the options segment and order `required`/`default=value` freely, with colon-bearing defaults and trailing `:required`, e.g. `confirm_clean:boolean:已确认:required:default=true`), `--spec` and read-only `--file` references. Text and `--json` output include `id`, `url`, `boardRunning`, `replyTo` and next-step guidance; send the direct URL with `#item=<id>` to the user. The first browser visit exchanges `?token=` for an `HttpOnly; SameSite=Strict` cookie and removes the query string while keeping the fragment. Every API route except the minimal `/api/health` requires authentication, mutating requests validate `Origin` / `Sec-Fetch-Site`, and file previews re-check canonical whitelisted paths and a size limit. Submitted answers are saved atomically and `hc send` delivers `[BOARD_REPLY]` back to the reply terminal, queueing while it is busy and offering retry or forwarding to another live terminal on failure. Bare `bots inbox` opens the same TUI in an interactive terminal (connecting to a discovered running board or reading/writing workspace items offline); non-TTY invocations exit clearly, and `bots inbox ls/show/reply` with `--json` stay compatible.

Workspace `config.local.jsonc` (including `extends`) accepts a top-level `board` object (`host` with `iface:<name>` interface resolution, `port`, `publicUrl`; `publicUrl: null` clears an inherited value), and precedence `bots board` flags `--host`/`--port`/`--public-url` > `BOTS_BOARD_HOST`/`BOTS_BOARD_PORT`/`BOTS_BOARD_PUBLIC_URL` > top-level `board` > defaults (`127.0.0.1`/`4317`/`null`) applies uniformly across `board`, `run`, `resolve`, `team run`, `team resolve`, `ask` and `inbox`. The single `bots-board` server always starts detached with `--no-parent --outlive-parent --no-notify --rm`. Auto-started boards run with `--internal-auto` and session leases, shutting down gracefully after the idle grace (`BOTS_BOARD_IDLE_GRACE_MS`, default 30 seconds) once the last lease ends and removing `server.json` and the start lock; `/api/health`, `/api/items` and SSE `ready`/`lifecycle` expose `{ activeSessions, autoShutdown, idleGraceMs, shutdownAt }` and drive the top-left brand badge live (active, countdown and persistent-idle states all use the restrained slate scale). Explicit `bots board` stays persistent and promotes a reused auto-managed instance; `bots board status --json` reports `autoShutdown` and `activeSessions`. Top-level `bots run <bot>` / `bots team run <team>` auto-detect or start the unique `bots-board` when local `hc` is available, `--no-board` is absent and config has not explicitly set `board: false`; plain terminals mount the Bot with `--parent <boardTerminalId> --outlive-parent --no-notify` and pass the non-sensitive `BOTS_BOARD_URL`. Inside a `herdr-app` Tab (caller terminal has non-empty `labels["herdr.tab"]`), top-level foreground launches run the Bot directly in the current Tab without an `hc run --bg` wrapper or `hc attach` and spawn one lightweight `kind=board-link` child terminal (`--parent <callerTabId> --no-notify --rm`, name `bots-board-<callerTabId>` with a collision suffix) that holds the sole lease and opens the Bot-tree TUI (rooted via `--internal-parent-tab <tabId>` and the `parent_tab` label; non-TTY/plain mode prints the concise status block with the clickable token `openUrl`) and restores the terminal and releases the lease with exit code 0 on `q`, signals or board loss, falling back to the wrapper PID lease if spawning fails; explicit `--bg` keeps `--parent <callerTabId>` and its own agent-terminal lease. Child derivations from a `kind=agent` parent terminal or inside a team session never override `parent`; they preserve the original parent Agent, `owner` and parent notifications. Plain-terminal foreground TTY launches run `hc run --bg --json ...` and then `hc attach --history 200 <id>`; an immediate crash prints the real `hc read` output and returns its exit code, `Ctrl+\` detach returns 0 with a reconnect hint, and non-TTY launches fall back to direct foreground execution. Foreground `bots board` reports the labeled `hcTerminal` and handles `SIGHUP` with the same graceful cleanup as `SIGINT`/`SIGTERM`. `--board`, `--no-board` and `board: true|false` in `bot.jsonc`/`config.local.jsonc` layer by precedence; `resolve` stays strictly read-only and reports `reuse`/`will-start`/`disabled` plus `mount`/`parent`/`attach`/`boardParent` (always `null`) and planned `link` terminal metadata. Stopping or restarting `bots-board` never kills live Bots, and the board keeps aggregating via registered workspaces, `kind=agent` and parent-child metadata. See the [board guide](skills/herdr-bots/references/board.md).

## Teams and async handoff

Console and Coordinator default to read/write access and can delegate work with your permission. A bot created with plain `bots init` defaults to read/write access and cannot delegate.

A [team](skills/herdr-bots/references/teams.md) binds existing bots to roles. Each role delegates only to its declared child roles and can only narrow permissions. In this repository’s [iteration team](.herdr-bots/teams/iteration/README.md), the Coordinator assigns work to one developer, who asks two reviewers to check requirements and engineering standards separately. Each assignee reports back to whoever assigned the task.

Use the [team guide](skills/herdr-bots/references/choosing-a-team.md) to decide when to split work and when to finish with one writer. Copy the writer-and-reader example for a new project. In an active team, [preview the first assignment](skills/herdr-bots/references/choosing-a-team.md#first-assignment) for an allowed role. The guide includes a project script to verify ownership and handoff order for partial returns.

Run `bots team resolve <team> --all` to check every role’s model, permissions, trust and dispatch rules in the current directory. Preview individual assignments with their own `--cwd` when roles work in separate worktrees.

Add `--bg --async` with `--task` or `--brief` to send work to a background session. Receiving both `target` and `watcher` IDs confirms the task is queued. Pass `--json` to both preview and launch for a plan followed by a receipt containing the actual team `runId`, role, owner, launch settings and queue timestamp. Verify the result when the assignee reports back. With `--bg` alone (without `--async`), the command waits for the target to become idle and delivers the task before returning.

Check `terminalName` in the background preview. For generated names over 32 characters or containing unsupported characters, bots keeps a readable prefix and adds a short hash. Labels and receipts retain the full `--scope`. Preview validates an explicit `--name`. See [terminal naming rules](skills/herdr-bots/references/teams.md#check-the-terminal-name).

If you see `delivery=blocked`, answer the prompt in the target terminal. The watcher waits up to 300 seconds by default and retries delivery once the session is idle; adjust this limit with `--blocked-timeout`. Use `--watch` only when the assignee cannot report back directly, picking a new file name in an existing directory. See [asynchronous handoff](skills/herdr-bots/references/teams.md#asynchronous-handoff).

Project resources and custom adapters can execute code. After reviewing a directory tree, set top-level `trustedRoots` in the caller's `config.local.jsonc`, or set `trust` alongside `launch` under `defaults`, a specific bot (`bots[ref]`) or a role (`roles[team/role]`). Pi supports per-launch grant (`--approve`) and denial (`--no-approve`); AGY grants single-session trust to the resolved working directory via `--settings` (and rejects `trust=never`); Codex marks the resolved working directory as `trusted` or `untrusted` with a per-launch config override. All apply to one launch only and leave global settings and tool permissions unchanged. Custom adapters without those capabilities keep native trust behavior, warning on unsupported grants and failing on unsupported denials. Run `bots doctor` to check directories, launch settings and adapters, and see [project trust](skills/herdr-bots/references/install-and-setup.md#project-trust).

## More docs

- This repository’s [Researcher](.herdr-bots/bots/researcher/README.md) designs experiments and checks results independently. Use the [Evolution team](.herdr-bots/teams/evolution/README.md) to develop a candidate change and have a separate reviewer assess the evidence.
- The [methodology benchmark](.benchmark/methodology/README.md) asks a model to assemble Bots and Teams from user requirements, then tests them on hidden work orders. Run `node .benchmark/bench.mjs method run delivery` to preview the CLI and full Skill comparison. Add `--execute` to start agents. Run `node .benchmark/bench.mjs check` to verify the 36 [single-agent tasks](.benchmark/README.md) offline.
- [Interactive collaboration study](docs/team-experiments.html) (download and open offline in a browser) and [records from both rounds](docs/team-experiments.md): compare time, usage and acceptance for solo and team runs (Simplified Chinese).
- Paradigm and design principles: [`docs/PARADIGM.md`](docs/PARADIGM.md)
- Self-contained Agent Skill: [`skills/herdr-bots/`](skills/herdr-bots/SKILL.md) ships `SKILL.md`, `references/`, `scripts/bots.mjs`, standalone adapters, assets and the generated private npm package manifest `package.json`. Run `bots --skill` for the agent manual or `bots <cmd> --help` for full flags.
- Detailed guides: [installation](skills/herdr-bots/references/install-and-setup.md), [teams and roles](skills/herdr-bots/references/teams.md), [authoring bots](skills/herdr-bots/references/authoring-bots.md), [Kanban and ask board](skills/herdr-bots/references/board.md), [adapting a new CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md).

## Development

In the development checkout, run `npm ci`, `npm run typecheck` and `npm test` (installing dependencies and running tests rebuild the bundle). The root `package.json` points `bin.bots` and `scripts.bots` at the built entry `skills/herdr-bots/scripts/bots.mjs`: after building, use `npm run bots -- resolve console --cwd .` or `npm run bots -- run console --cwd .`. To verify local `npx --offline --no --ignore-scripts bots --version`, use an isolated cache (for example `npm_config_cache=<temp dir>`) or run `node skills/herdr-bots/scripts/bots.mjs --version` directly, since old npm 11 local npx caches can retain a stale bin path. Ordinary projects copy the Skill and run `node .agents/skills/herdr-bots/scripts/bots.mjs` directly, with no project bin and no `npx` CLI download.

Run `npm run hooks:install` to enable `.githooks/pre-commit`, and `npm run check:bundle` to verify staged files against the distribution; if it fails, run `npm run build` and stage the matching artifacts. Commit scope, hook behavior and verification steps are in [AGENTS.md](AGENTS.md). GitHub Actions checks the original index on pushes and pull requests.

## License

MIT
