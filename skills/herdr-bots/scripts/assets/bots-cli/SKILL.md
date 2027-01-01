---
name: bots-cli
description: Use bots to inspect or launch bots and teams, discover bots skills and bots tools, run managed commands (bots exec), coordinate ordinary delegations (bots reply / bots send / bots close) and maintain workspace memory.
---

# Use bots in this session

Run `bots --skill` for current session guidance, `bots --skill --all` for the full manual or `bots <command> --help` for flags. Outside sessions both manual commands show the full guide. `bots resolve implementer --json` previews `sessionProfile` and the planned `sessionRulesPath` without writes. Live policy governs access. `bots run` puts `runtime/bin-core/` (only `bots`) first on `PATH` for ordinary sessions, uses `runtime/bin-alt/<hash>/` across checkouts and selects the caller's workspace through `HERDR_BOTS_HOME`, even in another repository or worktree. Preview with `bots resolve implementer` and start with `bots run implementer` (defaults to the caller directory; pass `--cwd <dir>` to override). Substitute `coordinator` or any other bot reference as needed. Pass one-off native CLI arguments (such as `-- --continue`) after `--`.

Inspect `bots config`, `bots config <bot> --json` or `bots config --role <team/role>` for the effective launch. Use `bots config --edit` only in an interactive terminal. On bot and team previews and runs, `--launch <name>` selects a complete `launches.<name>` ahead of role, bot and default bindings. Choose either `--launch` or `--cli`. Apply `--fallback [index]`, `--provider`, `--model` and `--thinking` as needed. Keep environment values and credentials out of arguments.

## Use skills and tools

- Context subjects (`repo`, `bot`, `team`, `role`) share the four-piece layout `AGENTS.md`, `AGENTS.local.md`, `skills/` and `tools/` (Bot accepts legacy `memory.local.md`; repo local rules follow shared rules; `cwd` keeps only native rules and `.agents/skills/`, never `cwd/tools`). Prompts inject as `session → bot → repo → team → role`, shared before local. Skills resolve by name as `cwd < repo < bot < team < role` (built-in `bots-cli` stays first); Tools resolve as `repo < bot < team < role`.
- `bots skills ls [--json]` lists the Skills visible to this session; `bots skills read <name> [subpath]` reads `SKILL.md` or a relative file inside it. Outside a session, pass `--bot <ref>` or `--team <team> --role <role>` with `--cwd`, `--home` or `-g`; omitted `--cwd` uses the caller directory.
- `bots tools ls [--json]` lists Tools executable in the effective mode. `--all` also shows `ro`-blocked and filtered entries with reasons. `bots tools show <name> [--json]` prints the full JSON Schema and example; `bots tools run <name> (--input <json|-> | --arg key=value ...) [--json]` validates input and runs the tool. Role-private `roles/<role>/tools/` and legacy `roles.<role>.tools` paths are discovered automatically; team loads only selected entries. Within one layer `*.local.*` overrides shared names and same-nature duplicates fail. Final `ro` gating hides and rejects every `rw` tool.
- Launched sessions receive a short `<available_tools>` index (name, mode, one-line description) when tools are available. Inspect with `bots tools show <name>` before calling `bots tools run <name>`. Skill and tool resolution matches `bots resolve`; `bots --skill --all` covers authoring, precedence and context fields.

## Run managed commands

- `bots exec [--name <name>] [--cwd <dir>] [--scope <scope>] [--hint-interval <sec>] [--wait] [--timeout <sec>] [--home <dir>|-g] [--json] -- <cmd...>` runs a slow build, test, server or other command in the background by default without a shell. Per-job logs and atomic metadata (including `hintIntervalSec` default `300`, `lastHintAt`, `hintCount`, `hintUpdatedAt`) live under `<home>/.herdr-bots/runtime/jobs/` (`0700`/`0600`).
- With `hc`, the job is a `kind=job` child terminal labeled `job=<jobId>`, plus `owner`, `scope` and `run` when available; it auto-removes on exit (`--rm`), leaving no `finished` terminal. On exit a live local owner receives one `[JOB] id=<jobId> name=<name> exit=<code|signal> log=<logPath>` line and the result is saved.
- While a job runs, a wrapper timer sends a single idle-owner `[JOB_HINT]` line every `hintIntervalSec` seconds (`0` disables): `[JOB_HINT] id=<jobId> name=<name> elapsed=<dur> silent=<dur> interval=<sec>s log=<logPath> | adjust: bots exec hint <jobId> --interval <sec|0> | log: bots exec log <jobId> --tail 30 | stop: bots exec stop <jobId>`. Successful sends bump `lastHintAt`/`hintCount`; busy or offline owners never block the child or stack retries; exit clears the timer.
- `--wait` blocks, relays the exit code and a log summary (timeout exits `124`); the job keeps running on timeout. `bots exec ls [--all] [--json]` lists live and recent jobs with liveness checks; `bots exec log <job-id> [--tail <n>]` reads output; `bots exec stop <job-id>` gracefully terminates only a job owned by the caller's live local terminal and keeps its log. `bots exec hint <job-id> --interval <sec> [--json]` atomically updates `hintIntervalSec` (`0` disables) and `hintUpdatedAt` for a running job from the same local owner terminal, reusing stop's ownership checks and printing the updated record with `--json`. All subcommands accept `--json` and workspace flags. While a job runs it belongs to the parent's active waiting set.

