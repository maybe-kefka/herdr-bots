# The `herdr-bots` Paradigm: Harness Engineering

> **LLMs don't need bots. Agents need isolated harnesses — the discoverable context, rules, and abilities that define them.**

## 1. What Actually Defines an Agent

A foundation model (LLM) is a general reasoning engine; it does not need a persona or a "bot" wrapper. What turns an LLM into a reliable **Agent** is the **Harness** surrounding it:

```text
Agent   = LLM + Harness
Harness = Discoverable Context + Rules + Abilities (skills, tools, guardrails)
```

These three ingredients sit at the same level as one cohesive unit. Isolating only one while leaking the rest breaks the agent: a reviewer told to be read-only still degrades if its context is flooded with 40 unrelated skills or if it still holds `edit`/`write` tools.

What must be isolated is **the entire harness**.

## 2. Two Real-World Cracks in Repo-Colocated Skills

The skill format naturally led to colocating `AGENTS.md` and `.agents/skills/` with each repository. Domain truth belongs with the code—that default is right. Yet putting everything flat under `.agents/skills/` breaks down in two concrete ways:

### Crack 1: Shipped Skills vs. Dev Skills (`dependencies` vs. `devDependencies`)

Package managers like `npm` learned decades ago to separate what a project **ships** (`dependencies`) from what you use **to build it** (`devDependencies`).

Skills have the exact same split:
- **Shipped / Deliverable skills** are part of the project's public interface—guides and workflows meant for consumers or external agents operating the project.
- **Development / Workflow skills** (`tdd`, `code-review`, `grilling`, `domain-modeling`, `diagnosing-bugs`, `retro`) are craft tools used to *develop* the project.

Mixing both in one `.agents/skills/` directory pollutes the project's exported skill surface with internal development tooling.

### Crack 2: Flat `.agents/skills/` Causes Agent Confusion

Even within the same repository, different tasks require incompatible harnesses:
- **Planning / Modeling**: domain glossary, ADRs, grilling & prototyping skills; no code edits.
- **Implementation**: writable worktree, spec/tickets, TDD loop, build/test commands, subagent delegation.
- **Code Review**: clean independent context, review standards, strict read-only tools.
- **Diagnostics / Local Ops**: debugging baselines and machine-local operational runbooks that must stay out of Git.

Dropping every skill flat into `.agents/skills/` exposes all of them to every session at once—causing trigger collisions between similar skills, diluted attention, and leaky permissions. It is the agentic equivalent of a **Big Ball of Mud**.

## 3. Moving One Layer Above Code Engineering

When humans authored every line of code, engineering discipline focused on **Code Architecture**—controlling boundaries, dependencies, and discoverability across modules:
- `dependencies` vs. `devDependencies` separated deliverables from build tooling.
- Backend evolved **DDD** (Bounded Contexts); frontend evolved **FSD** (Feature-Sliced Design).

In the **vibe coding** era, agents increasingly write and refactor the code itself. The highest-leverage architectural work for humans moves one level up: **Harness Engineering**—architecting the boundaries, discoverability, and isolation of the harnesses that drive agents.

| Problem | Software Engineering | Harness Engineering (`herdr-bots`) |
| --- | --- | --- |
| Product vs. Dev tooling mixed | `dependencies` vs. `devDependencies` | Shipped skills stay clean in `skills/` / `.agents/skills/`; dev & workflow skills live inside `.herdr-bots/bots/<name>/skills/` |
| Flat global scope causes confusion | **DDD** (Bounded Context) / **FSD** (Feature Slices) | **Isolated Bot Harnesses** — each bot mounts only its task-scoped context, rules, skill allowlist, and tool guardrails |

In `herdr-bots`, a **Bot** is not a role-playing character—it is a **modular, isolated harness unit**.

## Teams and roles

