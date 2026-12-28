<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

[简体中文](README.md) · **English**

[Quick Start](#quick-start) · [How it works](#how-it-works) · [Command Cheat Sheet](#command-cheat-sheet) · [Teams and Handoff](#teams-and-async-handoff) · [More Docs](#more-docs)

</div>

---

Store an agent's instructions, skills, tool permissions and collaboration rules as portable **Bots** and **Teams**, then launch them in any project. `herdr-bots` is a zero-project-install, zero-global-state local Harness: Pi is a first-class CLI, alongside AGY, Codex and custom adapters.

## Quick Start

Requires Node.js 22.19+, [herdr-core](https://github.com/herdrdev/herdr-core) (`hc`) and an authenticated coding CLI (Pi uses its configured default model). Copy the complete Skill directory to `.agents/skills/herdr-bots/`; there is no project install, project bin or `npx` download. From the project root run:

```bash
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-console --with-coordinator
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve console --home . --cwd . --json
node .agents/skills/herdr-bots/scripts/bots.mjs run console --home . --cwd .
```

`setup` writes only inside `.herdr-bots/`, preserves existing bots, settings and host files, and refreshes offline schemas and `runtime/types/tool.d.ts`. `doctor` should exit 0; the preview shows intended `home`, `cwd`, `launch`, `mode` and `cliCommand.trust`. Launched agents inherit `bots` on `PATH` via the runtime shim; in a project shell substitute `node .agents/skills/herdr-bots/scripts/bots.mjs` for `bots`. In this development checkout run `npm run build`, then `node skills/herdr-bots/scripts/bots.mjs`.

## How it works

- **Bot = standalone Harness:** each bot owns `AGENTS.md`, `skills/`, `bot.jsonc` and permission boundaries and runs independently. Teams own workflow, contracts and acceptance checks.
- **Single `launch` and project trust:** top-level `launches.<name>` holds a complete launch configuration; `defaults.launch`, `bots[ref].launch` and `roles[team/role].launch` accept inline settings or a name, selected as `--launch <name>` → role → bot → default. `--launch` is exclusive with `--cli` and combines with `--fallback`/`--provider`/`--model`/`--thinking`. `trustedRoots` and `trust` grant per-launch trust with native flags for Pi, AGY and Codex without touching global CLI state; tool permissions stay separate.
- **Context subjects and write boundaries:** four context subjects (`repo`/`bot`/`team`/`role`) share a four-piece layout (`AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/`; Bot keeps legacy `memory.local.md`). Prompts inject as `session → bot → repo → team → role`, shared before local; target `cwd` is the highest source but keeps only native rules and `.agents/skills/`, never scanning `cwd/tools`. Single-bot `run`/`resolve`, non-session `skills`/`tools` and team calls default to the caller directory, overridden by explicit `--cwd <dir>` (including a bot directory), with the same rule for `-g` personal workspaces and cross-repo `<peer>:<bot>`. AGY reads `AGENTS.md` files natively and the bundle supplies the rest. Controlled `.herdr-bots/` writes require a cwd in the owning workspace; `bots memory` writes only `*.local.*`; cross-repo sessions stay in the caller's `runtime/sessions/`.
- **Skills and tools capability layer:** `bots skills ls/read` and `bots tools ls/show/run` resolve the same set as `bots resolve`. Skills deduplicate by name as `cwd < repo < bot < team < role` (`bots-cli` stays separate) with role-private `roles/<role>/skills/` auto-discovered; tools stack as `repo < bot < team < role`, auto-discovering `roles/<role>/tools/` plus legacy `roles.<role>.tools` paths, team-only selected entries, same-layer `*.local.*` overrides, same-layer same-nature duplicates reported as errors, and final `ro` hiding and rejecting `rw` tools. Launches inject a compact `<available_tools>` index; full schemas stay on demand via `bots tools show`; offline types at `runtime/types/tool.d.ts`.
- **Managed commands:** `bots exec [--wait] -- <cmd...>` runs slow builds, tests and servers in the background by default with logs and atomic metadata under `runtime/jobs/` (`0700`/`0600`); with `hc` it is a `kind=job` child auto-removed with `--rm` that sends one `[JOB]` line to a live local owner on exit. `--wait` relays exit code and log summary; `bots exec ls`/`log`/`stop` list, read or ownership-check and gracefully stop jobs.
- **Single-instance board and anti-stall:** `bots board` serves the local Web UI and ask board, auto-enabled by top-level runs and shut down after leases drain. Anti-stall recovers from live `hc` snapshots, open asks and `bots.inbox_seq`/`progress_seq`/`nudged_seq`/`stalled_seq`/`state`/`run_stalled_sig` labels: an idle dynamic leaf with an empty waiting set (no live child agent, own `kind=job`, own open ask, `reply_to` pipeline) first gets `[HARNESS_NUDGE]`, then its owner gets `[STALLED]`, an early exit sends immediate `[CRASHED]`, and a fully idle run notifies once with `[RUN_STALLED]`; `--no-board` disables only centralized monitoring. `bots ask` creates forms with direct links (`--file` previews 2 MiB text/code and 32 MiB images), `bots inbox` is the lightweight terminal inbox (`bots inbox ls/show/reply` for scripts), and `bots artifact` hosts artifacts behind sandboxed routes. The Web UI `文件` view lazily browses/previews with SSE lease-bound refresh (batches/overflow/degraded states), `ETag`/304 caching with restored expansions, memory preview hot reload, a virtualized keyboard tree and context menus, and one preview modal shared by target bars and directory/root entries that opens an interactive terminal drawer without leaving the view.
- **Collaboration primitives:** `bots reply` wraps scoped `[RESULT]`/`[BLOCKED]` reports and validates `reply_to`/`owner` live targets; `bots send` routes pipeline/mesh messages and `[HANDOFF]` by address, role, scope or name inside your collaboration boundary; `bots close` cleans owned terminals bottom-up behind safety guards. Sequence and state labels use `bots.inbox_seq`/`bots.progress_seq`/`bots.state`; `--reply-to <target>` with `--bg` names an aggregation node, and pure-delivery watchers remove themselves (`--rm`).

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
| Long-running conversation | `bots resolve console --cwd . --json` | `bots run console --cwd .` |
| One project | `bots resolve coordinator --cwd . --json` | `bots run coordinator --cwd .` |
| Create or call a bot | `bots init reviewer --mode ro --spawn forbidden` | `bots run reviewer --cwd .` |
| Configure launch | `bots config <bot> --json` / `bots config --role <team/role>` | `bots config --edit` |
| Skills and tools | `bots skills ls --json` / `bots tools ls --all --json` | `bots skills read <name>` / `bots tools run <name> --input <json>` |
| Memory | `bots repo path --repo .` / `bots memory path <bot>` | `bots repo write` / `bots memory write` |
| Teams | `bots team resolve <team> --all --cwd . --json` | `bots team run <team> --cwd .` |
| Async handoff | `bots resolve <bot> --cwd . --scope s1 --task "..." --bg --async --json` | `bots run <bot> ... --bg --async` |
| Reply / route / close | `bots reply --help` / `bots send --help` / `bots close --help` | `bots reply --result "..."` / `bots send <target>` / `bots close <target> --tree` |
| Board and asks | `bots board status --json` | `bots ask ...` / `bots inbox` / `bots board --bg` |
| Artifacts | `bots artifact ls --json` | `bots artifact add <path-or-url>` |
| Managed commands | `bots exec ls --json` / `bots exec log <job-id> --tail 20` | `bots exec [--wait] -- <cmd...>` / `bots exec stop <job-id>` |
| Native passthrough | `bots resolve console --cwd . -- --continue` | `bots run console --cwd . -- --continue` |

`resolve` stays strictly read-only. Runtime passthrough after `--` allows session continuation and ordinary arguments while rejecting managed trust, permission, sandbox, tool, model, context and session-isolation flags, NUL bytes and `--ephemeral` with continuation; static `launch.args` stays strict.

## Teams and Async Handoff

[Choose the smallest team](skills/herdr-bots/references/choosing-a-team.md): keep one writer for small work and add a read-only role for an independent result or open question. Team manifests declare `leader`, `roles`, `spawn`, `skills` and `tools`; permissions can only narrow. `--all` validates every role and `--role <role>` inspects one.

Previews and launches with `--bg --async --task/--brief` return `target`, `watcher` and the actual `runId`; `--reply-to <target>` with `--bg` names a pipeline/fan-out aggregation node while keeping `owner` unchanged. Pure-delivery watchers (no `--watch`) start with `--rm` and disappear; failure `[DISPATCH]` notices include a single-line `reason=` and point to the original target, while explicit `--watch` keeps the watcher for `hc read`. On notification inspect target and receipt by ID; for `delivery=blocked` the operator resolves the prompt in the original terminal and the watcher sends after idle within `--blocked-timeout`. Children report with `bots reply`, route or request rework with `bots send` inside the same run, and owners close their owned terminals with `bots close <target...> [--tree]`. See [teams and delivery](skills/herdr-bots/references/teams.md).

## More Docs

- [Install and setup](skills/herdr-bots/references/install-and-setup.md): workspace, `config.local.jsonc`, launches/fallback/trust and optional global command.
- [Authoring bots](skills/herdr-bots/references/authoring-bots.md): manifests, context/skill filters, skills/tools, peers and memory.
- [Choosing a team](skills/herdr-bots/references/choosing-a-team.md) · [Teams and async handoff](skills/herdr-bots/references/teams.md)
- [Kanban and ask board](skills/herdr-bots/references/board.md): Web UI, lightweight terminal TUI, interactive terminals/transcripts, artifact sandbox and security.
- [Adapt a coding CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md): module contract, permissions, trust and verification.
- [Skill overview](skills/herdr-bots/SKILL.md) · [`bots --skill` manual and paradigm](docs/PARADIGM.md)

## Development

Use `npm ci`, then `npm run typecheck`, `npm run build`, `npm test` and `npm run check:bundle`. Tests use the root devDependency `@earendil-works/pi-ai` faux provider/model (`test/support/pi-faux-*`) for deterministic, offline, zero-token isolated system acceptance while the Skill package stays dependency-free. Root `bin.bots`/`scripts.bots` point to the packaged `skills/herdr-bots/scripts/bots.mjs`; follow [AGENTS.md](AGENTS.md) to sync generated artifacts before committing. Benchmarks live under [`.benchmark/`](.benchmark/README.md). MIT License.
