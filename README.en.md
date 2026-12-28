<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

[简体中文](README.md) · **English**

[Quick Start](#quick-start) · [How it works](#how-it-works) · [Command Cheat Sheet](#command-cheat-sheet) · [Teams and Handoff](#teams-and-async-handoff) · [More Docs](#more-docs)

</div>

---

Store an agent's instructions, skills, tool permissions and collaboration rules as portable **Bots** and **Teams**, then launch them in any project. `herdr-bots` is a zero-project-install, zero-global-state local Harness: Pi is a first-class CLI, alongside AGY, Codex and custom adapters.

## Quick Start

Requires Node.js 22.19+, [herdr-core](https://github.com/herdrdev/herdr-core) (`hc`) and an authenticated coding CLI (Pi default). Copy the complete Skill directory to `.agents/skills/herdr-bots/`; there is no project install, project bin or `npx`. From the project root run:

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-console --with-coordinator
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-supervisor --with-router
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve console --home . --cwd . --json
node .agents/skills/herdr-bots/scripts/bots.mjs run console --home . --cwd .
```

`setup` writes only inside `.herdr-bots/`, preserves existing bots/settings/host files and refreshes schemas plus `runtime/types/tool.d.ts`. `--with-supervisor` adds the resident project handler (`software-dev`, `code-review`, `release`), `--with-router` the read-only per-task routing handler; `--with-console` stays compatible and new projects prefer `supervisor`. `doctor` exits 0; preview shows `home`, `cwd`, `launch`, `mode` and `cliCommand.trust`. Launched agents inherit `bots` on `PATH`; in a project shell substitute `node .agents/skills/herdr-bots/scripts/bots.mjs`. Run `npm run build` first in this checkout.

## How it works

- **Bot = standalone Harness:** each bot owns `AGENTS.md`, `skills/`, `bot.jsonc` and permission boundaries; teams own workflow, contracts and acceptance checks. Terminology lives in [GLOSSARY.md](GLOSSARY.md); ownership, timeline and handler decisions in [docs/adr/](docs/adr/).
- **Single `launch` and project trust:** `launches.<name>` holds a complete launch config; `defaults.launch`, `bots[ref].launch` and `roles[team/role].launch` select inline settings or a name (`--launch` → role → bot → default; exclusive with `--cli`; `--fallback`/`--provider`/`--model`/`--thinking`). `trustedRoots` and `trust` control per-launch native trust without touching global CLI state; tool permissions stay separate.
- **Context subjects, Skills and Tools:** `repo`/`bot`/`team`/`role` share `AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/` (Bot keeps `memory.local.md`); prompts inject `session → bot → repo → team → role`, shared before local, while `cwd` keeps only native rules and `.agents/skills/` (never `cwd/tools`). Skills deduplicate as `cwd < repo < bot < team < role` (`bots-cli` separate); tools stack as `repo < bot < team < role`, auto-discover `roles/<role>/tools/`, load only selected team entries, override via same-layer `*.local.*`, fail on duplicates and hide/reject `rw` under final `ro`. `bots skills ls/read` and `bots tools ls/show/run` match `bots resolve`; launches inject `<available_tools>`; offline types live at `runtime/types/tool.d.ts`. Single-bot and team calls default to the caller directory (`--cwd <dir>` overrides); writes stay in the owning repository and `bots memory` writes only `*.local.*`.
- **Managed commands:** `bots exec [--wait] -- <cmd...>` runs slow builds, tests and servers in the background with logs and atomic metadata under `runtime/jobs/`; with `hc` it is a `kind=job` child auto-removed with `--rm` that sends one `[JOB]` line to a live local owner on exit. `--wait` relays exit codes; `bots exec ls`/`log`/`stop` inspect or stop jobs.
- **Board, tasks and workspaces:** `bots board` serves the single-instance Web UI, terminal inbox TUI and ask board; `bots board web` / `bots board tui` reuse the same service and give a link or attach the TUI. Top-level runs auto-enable it. The sidebar accordion holds tasks, inbox (待处理/投递异常/已归档/全部), artifacts, the global `hc` terminal tree and workspaces; workspace pages have `Bots & Teams`, `文件` and `Teams / Run` tabs aligned to 1240px. `bots task create/ls/show/handlers/handoff/reply/done/followup --json` persists tasks; bots declare `taskHandler` (resident or per-task) and `defaultWorkspace` sets the routing origin. The Task Feed is a shortest-column masonry feed; Timeline keeps only this task's events/replies/asks and streams exclusive runs before collapsing to the conclusion; `bots ask --task-id` shares one card between Timeline and inbox. Only the current Owner (`HC_TERMINAL_ID`) hands off or closes, `ownerEpoch` increments, running Workers reject handoff unless `--force` confirms, and launches/handoffs pass `BOTS_TASK_ID`/`BOTS_TASK_DIR`. `bots inbox` offers a lightweight terminal inbox; `bots artifact` hosts sandboxed artifacts. The Web UI `文件` view lazily browses and previews with lease-bound SSE refresh (`ETag`/304 cache, virtual tree, context menus), a `快捷启动` modal with live resolve preflight, and one preview modal opening an interactive terminal drawer.
- **Anti-stall and stability:** recover from live `hc` snapshots, open asks and labels `bots.inbox_seq`/`progress_seq`/`nudged_seq`/`stalled_seq`/`state`/`run_stalled_sig`: an empty waiting set (children, `kind=job`, asks, live `reply_to` pipelines) for a full idle window sends `[HARNESS_NUDGE]`, then `[STALLED]` to the owner; early exit sends `[CRASHED]`; an idle run sends one `[RUN_STALLED]`. `--no-board` disables only centralized monitoring. Auto boards stay alive for any delivering Ask or `routing`/`working` task and delivering cards show offline/reconnecting while SSE drops. Foreground `bots board start` keeps the host `kind` and restores temporary labels on normal exit, SIGINT and SIGTERM.
- **Collaboration and native boundaries:** `bots reply` wraps `[RESULT]`/`[BLOCKED]` and validates live targets; `bots send` routes pipeline/mesh messages and `[HANDOFF]` by address, role, scope or name; `bots close` cleans owned terminals bottom-up behind guards; `--reply-to <target>` with `--bg` names an aggregation node and pure-delivery watchers remove themselves (`--rm`). Codex passes `--disable multi_agent`; Pi excludes native subagent tools; AGY's `PreToolUse` hook blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true` and writes carrying `ArtifactMetadata`, pointing to `bots ask`/`bots exec`/`bots artifact` while ordinary work keeps permissions.

## Workspace and optional global command

Workspace resolution uses explicit `--home <dir>` or `-g/--global` (mutually exclusive), then `$HERDR_BOTS_HOME`, then the nearest ancestor `.herdr-bots/`; ordinary projects skip the personal workspace. The personal workspace lives at `~/.herdr-bots/`, selected explicitly with `-g` or `--global`; shared-bot writes require a cwd inside it.

Only install the optional private npm package to run `bots` outside projects (zero dependencies, no install hooks, unpublished). First inspect `bots`/`bots.cmd`/`bots.ps1` and package directories under `npm prefix -g`, back up conflicts and never use `--force`:

```bash
npm install -g --install-links <local Skill directory>
npm uninstall -g herdr-bots
```

`--install-links` copies the package so moving or deleting the source still works; npm's `-g` scope never selects a workspace. Launches prepend `<caller>/.herdr-bots/runtime/bin/bots` to `PATH`; linked worktrees with another checkout use `runtime/bin-alt/<hash>/`. Windows provides `bots`, code-page-independent `bots.cmd` and the internal `herdr-bots-launcher.ps1`; use supported entry points and do not hand-write launchers.

## Command Cheat Sheet

| Goal | Preview | Act |
| --- | --- | --- |
| Conversation / project | `bots resolve console\|coordinator --cwd . --json` | `bots run console\|coordinator --cwd .` |
| Create or call a bot | `bots init reviewer --mode ro --spawn forbidden` | `bots run reviewer --cwd .` |
| Configure launch | `bots config <bot> --json` / `--role <team/role>` | `bots config --edit` |
| Skills and tools | `bots skills ls --json` / `bots tools ls --all --json` | `bots skills read <name>` / `bots tools run <name> --input <json>` |
| Tasks and handlers | `bots task handlers --json` / `bots task show --task-id <id> --json` | `bots task create --title "..." [--handler <name>]` / `bots task handoff <handler> --task-id <id>` |
| Teams | `bots team resolve <team> --all --cwd . --json` | `bots team run <team> --cwd .` |
| Reply / route / close | `bots reply --help` | `bots reply --result "..."` / `bots send <target>` / `bots close <target> --tree` |
| Board and asks | `bots board status --json` | `bots board web` / `bots board tui` / `bots ask` / `bots inbox` |

`resolve` stays read-only. Runtime passthrough after `--` allows continuation and ordinary arguments while rejecting managed trust/permission/sandbox/tool/model/context/isolation flags, NUL bytes and `--ephemeral` conflicts; static `launch.args` stays strict.

## Teams and Async Handoff

[Choose the smallest team](skills/herdr-bots/references/choosing-a-team.md): keep one writer for small work and add a read-only role for an independent result or open question. Previews and launches with `--bg --async --task/--brief` return `target`, `watcher` and the actual `runId`; `--reply-to <target>` with `--bg` names a pipeline/fan-out aggregation node while keeping `owner`. Pure-delivery watchers start with `--rm`; failure `[DISPATCH]` notices include a single-line `reason=`; explicit `--watch` retains the watcher for `hc read`. For `delivery=blocked` the operator resolves the prompt and the watcher sends after idle within `--blocked-timeout`. Children report with `bots reply`, route or request rework with `bots send`, and owners close terminals with `bots close <target...> [--tree]`. See [teams and delivery](skills/herdr-bots/references/teams.md).

## More Docs

- [Install and setup](skills/herdr-bots/references/install-and-setup.md): workspace, `config.local.jsonc`, launches/fallback/trust and optional global command.
- [Authoring bots](skills/herdr-bots/references/authoring-bots.md): manifests, `taskHandler`, templates, context/skill filters, skills/tools.
- [Choosing a team](skills/herdr-bots/references/choosing-a-team.md) · [Teams and async handoff](skills/herdr-bots/references/teams.md)
- [Board and tasks](skills/herdr-bots/references/board.md): Task Feed/Timeline, workspace pages, files and quick launch, lightweight TUI, artifact sandbox and security.
- [Adapt a coding CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md): module contract, permissions, trust and verification.
- [Skill overview](skills/herdr-bots/SKILL.md) · [Glossary](GLOSSARY.md) · [ADRs](docs/adr/) · [`bots --skill` manual and paradigm](docs/PARADIGM.md)

## Development

Use `npm ci`; gates are `npm run typecheck`, `npm run build`, `npm test` and `npm run check:bundle`. Tests use the root devDependency `@earendil-works/pi-ai` faux provider/model (`test/support/pi-faux-*`) for deterministic offline acceptance while the Skill package stays dependency-free. Root `bin.bots`/`scripts.bots` point to the packaged `skills/herdr-bots/scripts/bots.mjs`; follow [AGENTS.md](AGENTS.md) to sync artifacts before committing. Benchmarks live under [`.benchmark/`](.benchmark/README.md). MIT License.