A bot is independently usable. A team binds bots to roles and owns orchestration, contracts and verification scripts. A run starts at its leader and shares a run ID across child roles. The CLI verifies declared permissions and composes only the selected role instructions, role-private skills/tools and selected team items. Agents advance the workflow. Context subjects (`repo`, `bot`, `team`, `role`) share one four-piece layout: optional `AGENTS.md`, `AGENTS.local.md`, `skills/` and `tools/` (Bot keeps legacy `memory.local.md`; repo local rules follow shared rules; target `cwd` keeps only native rules and `.agents/skills/`, never `cwd/tools`). Prompts inject uniformly as `session → bot → repo → team → role`, shared before local inside each subject. Role-private `roles/<role>/skills/` and `roles/<role>/tools/` auto-discover while team loads only named selections; legacy `roles.<role>.tools` relative paths remain supported.

### Default Bot templates

`bots setup` and `bots init <name> --template <template>` provide three assignment templates. For Handlers, use `board setup --with-supervisor --with-router` or `board init <name> --template router`. `board setup` can combine both groups in one invocation.

- `router` is a per-task Handler. It clarifies the goal and hands off to a suitable Handler, preferring local ones.
- `supervisor` is a resident Handler for delivery, coordination and review. It tracks decisions and reports separately for each Task.
- `coordinator` manages one assignment independently or as a team leader. It verifies deliverables and closes only the child terminals it started.
- `implementer` completes the agreed work within its write boundary and reports check results.
- `inspector` conducts a read-only review and cites evidence for its findings.

Define specialized workflows and verification levels in project or role instructions.

### Responsive sessions