## Delegate within your authority

- **Assignment bots** — Setup also offers `--with-coordinator` (coordinate one assignment, rw `spawn="self"`), `--with-implementer` (scoped work, rw `spawn=false`), `--with-inspector` (independent review, ro `spawn=false`). `bot.jsonc` spawn is false/true/self/global/allowlist; local config `bots.<ref>.spawn` extends or overrides with workspace maps.
- **In a team**, check `bots team show "$BOTS_CURRENT_TEAM"`, `BOTS_CURRENT_ROLE` and `BOTS_TEAM_SPAWN`. Read contracts in `BOTS_TEAM_DIR`. Use `bots resolve --role <role>` / `bots run --role <role>` for allowed role children and `bots team run <team>` only for `team:<name>` entries; child teams get fresh run IDs and `BOTS_TEAM_CHAIN` cycle checks. Direct `bots run <bot>` escapes are rejected. See **First assignment** in `references/choosing-a-team.md` via `bots --skill --all`.
- **Outside a team**, check spawn permission (enforced from live bot policy plus `BOTS_CURRENT_SPAWN`; `ro` cannot spawn `rw`). Preview `bots resolve <bot>` or `bots resolve <peer>:<bot>`, then use `bots run`. For a team, inspect `bots team resolve <team> --all --json` and preview the leader separately. Cwds inside `.herdr-bots/{bots,bots.local,teams,teams.local,runtime}` are rejected.
- On preview and launch, match `--cwd`, `--scope`, `--bg --async --json` and `--task` or `--brief`. Verify `home`, `cwd`, `mode`, launch settings, `cliCommand.trust` and `watcher.owner`. Record `scope`, `owner`, `target`, `watcher` and the actual team `runId`. For `delivery=blocked`, let the operator handle the original prompt. The watcher resumes on idle within `--blocked-timeout` (default 300 seconds).
- Keep one direct owner and send corrections to the active assignee. Verify the output before accepting it. Pure-delivery watchers auto-remove (`--rm`); use `--watch` only for a new file addressed to you when the assignee cannot reply, which keeps the watcher for `hc read`. Use `--reply-to <target>` with `--bg` to set a pipeline/fan-out aggregation target without changing `owner`.
- Follow the reporting instructions in your session rules. For ordinary delegations, report with `bots reply --result <text>` / `--blocked <text>` (or `--stdin`, `--file`, `--to`, `--scope`, `--json`). It resolves `--to` > `labels.reply_to` > `labels.owner`, rejects self/remote/finished targets, wraps the scoped envelope and updates `bots.inbox_seq`/`bots.progress_seq`/`bots.state` on confirmation. Use `bots send <target> [message] [--handoff]` for same-run pipeline/mesh targets or parent rework; ambiguous targets list candidates and out-of-boundary targets are rejected. After acceptance, `bots close <target...> [--tree]` closes owned local terminals bottom-up with ancestor/active-descendant guards and per-item results.

For `bots reply` and `bots send`, save the `id` on `queued` and let delivery continue while the recipient works or edits a draft. For `unknown`, confirm non-delivery before retrying. A delayed confirmation covers only the input pending at submission.

## Choose where to write

| Durable information | Check the destination | Write |
| --- | --- | --- |
| Target repository, including its worktrees | `bots repo path --repo .` | `bots repo write --repo .` |
| One bot on this machine | `bots memory path <bot>` | `bots memory write <bot>` |
| Shared bot instructions | `bots doc read <bot>` | `bots doc write <bot>` |

Writes replace content by default. Read first and use `--append` for additions. Exclude credentials, personal data and scratch notes. Shared `bots init` and `bots doc write` require a cwd inside the owning repository. For the personal workspace this means inside `~/.herdr-bots/`.

## Outside a launched session

Use `node .agents/skills/herdr-bots/scripts/bots.mjs` for `bots` in a project shell. Before setup, get explicit consent separately for paired project scripts, global installation and workspace initialization. Use `bots setup --home . --with-implementer` for an approved workspace, then `bots doctor --home .` and `bots resolve implementer --home . --json` after reviewing local extensions. Windows agents use the code-page-independent `bots.cmd` and `herdr-bots-launcher.ps1`. Choose `--home` or `-g/--global` to override the inherited workspace.

Skip global installation by default. If requested, inspect `npm prefix -g` for conflicting launchers and package directories first. Back up conflicts and avoid `--force`. Use `npm install -g --install-links ./.agents/skills/herdr-bots` or `npm uninstall -g herdr-bots`. See the setup guide in `bots --skill --all`.
