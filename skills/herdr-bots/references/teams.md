# Configure a team and verify delivery

A bot works independently; a team binds bots to roles and owns collaboration rules, contracts and checks. See [Choosing a team](choosing-a-team.md). Inside a run use `bots resolve --role <role>` and `bots run --role <role>` only for allowed children.

## Create and inspect

Use `bots` for the [packaged Node entry](install-and-setup.md). Run `bots setup --with-coordinator`, `bots init reviewer --mode ro --spawn forbidden`, then `bots team init delivery`; `--bot <bot-ref>` selects another leader. Shared teams need a cwd inside the workspace; `--local` creates a `teams.local/` override replacing the shared definition. Example `team.jsonc`:

```jsonc
{
  "$schema": "../../runtime/schemas/team.schema.json",
  "leader": "leader",
  "roles": {
    "leader": { "bot": "coordinator", "spawn": ["auditor"], "tools": ["handoff_tool"] },
    "auditor": { "bot": "reviewer", "mode": "ro", "spawn": [], "tools": [] }
  }
}
```

Put review criteria in `roles/auditor/AGENTS.md`. Inspect with `bots team ls`, `bots team show delivery --json`, `bots doctor` and `bots team resolve delivery --all --cwd . --json`. Start with `bots team run delivery --cwd .`; previews use provisional run IDs without writes, while runs enforce child lists/run ID and reject nested teams.

Top-level `bots team run` auto-enables the board when `hc` exists and exposes `BOTS_BOARD_URL` (`--no-board`/`board: false` disables). Leaders use `bots ask` directly; delegated children escalate to `labels.owner` with `[BLOCKED]`. See [board](board.md).

## Asynchronous handoff

Use a parent hc terminal with notifications; confirm authority, target, write limits, scope, check and stop condition. Keep sensitive material in a protected brief; arguments are visible. Run from the authorized leader's shell:

```bash
args=(--role auditor --cwd "$TARGET" --scope review-v1 --brief "$BRIEF" --bg --async --json)
bots resolve "${args[@]}"
bots run "${args[@]}"
```

The same flags work with standalone `bots` and `bots team` commands. Plain `--bg` waits for initial delivery; `--async` returns `target` and `watcher`. Verify `home`, `cwd`, `mode`, `launch`, trust, `watcher.owner` and team `runId`.

Generated names use `<bot>-<scope>`/`bot-<bot>` or `<role>-<first 8 runId chars>`; overlong names keep 23 sanitized chars plus `-` and 8 SHA-256 hex digits. `--name` accepts 1–32 chars `[a-z0-9._-]` starting alphanumeric and rejects hc IDs like `t7`.

For slow checks, run `bots exec -- <cmd>` inside the assignee: the `kind=job` child joins its waiting set and reports one `[JOB]` line on exit (`ls`/`log`/`stop`). While working or waiting on children, jobs or answers the board does not nudge it; an unresolved idle dynamic leaf gets one `[HARNESS_NUDGE]`, then its owner gets `[STALLED]` (or `[CRASHED]` immediately on exit).

**Tasks and workers:** an Owner binds Workers with `bots run <bot> --task-id <id>` or `bots team run <team> --task-id <id>` (`--task` still applies; a team binds only its top-level leader). Dispatch records `ownerEpoch`; bound Workers report `[RESULT]`/`[BLOCKED]` only to their starter and cannot hand off, close or reply for the Owner. Only the current Owner (`HC_TERMINAL_ID`), Board UI or human CLI may run `bots task handoff <handler> --task-id <id>` / `bots task reply|done --task-id <id>`; a running Worker blocks handoff unless `--force`/UI confirms, incrementing `ownerEpoch`, pruning stale bindings and keeping the old Worker's original report path. `bots ask --task-id <id>` shares one inline Ask between the task Timeline and inbox; unbound asks, launches and reports stay compatible. Task launches carry `BOTS_TASK_ID`/`BOTS_TASK_DIR`.

Save the launch receipt separately and yield when only waiting remains. Receipt fields: `target`, `watcher`, `delivery` (`pending`/`sent`), `files`, `scope`, `owner`, `replyTo`, `team`, `runId`, `role`, `bot`, `cwd`, `mode`, `trust`, `launch`, `queuedAt`. Add `--reply-to <target>` with `--bg` for a pipeline or fan-out aggregation target: the target terminal carries `reply_to=<target>` and keeps the creator as `owner`.