Each launch selects session rules by role, mode and spawn permissions, even when optional context is filtered out. `bots resolve` previews `sessionProfile` and `sessionRulesPath`. New sessions load updated rules. During [upgrades](../skills/herdr-bots/references/install-and-setup.md#upgrades), keep the same Skill path and Node commands. Coordinate a restart to update a running Board.

The caller resolves per-launch project trust from its own settings and the canonical working directory. Project trust controls loading project resources independently of tool permissions and role restrictions. Adapters declare support for per-process trust flags. Global CLI state remains with the user. During asynchronous startup, a prompt can suspend delivery. The original watcher resumes on idle within a bounded interval and leaves the decision to the operator.

Callers verify their direct assignees’ work. Keep corrections with the original assignee. Report results or blockers to the caller. Use file notifications only for agreed deliverables from direct assignees without a reply channel.

### Unified skills and tools capability layer

Skills and Tools travel with the harness. `bots skills ls/read` and `bots tools ls/show/run` resolve the same visible set that `bots resolve` previews, using the session identity (`HERDR_BOTS_HOME`, `BOTS_CURRENT_BOT`, `BOTS_CURRENT_TEAM`/`BOTS_CURRENT_ROLE`, `BOTS_CURRENT_MODE`, `BOTS_CURRENT_REPO`) or explicit preview flags. Skills resolve once per effective name as `cwd < repo < bot < team < role` (built-in `bots-cli` stays separate). Tools load only from controlled `.herdr-bots/` layers as `repo < bot < team < role`; within one layer `*.local.*` overrides shared names, same-layer same-nature duplicates report an error, and final `ro` gating hides and rejects every `rw` tool. Tool modules use native Node `import()` for `.ts`/`.mts`/`.mjs`/`.js`, standard JSON Schema input validation, and a hard `ro`/`rw` boundary. Single-bot `run`/`resolve`, non-session capability queries and teams default to the caller directory; explicit `--cwd <dir>` overrides it, including a bot directory. Launches inject only a compact `<available_tools>` index and keep full schemas one `bots tools show` call away, so context stays small and every coding CLI shares the same delivery path. Offline tool types at `.herdr-bots/runtime/types/tool.d.ts` keep authoring ergonomic without project installation.

### Managed commands and anti-stall

Agents run slow builds, tests and servers through `bots exec -- <cmd...>`: background by default, logs and atomic metadata under `runtime/jobs/`, `hc` `kind=job` children auto-removed on exit, one `[JOB]` line to a live local owner, and `--wait`/`ls`/`log`/`stop` with ownership checks. `--hint-interval <sec>` (default 300, `0` disables, non-negative integer only) drives an unref'd wrapper timer stored in metadata `hintIntervalSec`/`lastHintAt`/`hintCount`/`hintUpdatedAt`: once `hintIntervalSec` elapses after `max(startedAt, lastHintAt, hintUpdatedAt)`, a running job sends one `[JOB_HINT]` line (`elapsed`/`silent` as compact durations, `silent` from log mtime or `startedAt`, with adjust/log/stop commands) to a live idle local owner; success atomically updates `lastHintAt` and `hintCount`, busy or offline owners never block the child or stack duplicate reminders, failed deliveries retry throttled one interval after the last attempt anchor, exit clears the timer, and the wrapper re-reads metadata so the interval can be adjusted while running. `bots exec hint <job-id> --interval <sec> [--json]` atomically updates `hintIntervalSec` (`0` disables) and `hintUpdatedAt` for a running job from the same local owner terminal, reusing `bots exec stop`'s ownership checks and printing the updated record with `--json`. Older records without hint fields stay readable with defaults. The single-instance board reuses live `hc` snapshots and open asks rather than spawning watchers. It recovers state from labels (`bots.inbox_seq`, `bots.progress_seq`, `bots.nudged_seq`, `bots.stalled_seq`, `bots.state`, `bots.run_stalled_sig`): an unresolved idle dynamic leaf with an empty waiting set receives one `[HARNESS_NUDGE]`, then `[STALLED]` goes to its owner after another window; an early exit sends `[CRASHED]` immediately, and a fully idle collaboration run sends one deduplicated `[RUN_STALLED]` to its leader or owner. Active children, own jobs and own open asks keep the waiting set nonempty.

AGY sessions materialize a zero-dependency stdio MCP plugin into the bundle at `.agents/plugins/herdr-bots-exec/`: `plugin.json` declares `{ "name": "herdr-bots-exec" }` and `mcp_config.json` registers a `mcpServers` entry whose `command` is `process.execPath` and whose `args` are `assets/core/agy-exec-mcp.mjs --context <bundle>/.agents/session-context.json`. Everything is generated inside the bundle; nothing is written to `~/.gemini/config/` or user home configuration. `session-context.json` adds read-only `boardEnabled`, derived without importing the board package from whether the launch context includes the `board-cli` skill (`skillEntries` name or `skillPaths` directory), so board availability travels with the bundle key.

The server's three orthogonal tools reuse the session `PATH` (`bots`/`hc`/`board`) and `session-context.json` instead of duplicating business logic: `bots_exec` starts managed commands through `bots exec` (`argv` preferred or shell-wrapped `command`, optional `name`/`cwd`/`scope`/`wait`/`timeoutSec`/`hintIntervalSec`, rejecting bare `hc run pi|agy|codex`), `bots_exec_manage` delegates `ls`/`log`/`stop`/`hint`, and `herdr_cli` runs bounded `bots`/`board`/`hc` commands (default 30s, max 60s, timeout kills and returns truncated output) while rejecting `hc wait`, bare `hc run` coding CLIs and `bots exec`. Sessions without Board permission (`boardEnabled !== true` or no `board` on `PATH`) neither advertise nor run `board`. The server speaks JSON-RPC 2.0 over stdio (`server/discover`, `initialize`, `notifications/initialized`, `tools/list`, `tools/call`), passes through session identity and forces `BOTS_CURRENT_MODE=ro` in read-only sessions so `bots`/`board` keep enforcing `ro` and `spawn` boundaries.

The bundle's `.agents/hooks.json` keeps `SessionStart` for conversation observation and registers the `PreToolUse` matcher `invoke_subagent|define_subagent|run_workflow|swarm|run_command|manage_task|ask_question|schedule|write_file|edit_file`. In `PreToolUse`, `run_command` and `manage_task` are denied unconditionally—regardless of `CommandLine`, `IsDaemon`, empty or arbitrary arguments—with a reason pointing to the MCP tools `bots_exec`, `bots_exec_manage` or `herdr_cli`; existing native subagent/workflow, `ask_question`, `schedule` and `ArtifactMetadata` write blocks are unchanged. Pi and Codex rules and behavior stay the same.

### Tasks, handlers and the board

Use `npm run bots` for orchestration and `npm run board` for collaboration in this repository. `bots run` and `bots team run` provide `bots-cli` and base rules without service discovery. Unbound delegates use `bots reply`. Only Owners and bound Workers receive `board-cli`, the additional launcher and Task rules.

Start the service explicitly with `board start`, `board --bg` or `board start --api-only` for HTTP/SSE without the Web UI. `board task`, `board ask`, `board inbox` and `board artifact` use the running Board API or the local `.herdr-bots/runtime/board/` store. Only Board collaboration commands use `--no-board`, `board: false` or `BOTS_NO_BOARD=1` to skip discovery and connection. Check uncertain writes before retrying. Live reminders, digests and Web previews require a service. See [Board lifecycle](adr/0008-monorepo-and-board-decoupling.md).

A **Task** is a durable unit of work with its own **Timeline**; canonical terminology lives in `GLOSSARY.md` and ownership, timeline visibility and handler-workspace decisions in `docs/adr/`. A Bot declares `taskHandler` (`resident` or `per-task` with capabilities) and joins the live Handler catalog that the Board, router and `board task handlers --json` share. `board task create/ls/use/show/handlers/handoff/reply/done/followup --json` persists tasks under `.herdr-bots/runtime/board/tasks/`; a task has at most one **Owner** and bound **Workers**, `ownerEpoch` advances on every `handoff`, and running Workers must be confirmed with `--force` before handoff. Creation requires `--handler`, including for `router`. The configurable `defaultWorkspace` appears first and lends definitions to other workspaces. Use `--workspace` for the source and `--cwd` for isolated execution in the target.

Only the current Owner binds Workers with `board task run <bot>` or `board task team <team>`. Workers report to their original starter via `board reply` even after handoff. After acceptance use `board close <target>` to reclaim the terminal.

For per-task Owners and running Workers bound to the current epoch, `board ask` inherits `$BOTS_TASK_ID`. On `[TASK_DIGEST]`, resident Owners select each Task with `board task use <id>` to retrieve unread events. Another Task’s delivery or digest makes the selection stale. Reselect or override one call with `--task-id <id>`. User decisions require structured `board ask` fields. Timeline and inbox share one answer delivered to the asker by default.

Open `#task=<id>` for the description, message-specific attachments and Timeline. Safe Markdown over three rendered lines folds until expanded. Event Flow shows verified steps from dedicated sessions and attributable segments of resident sessions. Click an avatar to open the bounded terminal-wide summary. Pi, Codex, AGY and workspace adapters use the [session observability contract](adr/0007-adapter-session-observability.md).

The current Owner acknowledges assignments and `[TASK_FOLLOWUP]` with `board task reply --task-id <id> --message "<update>"`, for progress needing no immediate reply. Use `--result` for milestone or final delivery. Worker blockers go to the starter. Only an explicit Owner escalation or open Asks require user attention. Each pending event in the current Task and epoch can trigger one reminder after 9 s idle, even after dispatch. A digest defers individual reminders until selection. Reading leaves events pending. The Owner can repeat `--ack <eventId>` for the `event_id` values addressed by a reply. By default, replies and Owner Asks acknowledge only deliveries confirmed before the turn began. See [Owner receipts](adr/0006-task-owner-response.md).

`board web` and `board tui` reuse the single service; the Web UI adds workspace pages (`Bots & Teams`, `文件`, `Teams / Run`), lazy file tree/preview with lease-bound SSE refresh, a live-preflight quick launch modal and Task Feed masonry.

Live local `reply_to` pipelines join the waiting set to suppress idle reminders. Foreground `board start` preserves host `kind` and restores temporary labels on exit, SIGINT or SIGTERM. Codex always passes `--disable multi_agent`, Pi excludes native subagent tools, and AGY's `PreToolUse` hook blocks native subagents/workflows, `ask_question`, `schedule`, every `run_command`/`manage_task` (ignoring `IsDaemon`) and writes carrying `ArtifactMetadata`, redirecting to `board ask`, the MCP tools (`bots_exec`/`bots_exec_manage`/`herdr_cli`) or `board artifact`.

## 4. Five Design Principles

1. **Isolate the Whole Harness**
   Scope discoverable context, rules, and abilities together. Each bot carries its own `AGENTS.md`, explicit `skills/` allowlist, and tool/mode policy rather than inheriting an unfiltered global pool.
2. **Separate Shipped Skills from Dev Harnesses**
   Keep `.agents/skills/` (or `skills/`) strictly for deliverable skills meant for consumers. Move development, review, planning, and operational craft into task-scoped `.herdr-bots/bots/<name>/` bundles.
3. **Keep Four Axes Orthogonal**
   - **Domain Truth (`cwd`)**: target repository code, `AGENTS.md`, and `.agents/skills/` (highest source of truth).
   - **Task Harness (`bots/<name>/`)**: portable rules, workflow skills, and tool boundaries (versioned in Git).
   - **Machine Memory (`repos/` + `AGENTS.local.md`)**: durable local operational knowledge and lessons (isolated from target repo history).
   - **Execution Engine (`config.local.jsonc` + `adapters/*`)**: the caller selects one complete `launch` by explicit `--launch <name>`, team role, exact bot reference or workspace default, in that order. Each binding and each `fallback` entry accepts an inline launch or a name from `launches`. References resolve after inheritance, with unknown names and cycles rejected. Each entry keeps its defining file for relative commands and environment lookup. Each bot stays portable across machines.
4. **Enforce Guardrails by Construction**
   A read-only reviewer should not merely be *asked* not to edit files—its adapter removes write tools or engages a read-only sandbox. An external workspace should not merely be *asked* not to mutate shared bot definitions—the CLI rejects tracked `.herdr-bots/bots/` writes outside the owning repository.
5. **Plain Files, Zero Global State, Swappable Engines**
   Harness engineering should yield transparent, versionable filesystem assets rather than lock-in to a proprietary ADE or single vendor CLI. Each workspace is one self-contained `.herdr-bots/` directory with zero implicit global config, transparent cross-repo peer calls (`<peer>:<bot>`), and pluggable CLI adapters—**Simple Harness, Bots Anywhere.**

   Copy the complete [herdr-bots Skill](../skills/herdr-bots/SKILL.md) for direct Node use throughout the project. Skip global installation by default. The guide offers three independent choices. Each needs explicit consent.

   - Register both project commands, as in this repository's `npm run bots` and `npm run board`, or use `node .agents/skills/herdr-bots/scripts/bots.mjs` and `node .agents/skills/herdr-bots/scripts/board.mjs`.
   - Install global `bots` from the private zero-dependency package with `npm install -g --install-links ./.agents/skills/herdr-bots` after checking the prefix and backing up conflicts. Remove with `npm uninstall -g herdr-bots`. npm's scope leaves workspace selection unchanged.
   - Initialize a **project workspace** with `bots setup` or include Handlers with `board setup`. Setup only writes within `.herdr-bots/`. Choose a **personal workspace** explicitly with `-g` or `--global`. Ordinary projects skip it. Shared-bot writes there require a cwd inside `~/.herdr-bots/`.

   The internal `runtime shim` puts `runtime/bin-core/` first on `PATH` for ordinary sessions with only `bots`, preserving trusted `runtime/bin/bots`. Task sessions use `runtime/bin/` with both commands. Cross-checkout launches use `runtime/bin-alt/<hash>/`. On Windows it provides `bots` (Git Bash/POSIX), code-page-independent `bots.cmd` and the internal ASCII helper `herdr-bots-launcher.ps1` preserving console state, arguments, cwd and exit codes. Supported entry points are the only launchers agents should create.
