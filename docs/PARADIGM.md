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

### Responsive sessions

Every launch starts with the caller CLI's bundled session rules. They apply to standalone bots, Console, Coordinator, peer bots, and all team roles even when context filters and skill selection omit every optional source. The rules guide command scheduling and notification handling. The adapter carries the rules into the session. The host still controls actual process execution.

The caller resolves per-launch project trust from its own settings and the canonical working directory. Project trust controls loading project resources independently of tool permissions and role restrictions. Adapters declare support for per-process trust flags. Global CLI state remains with the user. During asynchronous startup, a prompt can suspend delivery. The original watcher resumes on idle within a bounded interval and leaves the decision to the operator.

Console keeps the user conversation open, resolves intent and defines acceptance. With permission it hands off directly to an executor, Coordinator or a team leader. Coordinator owns one project, checks its rules and scales verification from L0 to L3. It can work directly or organize authorized subtasks. Each caller accepts work from its direct assignees. Team leaders own internal milestones, reviews, retries and cleanup. They report a verified result or escalate a blocker that needs the caller. Console yields after queueing and resumes on a direct report, user request or exception. Children message their verified existing owner. Keep the same assignment with its active owner. File notifications are reserved for agreed deliverables from direct assignees without a reply channel.

### Unified skills and tools capability layer

Skills and Tools travel with the harness. `bots skills ls/read` and `bots tools ls/show/run` resolve the same visible set that `bots resolve` previews, using the session identity (`HERDR_BOTS_HOME`, `BOTS_CURRENT_BOT`, `BOTS_CURRENT_TEAM`/`BOTS_CURRENT_ROLE`, `BOTS_CURRENT_MODE`, `BOTS_CURRENT_REPO`) or explicit preview flags. Skills resolve once per effective name as `cwd < repo < bot < team < role` (built-in `bots-cli` stays separate). Tools load only from controlled `.herdr-bots/` layers as `repo < bot < team < role`; within one layer `*.local.*` overrides shared names, same-layer same-nature duplicates report an error, and final `ro` gating hides and rejects every `rw` tool. Tool modules use native Node `import()` for `.ts`/`.mts`/`.mjs`/`.js`, standard JSON Schema input validation, and a hard `ro`/`rw` boundary. Single-bot `run`/`resolve`, non-session capability queries and teams default to the caller directory; explicit `--cwd <dir>` overrides it, including a bot directory. Launches inject only a compact `<available_tools>` index and keep full schemas one `bots tools show` call away, so context stays small and every coding CLI shares the same delivery path. Offline tool types at `.herdr-bots/runtime/types/tool.d.ts` keep authoring ergonomic without project installation.

### Managed commands and anti-stall

Agents run slow builds, tests and servers through `bots exec -- <cmd...>`: background by default, logs and atomic metadata under `runtime/jobs/`, `hc` `kind=job` children auto-removed on exit, one `[JOB]` line to a live local owner, and `--wait`/`ls`/`log`/`stop` with ownership checks. The single-instance board reuses live `hc` snapshots and open asks rather than spawning watchers. It recovers state from labels (`bots.inbox_seq`, `bots.progress_seq`, `bots.nudged_seq`, `bots.stalled_seq`, `bots.state`, `bots.run_stalled_sig`): an unresolved idle dynamic leaf with an empty waiting set receives one `[HARNESS_NUDGE]`, then `[STALLED]` goes to its owner after another window; an early exit sends `[CRASHED]` immediately, and a fully idle collaboration run sends one deduplicated `[RUN_STALLED]` to its leader or owner. Active children, own jobs and own open asks keep the waiting set nonempty.

### Tasks, handlers and the board

A **Task** is a durable unit of work with its own **Timeline**; canonical terminology lives in `GLOSSARY.md` and ownership, timeline visibility and handler-workspace decisions in `docs/adr/`. A Bot declares `taskHandler` (`resident` or `per-task` with capabilities) and joins the live Handler catalog that the Board, router and `bots task handlers --json` share. `bots task create/ls/show/handlers/handoff/reply/done/followup --json` persists tasks under `.herdr-bots/runtime/board/tasks/`; a task has at most one **Owner** and bound **Workers**, `ownerEpoch` advances on every `handoff`, and running Workers must be confirmed with `--force` before handoff. Creation requires `--handler`, including for `router`. The configurable `defaultWorkspace` appears first and lends definitions to other workspaces. Use `--workspace` for the source and `--cwd` for isolated execution in the target. For per-task Owners and running Workers bound to the current epoch, `bots ask` inherits `$BOTS_TASK_ID`. Resident Owners use `bots ask --task-id <id>`. Timeline and inbox share one answer delivered to the asker by default. Workers still report to their starter. Timeline shows resident Owners only task events and clean replies while streaming per-task Owners and bound Workers. `bots board web` and `bots board tui` reuse the single service; the Web UI adds workspace pages (`Bots & Teams`, `文件`, `Teams / Run`), lazy file tree/preview with lease-bound SSE refresh, a live-preflight quick launch modal and Task Feed masonry.

Stability and native boundaries belong to the same execution model: live local `reply_to` pipelines join the waiting set so waiters are not nudged, auto boards stay alive while any workspace has a delivering Ask or working Task, foreground `bots board start` preserves host `kind` and restores temporary labels on exit/SIGINT/SIGTERM, Codex always passes `--disable multi_agent`, Pi excludes native subagent tools, and AGY's `PreToolUse` hook blocks `ask_question`, `schedule`, `run_command` with `IsDaemon` true and writes carrying `ArtifactMetadata`, redirecting to `bots ask`/`bots exec`/`bots artifact`.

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

   Three user-level concepts stay distinct while preserving those boundaries. A **global executable entry** is optional and only provides a `bots` command outside projects: the Skill directory is a private zero-dependency local npm package with `npm install -g --install-links <Skill dir>` and `npm uninstall -g herdr-bots`, while its npm global scope never selects a workspace. A **personal workspace** at `~/.herdr-bots/` is chosen explicitly with `-g`/`--global`, never inherited implicitly by ordinary projects under the home directory, and keeps the shared-bot write boundary inside `~/.herdr-bots/`. A **project workspace** uses direct Node execution of the complete Skill (`node <Skill>/scripts/bots.mjs`): zero project install, no project bin, ancestor discovery and owning-repository write boundary, while `setup` only initializes `.herdr-bots/` and leaves host manifests, lockfiles and user files alone. In the herdr-bots development repository, root `package.json` `bin.bots` and `scripts.bots` both target the built Skill entry `skills/herdr-bots/scripts/bots.mjs`, so local `npm run bots` and `npx bots` resolve to the same artifact; ordinary projects still copy only the Skill and run direct Node without a project bin or `npx` download. Launching child bots creates the internal `runtime shim` under `.herdr-bots/runtime/bin/bots`; when the CLI entry lives in a linked Git worktree whose checkout differs from `callerHome`, the caller `runtime/bin` stays untouched and the shim materializes under `.herdr-bots/runtime/bin-alt/<hash>/` instead. On Windows it provides `bots` (Git Bash/POSIX), code-page-independent `bots.cmd` and the internal ASCII helper `herdr-bots-launcher.ps1` preserving console state, arguments, cwd and exit codes. Supported entry points are the only launchers agents should create.
