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

`bots resolve` previews `sessionProfile` and `sessionRulesPath` without writes. Pi, Codex and AGY load role, mode and spawn rules. `bots --skill` adapts to the session. Outside sessions or with `bots --skill --all` it shows the full manual. Live policy and Owner epoch govern access.

## How it works

- **Bot = standalone Harness:** each bot owns `AGENTS.md`, `skills/`, `bot.jsonc` and permission boundaries; teams own workflow, contracts and acceptance checks. Terminology lives in [GLOSSARY.md](GLOSSARY.md); ownership, timeline and handler decisions in [docs/adr/](docs/adr/).
- **Single `launch` and project trust:** `launches.<name>` holds a complete launch config; `defaults.launch`, `bots[ref].launch` and `roles[team/role].launch` select inline settings or a name (`--launch` → role → bot → default; exclusive with `--cli`; `--fallback`/`--provider`/`--model`/`--thinking`). `trustedRoots` and `trust` control per-launch native trust without touching global CLI state; tool permissions stay separate.
- **Context subjects** — `repo`/`bot`/`team`/`role` share `AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/` (Bot accepts `memory.local.md`). Prompts follow `session → bot → repo → team → role`, shared before local. Skills resolve `cwd < repo < bot < team < role` (`bots-cli` separate). Tools follow the same order excluding `cwd/tools`. Roles auto-discover tools. Teams select entries. Same-layer `*.local.*` overrides shared tools. Duplicates fail and `ro` blocks `rw`. Check `<available_tools>` against `bots resolve`. Bot and team runs default to the caller directory (`--cwd` overrides). Writes stay in the owning repository. `bots memory` accepts only `*.local.*`.
- **Managed commands:** `bots exec [--wait] -- <cmd...>` runs slow builds, tests and servers in the background with logs and atomic metadata under `runtime/jobs/`; with `hc` it is a `kind=job` child auto-removed with `--rm` that sends one `[JOB]` line to a live local owner on exit. `--wait` relays exit codes; `bots exec ls`/`log`/`stop` inspect or stop jobs.
- **Board** — Start with `bots board` or `bots board --bg`. At the repository root use `npm run board`, `npm run board -- --bg` or `npm run board -- status`. `bots run` and `bots team run` join a running Board or work silently offline. `--no-board` or `board: false` skips discovery and connection. Answer offline with `bots inbox` or `bots inbox ls/show/reply`.
- **Task page** — Open the Task Feed with `bots board web`, inbox with `bots board tui`. At `#task=<id>`, expand Markdown over three lines or jump to the latest Timeline entry above the floating composer. Paste, drop or select six files per post (5 MiB each, 8 MiB total). Follow-ups can contain files alone.
- **Handlers** — `bots task handlers --json` groups `taskHandler` declarations by workspace, `defaultWorkspace` first. Select a Handler explicitly, including `router`. Disambiguate with `--workspace`. Borrow a default Handler with `--cwd` for isolated execution. Follow-ups and retries retain it. Humans see all Tasks. Agents see their own unless using `bots task ls --all`.
- **Event Flow** shows [verified steps](skills/herdr-bots/references/adapters.md) for this Task. Click an avatar for a cross-Task summary. Workspace tabs offer `文件` previews with SSE and ETag caching, launch checks and Team runs.
- **Resident Owners** get current Task events directly. On an idle-time `[TASK_DIGEST]`, run `bots task use <id>` for each Task to select it and retrieve unread events. Inspect with `bots task use`. For a standalone Ask, first run `bots task use --clear` or keep the selection with `bots ask --no-task`. A digest or another Task's delivery makes the selection stale. Reselect or override once with `--task-id <id>` before writing.
- **Decisions** — Always use `bots ask` with `--field` or `--spec` for user choices, decisions, approvals and confirmations. Per-task Owners and running bound Workers in this epoch inherit `$BOTS_TASK_ID`. Timeline and inbox share one answer sent to the asker by default. Use `查看任务` in the inbox to open the linked Task.
- **Owner updates** — Upgrade older Boards before connecting. On assignment or `[TASK_FOLLOWUP]`, use `bots task reply --task-id <id> --message "<update>"` for progress needing no immediate reply (status unchanged), `--result` for milestone or final delivery. Workers report blockers to their starter. Owners escalate with `--blocked`. Only the current Owner among agents can hand off, advancing `ownerEpoch` (running Workers require `--force`).
- **Receipts** — Add `--ack <eventId>` per `event_id`. Defaults cover deliveries confirmed before this turn. Reading or dispatch leaves events pending. After selection each can prompt one reminder after 9 s idle. Check `ownerTasks` at `/api/liveness`.
- **Anti-stall** — While the Board is running, idle delegates with an empty waiting set receive `[HARNESS_NUDGE]`, then owners receive `[STALLED]`. Early exits trigger `[CRASHED]` and idle runs `[RUN_STALLED]`. The foreground Board restores labels on exit, SIGINT or SIGTERM.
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

- [Install and setup](skills/herdr-bots/references/install-and-setup.md)
- [Authoring bots](skills/herdr-bots/references/authoring-bots.md)
- [Choosing a team](skills/herdr-bots/references/choosing-a-team.md) · [Teams and async handoff](skills/herdr-bots/references/teams.md)
- [Board and tasks](skills/herdr-bots/references/board.md)
- [Adapt a coding CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md)
- [Skill overview](skills/herdr-bots/SKILL.md) · [Glossary](GLOSSARY.md) · [ADRs](docs/adr/) · [`bots --skill` manual and paradigm](docs/PARADIGM.md)

## Development

Use `npm ci`; gates are `npm run typecheck`, `npm run build`, `npm test` and `npm run check:bundle`. Reuse a build with `npm run test:only`, optionally adding `-- test/tasks.test.ts`. Tests use the root devDependency `@earendil-works/pi-ai` faux provider/model (`test/support/pi-faux-*`) for deterministic offline acceptance while the Skill package stays dependency-free. Root `bin.bots`/`scripts.bots` point to the packaged `skills/herdr-bots/scripts/bots.mjs`; follow [AGENTS.md](AGENTS.md) to sync artifacts before committing. Benchmarks live under [`.benchmark/`](.benchmark/README.md). MIT License.