### Check delivery

Inspect `hc get <target>` (and `hc read <watcher>` when launched with `--watch`) by original IDs. The watcher waits up to 60 s and sends once: `pending` registered; `delivery=blocked` needs operator resolution within `--blocked-timeout` (default 300 s); `sent` delivered. Pure-delivery watchers (no `--watch`) start with `--rm` and disappear after their exit notice or failure report; explicit `--watch <new-file>` keeps the `watch-*` terminal so `hc read <watcher>` still shows the handoff log. On failure the `[DISPATCH]` notice includes `reason=<single-line sanitized error>` and points back to `hc get/read <target>`; `failed`/`unknown` need inspection before resending, and watchers never answer prompts or retry uncertain sends. Successful `[TASK]` delivery initializes or increments the target `bots.inbox_seq` label.

The assignee freezes files and reports with `bots reply --result "<summary>"` / `--blocked "<decision/failure>"` (`--file`, `--stdin`, `--json`). It resolves `--to` > `labels.reply_to` > `labels.owner`, defaults scope from `labels.scope`, rejects self/remote/board/non-live targets, wraps `[RESULT]`/`[BLOCKED]` with `scope` and `ref=<absolute path>`, and advances `bots.progress_seq`/`bots.state`/`bots.inbox_seq`. Use `bots send <target> [message] [--handoff]` for pipeline/Mesh peers or parent rework (exact address, then role, then scope/name within the boundary; ambiguity lists candidates, out-of-boundary fails). The owner checks outputs against the requested version, returns corrections to the same assignee/scope, and after acceptance closes owned targets with `bots close <target...> [--tree]` (children first; protects board/board-link, remote, self, ancestors, unrelated terminals and unselected live descendants).

## Context, permissions and role bindings

Names use lowercase letters, digits, underscores and hyphens. Roles can bind local bots, peer aliases or workspace-relative paths and must all be reachable from the leader; `spawn` defaults to `[]` and a forbidden-spawn bot must be a leaf. Roles can narrow `rw` to `ro`; tool restrictions depend on the adapter. Use OS isolation for enforced shell limits.

Context subjects (`repo`, `bot`, `team`, `role`) share `AGENTS.md`, `AGENTS.local.md`, `skills/` and `tools/` (Bot accepts legacy `memory.local.md`; `cwd` keeps native rules and `.agents/skills/`, never `cwd/tools`). Prompts inject `session → bot → repo → team → role`, shared before local. Role-private skills in `roles/<role>/skills/<skill>/SKILL.md` auto-discover; role `skills` selects shared team skills; `roles/<role>/tools/` and legacy `roles.<role>.tools` paths auto-discover; omitted lists load none and team loads only selected entries. Skills resolve as `cwd < repo < bot < team < role` (`bots-cli` first); tools stack as `repo < bot < team < role`, same-layer `*.local.*` overrides, duplicates fail, and final `ro` hides/rejects `rw`. Inspect `bots skills ls --team <team> --role <role> --json`, `bots tools ls --team <team> --role <role> --all --json` and `bots resolve --role auditor --json`. Sessions inherit `BOTS_CURRENT_TEAM`, `BOTS_CURRENT_ROLE`, `BOTS_CURRENT_MODE`, `BOTS_TEAM_RUN_ID`, `BOTS_TEAM_DIR`, `BOTS_TEAM_SPAWN`; role sessions live under `runtime/sessions/teams/<team>/<run-id>/<role>/`.

Merge local overrides into `.herdr-bots/config.local.jsonc`; role `bot`, `launch`, trust, context, `skills`, `tools.bot`/`tools.repo` apply to `roles["team/role"]`; a role without launch inherits the bot/default launch, and a launch replaces it whole.

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "roles": {
    "delivery/auditor": {
      "bot": "reviewer",
      "launch": { "cli": "codex" },
      "context": { "repo": false },
      "skills": { "cwd": false, "repo": false },
      "tools": { "repo": false }
    }
  }
}
```

Inspect with `bots config --role delivery/auditor` and `bots team resolve delivery --role auditor --json`.
