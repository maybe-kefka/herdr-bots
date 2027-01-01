# Configure a team and verify delivery

A bot works independently; a team binds bots to roles and owns collaboration rules, contracts and checks. See [Choosing a team](choosing-a-team.md). Inside a run, `bots resolve --role <role>` and `bots run --role <role>` are only for allowed children.

## Create and inspect

Use `bots` for the [packaged Node entry](install-and-setup.md). Run `bots setup --with-coordinator`, `bots init reviewer --mode ro --spawn false`, then `bots team init delivery`; `--bot <bot-ref>` selects another leader. Shared teams need a cwd inside the workspace; `--local` creates a replacing `teams.local/` override. Example `team.jsonc`:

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

Put review criteria in `roles/auditor/AGENTS.md`. Inspect with `bots team ls`, `bots team show delivery --json`, `bots doctor` and `bots team resolve delivery --all --cwd . --json`. Previews use provisional run IDs without writes; `bots team run delivery --cwd .` enforces child lists, run ID and same-workspace delegation.

`roles.<role>.spawn` accepts sibling roles and `team:<name>`. Child teams get a fresh `runId`, `BOTS_PARENT_TEAM_RUN_ID` and `parent_run=<id>`, and return one `[RESULT]`/`[BLOCKED]`. `BOTS_TEAM_CHAIN` is a JSON array of `workspace::team` strings preserving commas; legacy lists work for comma-free paths. Static and runtime checks reject cycles at any depth; `ro` roles cannot spawn `rw` teams.

`bots team run` starts an independent team. Unbound delegates escalate decisions to `labels.owner` with `[BLOCKED]`.

## Asynchronous handoff

Use a parent hc terminal with notifications; confirm authority, target, write limits, scope, check and stop condition. Keep sensitive material in a protected brief; arguments are visible. Run from the authorized leader's shell:

```bash
args=(--role auditor --cwd "$TARGET" --scope review-v1 --brief "$BRIEF" --bg --async --json)
bots resolve "${args[@]}"
bots run "${args[@]}"
```

The same flags work with standalone `bots` and `bots team`; plain `--bg` waits for initial delivery while `--async` returns `target` and `watcher`. Verify `home`, `cwd`, `mode`, `launch`, trust, `watcher.owner` and team `runId`.

Generated names use `<bot>-<scope>`/`bot-<bot>` or `<role>-<first 8 runId chars>`; overlong names keep 23 sanitized chars plus `-` and 8 SHA-256 hex digits. `--name` accepts 1–32 chars `[a-z0-9._-]` starting alphanumeric and rejects hc IDs like `t7`.

Use `bots exec -- <cmd>` for slow checks. Its job sends one `[JOB]`. Jobs, children and open Asks defer dynamic leaf reminders. An unresolved idle leaf gets `[HARNESS_NUDGE]`, then its owner gets `[STALLED]` or `[CRASHED]` on exit.

The current Owner binds Workers with `board task run <bot> --task-id <id>` or `board task team <team> --task-id <id>` (leader only). Dispatch records `ownerEpoch` and passes `BOTS_TASK_ID`/`BOTS_TASK_DIR`. Workers report `[RESULT]`/`[BLOCKED]` via `board reply` to their starter even after forced handoff; reclaim accepted terminals with `board close`. Dispatch leaves the assignment pending. In [Task updates](board.md#owner-updates), the Owner adds `--ack <eventId>` per addressed `event_id` from the assignment or Worker reports.

For user decisions send structured `board ask`. For per-task Owners and running bound Workers in this epoch, it inherits `$BOTS_TASK_ID`. On `[TASK_DIGEST]`, resident Owners read events with `board task use <id>`; `board ask --task-id <id>` overrides the selection once. `[BOARD_REPLY]` defaults to the asker.

Save the launch receipt and yield when only waiting remains. Receipt fields: `target`, `watcher`, `delivery` (`pending`/`sent`), `files`, `scope`, `owner`, `replyTo`, `team`, `runId`, `role`, `bot`, `cwd`, `mode`, `trust`, `launch`, `queuedAt`. Add `--reply-to <target>` with `--bg` for a pipeline or fan-out target: the terminal carries `reply_to=<target>` and keeps the creator as `owner`.

### Check delivery

Check `hc get <target>` by original ID. A watcher waits up to 60 s and sends once. `pending` means registered, `delivery=blocked` needs operator action within `--blocked-timeout` (300 s), and `sent` confirms delivery. Pure-delivery watchers auto-remove (`--rm`); `--watch <new-file>` keeps one for `hc read <watcher>`. On failure check `[DISPATCH]` for `reason=` and inspect the target before retrying; delivered `[TASK]` advances `bots.inbox_seq`.

For unbound work use `bots reply --result "<summary>"` or `--blocked "<reason>"` (`--file`, `--stdin`, `--json`). Target priority is `--to` > `labels.reply_to` > `labels.owner`. Bound Workers use `board reply` to reach their original starter. `bots send <target> [message] [--handoff]` resolves permitted peers by address, role, then scope or name; disambiguate with an exact address.

For either command, `queued` returns an `id` while one sender waits through busy periods or drafts; keep the ID and wait. Workspace receipts live in `.herdr-bots/runtime/deliveries/<id>/receipt.json` until expiry. `delivered` confirms success, `retryable` means the message was never sent, `fatal` needs the target or CLI error fixed first, and `unknown` requires confirming non-delivery before retrying. Confirmation updates `bots.inbox_seq`, `bots.progress_seq` and `bots.state` for the submitted input and epoch. Cross-Task reports can appear in the Timeline before delivery; later input stays pending. For unbound sessions, `bots close <target...> [--tree]` closes owned terminals children first.

## Context, permissions and role bindings

Use lowercase letters, digits, underscores and hyphens. Bind local bots, peers or workspace-relative paths. All roles must be reachable from the leader; `spawn` defaults to `[]`, and roles with children need spawn enabled on the bot. `team.jsonc` controls targets. Roles can narrow `rw` to `ro`; tool restrictions depend on the adapter and shell limits need OS isolation.

Context subjects share `AGENTS.md`, `AGENTS.local.md`, `skills/` and `tools/`. Prompts follow `session → bot → repo → team → role`, shared before local. Select team entries explicitly; role-private `roles/<role>/skills/`, `roles/<role>/tools/` and legacy `roles.<role>.tools` paths auto-discover. Same-layer `*.local.*` overrides shared tools and final `ro` blocks `rw`; see [precedence](authoring-bots.md#skills-and-tools). `cwd/tools` stays excluded. Inspect `bots skills ls --team <team> --role <role> --json`, `bots tools ls --team <team> --role <role> --all --json` or `bots resolve --role auditor --json`. Sessions inherit `BOTS_CURRENT_TEAM`, `BOTS_CURRENT_ROLE`, `BOTS_CURRENT_MODE`, `BOTS_TEAM_RUN_ID`, `BOTS_TEAM_DIR`, `BOTS_TEAM_SPAWN` and live under `runtime/sessions/teams/<team>/<run-id>/<role>/`.

Merge overrides into `roles["team/role"]` in `.herdr-bots/config.local.jsonc` (`bot`, `launch`, trust, context, `skills`, `tools.bot`/`tools.repo`); a role without launch inherits the bot/default launch, while a launch replaces it whole. Inspect with `bots config --role delivery/auditor` and `bots team resolve delivery --role auditor --json`.
