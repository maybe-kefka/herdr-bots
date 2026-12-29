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
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-router --with-supervisor --with-coordinator --with-implementer --with-inspector
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve implementer --home . --cwd . --json
node .agents/skills/herdr-bots/scripts/bots.mjs run implementer --home . --cwd .
```

`setup` only updates `.herdr-bots/`, preserving bots and settings while refreshing schemas and `runtime/types/tool.d.ts`. Handlers include `--with-router` (per-task routing, ro `spawn=false`) and `--with-supervisor` (resident delivery/coordination/review, rw `spawn="self"`). Other bots include `--with-coordinator` (coordinate one assignment, rw `spawn="self"`), `--with-implementer` (scoped work, rw `spawn=false`), `--with-inspector` (independent review, ro `spawn=false`). `spawn` accepts `false`/`true`/`"self"`/`"global"`/allowlist; local `bots.<ref>.spawn` extends or overrides with workspace maps. Teams support `team:<name>` child runs with cycle checks. `doctor` checks rule sections (exit 0 on success). Preview `home`, `cwd`, `launch`, `mode` and `cliCommand.trust`. Agents get `bots` on `PATH`. In a project shell use `node .agents/skills/herdr-bots/scripts/bots.mjs`. Run `npm run build` first in this checkout.

`bots resolve` previews `sessionProfile` and the planned `sessionRulesPath` without writing files. Pi, Codex and AGY load rules for the session role, mode and spawn policy. `bots --skill` shows applicable guidance in a session and the full manual outside it. `bots --skill --all` always shows the full manual. Live policy and the current Owner epoch govern access.

## How it works

- **Bot = standalone Harness:** each bot owns `AGENTS.md`, `skills/`, `bot.jsonc` and permission boundaries; teams own workflow, contracts and acceptance checks. Terminology lives in [GLOSSARY.md](GLOSSARY.md); ownership, timeline and handler decisions in [docs/adr/](docs/adr/).
- **Single `launch` and project trust:** `launches.<name>` holds a complete launch config; `defaults.launch`, `bots[ref].launch` and `roles[team/role].launch` select inline settings or a name (`--launch` → role → bot → default; exclusive with `--cli`; `--fallback`/`--provider`/`--model`/`--thinking`). `trustedRoots` and `trust` control per-launch native trust without touching global CLI state; tool permissions stay separate.
- **Context subjects, Skills and Tools:** `repo`/`bot`/`team`/`role` share `AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/` (Bot keeps `memory.local.md`); prompts inject `session → bot → repo → team → role`, shared before local, while `cwd` keeps only native rules and `.agents/skills/` (never `cwd/tools`). Skills deduplicate as `cwd < repo < bot < team < role` (`bots-cli` separate); tools stack as `repo < bot < team < role`, auto-discover `roles/<role>/tools/`, load only selected team entries, override via same-layer `*.local.*`, fail on duplicates and hide/reject `rw` under final `ro`. `bots skills ls/read` and `bots tools ls/show/run` match `bots resolve`; launches inject `<available_tools>`; offline types live at `runtime/types/tool.d.ts`. Single-bot and team calls default to the caller directory (`--cwd <dir>` overrides); writes stay in the owning repository and `bots memory` writes only `*.local.*`.
- **Managed commands:** `bots exec [--wait] -- <cmd...>` runs slow builds, tests and servers in the background with logs and atomic metadata under `runtime/jobs/`; with `hc` it is a `kind=job` child auto-removed with `--rm` that sends one `[JOB]` line to a live local owner on exit. `--wait` relays exit codes; `bots exec ls`/`log`/`stop` inspect or stop jobs.
- **Board and workspaces** — Top-level runs enable one Board. Reuse it with `bots board web` or `bots board tui`. The sidebar holds the Task Feed, inbox, artifacts, global `hc` tree and workspaces. Workspace tabs (`Bots & Teams`, `文件`, `Teams / Run`) offer SSE directory updates, ETag caching, previews, launch preflight and a terminal drawer.
- **Choose a Handler** — `bots task handlers --json` groups `taskHandler` declarations by workspace, `defaultWorkspace` first. Creation requires a Handler, including when choosing `router`. Use `--workspace` to disambiguate names. If no local Handler fits, borrow a default one with `--cwd` for an isolated launch in the target directory. Follow-ups and retries retain it. Humans see all tasks by default. Agents see their own tasks unless they run `bots task ls --all`.
- **Task collaboration** — Among agents only the current Owner can hand off. This increments `ownerEpoch` and requires `--force` if Workers are running. For per-task Owners and running bound Workers in this epoch, `bots ask` inherits `$BOTS_TASK_ID`. Resident Owners use `bots ask --task-id <id>`. Timeline and inbox share one answer delivered to the asker by default. Workers still report to their starter.
- **Anti-stall and stability:** recover from live `hc` snapshots, open asks and labels `bots.inbox_seq`/`progress_seq`/`nudged_seq`/`stalled_seq`/`state`/`run_stalled_sig`: an empty waiting set (children, `kind=job`, asks, queued reports, live `reply_to` pipelines) for a full idle window sends `[HARNESS_NUDGE]`, then `[STALLED]` to the owner; early exit sends `[CRASHED]`; an idle run sends one `[RUN_STALLED]`. `--no-board` disables only centralized monitoring. Auto boards stay alive for any delivering Ask or `working` task and delivering cards show offline/reconnecting while SSE drops. Foreground `bots board start` keeps the host `kind` and restores temporary labels on normal exit, SIGINT and SIGTERM.
- **Delivery** — If recipients are busy or editing drafts, `bots reply` and `bots send` may return `queued` with an `id`. Save it and wait. For `unknown`, confirm non-delivery before retrying. Asks stay `delivering`. Follow-ups keep the same Owner until confirmed offline.
- **Native boundaries** — Codex passes `--disable multi_agent`; Pi excludes native subagent tools; AGY's `PreToolUse` hook blocks `ask_question`, `schedule`, `run_command` with `IsDaemon: true` and writes carrying `ArtifactMetadata`, pointing to `bots ask`/`bots exec`/`bots artifact` while ordinary work keeps permissions.

## Workspace and optional global command

Workspace resolution uses `--home` or `-g/--global` (mutually exclusive), `$HERDR_BOTS_HOME`, then nearest ancestor `.herdr-bots/`; The personal workspace lives at `~/.herdr-bots/`, ordinary projects skip it, and shared-bot writes require a cwd inside it.

Install the optional private npm package only to run `bots` outside projects (zero dependencies, no hooks, unpublished). Inspect conflicts under `npm prefix -g`, back up first, never use `--force`:

```bash
npm install -g --install-links <local Skill directory>
npm uninstall -g herdr-bots
```

`--install-links` copies the package so moving or deleting the source still works; npm's `-g` scope never selects a workspace. Launches prepend `<caller>/.herdr-bots/runtime/bin/bots` to `PATH`; linked worktrees with another checkout use `runtime/bin-alt/<hash>/`. Windows provides `bots`, code-page-independent `bots.cmd` and the internal `herdr-bots-launcher.ps1`; use supported entry points and do not hand-write launchers.

## Command Cheat Sheet

| Goal | Preview | Act |
| --- | --- | --- |
| Scoped work / coordination | `bots resolve implementer\|coordinator --cwd . --json` | `bots run implementer\|coordinator --cwd .` |
| Create or call a bot | `bots init reviewer --mode ro --spawn false` | `bots run reviewer --cwd .` |
| Configure launch | `bots config <bot> --json` / `--role <team/role>` | `bots config --edit` |
| Skills and tools | `bots skills ls --json` / `bots tools ls --all --json` | `bots skills read <name>` / `bots tools run <name> --input <json>` |
| Tasks and handlers | `bots task handlers --json` / `bots task show --task-id <id> --json` | `bots task create --title "..." --handler <name> [--workspace <dir>] [--cwd <dir>]` / `bots task handoff <handler> --task-id <id> --workspace <source> --cwd <target>` |
| Teams | `bots team resolve <team> --all --cwd . --json` | `bots team run <team> --cwd .` |
| Reply / route / close | `bots reply --help` | `bots reply --result "..."` / `bots send <target>` / `bots close <target> --tree` |
| Board and asks | `bots board status --json` | `bots board web` / `bots board tui` / `bots ask` / `bots inbox` |

`resolve` stays read-only. Runtime passthrough after `--` allows continuation and ordinary arguments while rejecting managed trust/permission/sandbox/tool/model/context/isolation flags, NUL bytes and `--ephemeral` conflicts; static `launch.args` stays strict.

## Teams and Async Handoff

[Choose the smallest team](skills/herdr-bots/references/choosing-a-team.md). Record `target`, `watcher` and `runId` from `--bg --async` launches. `--reply-to <target>` sets a report destination while keeping `owner`. Pure-delivery watchers use `--rm`. Use `--watch` to retain one for `hc read`. For `delivery=blocked`, resolve the prompt within `--blocked-timeout`. After acceptance use `bots close <target...> [--tree]`. See [teams and delivery](skills/herdr-bots/references/teams.md).

## More Docs

- [Install and setup](skills/herdr-bots/references/install-and-setup.md): workspace, `config.local.jsonc`, launches/fallback/trust and optional global command.
- [Authoring bots](skills/herdr-bots/references/authoring-bots.md): manifests, `taskHandler`, templates, context/skill filters, skills/tools.
- [Choosing a team](skills/herdr-bots/references/choosing-a-team.md) · [Teams and async handoff](skills/herdr-bots/references/teams.md)
- [Board and tasks](skills/herdr-bots/references/board.md): Task Feed/Timeline, workspace pages, files and quick launch, lightweight TUI, artifact sandbox and security.
- [Adapt a coding CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md): module contract, permissions, trust and verification.
- [Skill overview](skills/herdr-bots/SKILL.md) · [Glossary](GLOSSARY.md) · [ADRs](docs/adr/) · [`bots --skill` manual and paradigm](docs/PARADIGM.md)

## Development

Use `npm ci`; gates are `npm run typecheck`, `npm run build`, `npm test` and `npm run check:bundle`. Reuse a build with `npm run test:only`, optionally adding `-- test/tasks.test.ts`. Tests use the root devDependency `@earendil-works/pi-ai` faux provider/model (`test/support/pi-faux-*`) for deterministic offline acceptance while the Skill package stays dependency-free. Root `bin.bots`/`scripts.bots` point to the packaged `skills/herdr-bots/scripts/bots.mjs`; follow [AGENTS.md](AGENTS.md) to sync artifacts before committing. Benchmarks live under [`.benchmark/`](.benchmark/README.md). MIT License.