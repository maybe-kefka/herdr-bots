# Configure a team and verify delivery

A bot works independently; a team binds bots to roles and owns collaboration rules, contracts and checks. See [Choosing a team](choosing-a-team.md). Inside a run use `bots resolve --role <role>` and `bots run --role <role>` only for allowed children.

## Create and inspect

Use `bots` for the [packaged Node entry](install-and-setup.md). Run `bots setup --with-coordinator`, `bots init reviewer --mode ro --spawn false`, then `bots team init delivery`; `--bot <bot-ref>` selects another leader. Shared teams need a cwd inside the workspace; `--local` creates a `teams.local/` override replacing the shared definition. Example `team.jsonc`:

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

Put review criteria in `roles/auditor/AGENTS.md`. Inspect with `bots team ls`, `bots team show delivery --json`, `bots doctor` and `bots team resolve delivery --all --cwd . --json`. Previews use provisional run IDs without writes. `bots team run delivery --cwd .` enforces child lists, run ID and same-workspace delegation.

`roles.<role>.spawn` accepts sibling roles and `team:<name>`. Child teams get a fresh `runId`, `BOTS_PARENT_TEAM_RUN_ID` and `parent_run=<id>`. Their leaders return one `[RESULT]`/`[BLOCKED]`. `BOTS_TEAM_CHAIN` uses a JSON array of `workspace::team` strings to preserve commas. Legacy lists work for comma-free paths. Static and runtime checks reject cycles (`A → A`, `A → B → A`, `A → B → C → A`) at any depth. `ro` roles cannot spawn `rw` teams.

Top-level `bots team run` auto-enables the board when `hc` exists and exposes `BOTS_BOARD_URL` (`--no-board`/`board: false` disables). Direct sessions use `bots ask`. Unbound delegates escalate decisions to `labels.owner` with `[BLOCKED]`. See [Board](board.md).

## Asynchronous handoff

Use a parent hc terminal with notifications; confirm authority, target, write limits, scope, check and stop condition. Keep sensitive material in a protected brief; arguments are visible. Run from the authorized leader's shell:

```bash
args=(--role auditor --cwd "$TARGET" --scope review-v1 --brief "$BRIEF" --bg --async --json)
bots resolve "${args[@]}"
bots run "${args[@]}"
```

The same flags work with standalone `bots` and `bots team` commands. Plain `--bg` waits for initial delivery; `--async` returns `target` and `watcher`. Verify `home`, `cwd`, `mode`, `launch`, trust, `watcher.owner` and team `runId`.

Generated names use `<bot>-<scope>`/`bot-<bot>` or `<role>-<first 8 runId chars>`; overlong names keep 23 sanitized chars plus `-` and 8 SHA-256 hex digits. `--name` accepts 1–32 chars `[a-z0-9._-]` starting alphanumeric and rejects hc IDs like `t7`.

Use `bots exec -- <cmd>` for slow checks. Its job sends one `[JOB]`. Jobs, children and open Asks defer dynamic leaf reminders. An unresolved idle leaf gets `[HARNESS_NUDGE]`, then its owner gets `[STALLED]` or `[CRASHED]` on exit.

The current Owner binds Workers with `bots run <bot> --task-id <id>` or `bots team run <team> --task-id <id>` (leader only). Dispatch records `ownerEpoch` and passes `BOTS_TASK_ID`/`BOTS_TASK_DIR`. Workers report `[RESULT]`/`[BLOCKED]` via `bots reply` to their starter even after forced handoff. Dispatch leaves the assignment pending. In [Task updates](board.md#owner-updates), the Owner adds `--ack <eventId>` per addressed `event_id` from the assignment or Worker reports.

For user decisions send structured `bots ask`. For per-task Owners and running bound Workers in this epoch, it inherits `$BOTS_TASK_ID`. On `[TASK_DIGEST]`, resident Owners read events with `bots task use <id>`. `bots ask --task-id <id>` overrides the selection once. `[BOARD_REPLY]` defaults to the asker.

Save the launch receipt separately and yield when only waiting remains. Receipt fields: `target`, `watcher`, `delivery` (`pending`/`sent`), `files`, `scope`, `owner`, `replyTo`, `team`, `runId`, `role`, `bot`, `cwd`, `mode`, `trust`, `launch`, `queuedAt`. Add `--reply-to <target>` with `--bg` for a pipeline or fan-out aggregation target: the target terminal carries `reply_to=<target>` and keeps the creator as `owner`.

### Check delivery

Check `hc get <target>` by original ID. A watcher waits up to 60 s and sends once. `pending` means registered, `delivery=blocked` needs operator action within `--blocked-timeout` (300 s), `sent` confirms delivery. Pure-delivery watchers auto-remove (`--rm`). `--watch <new-file>` keeps the watcher for `hc read <watcher>`. On failure check `[DISPATCH]` for `reason=` and inspect the target before retrying. Watchers leave prompts and uncertain sends to the operator. Delivered `[TASK]` advances `bots.inbox_seq`.

After verification use `bots reply --result "<summary>"` or `--blocked "<reason>"` (`--file`, `--stdin`, `--json`). Target priority is `--to` > `labels.reply_to` > `labels.owner`. Bound Workers report to their original starter. `bots send <target> [message] [--handoff]` resolves permitted peers by address, role, then scope or name. Resolve ambiguity with an exact address.

For either command, `queued` returns an `id` while one sender waits through busy periods or drafts. Keep the ID and wait. Workspace receipts live in `.herdr-bots/runtime/deliveries/<id>/receipt.json` until expiry. `delivered` confirms success. For `retryable`, the message was never sent. For `fatal`, address the target or CLI error first. For `unknown`, confirm non-delivery before retrying. Confirmation updates `bots.inbox_seq`, `bots.progress_seq` and `bots.state` for the submitted input and epoch. Cross-Task reports can appear in the Timeline before delivery. Later input stays pending. After acceptance, `bots close <target...> [--tree]` closes owned terminals children first.

## Context, permissions and role bindings

Use lowercase letters, digits, underscores and hyphens. Bind local bots, peers or workspace-relative paths. All roles must be reachable from the leader. `spawn` defaults to `[]`. Roles with children need spawn enabled on the bot. `team.jsonc` controls targets. Roles can narrow `rw` to `ro`. Tool restrictions depend on the adapter. Use OS isolation for shell limits.

Context subjects share `AGENTS.md`, `AGENTS.local.md`, `skills/` and `tools/`. Prompts follow `session → bot → repo → team → role`, shared before local. Select team entries explicitly. Role-private `roles/<role>/skills/`, `roles/<role>/tools/` and legacy `roles.<role>.tools` paths auto-discover. Same-layer `*.local.*` overrides shared tools. Final `ro` blocks `rw`. See [precedence](authoring-bots.md#skills-and-tools). `cwd/tools` stays excluded. Inspect `bots skills ls --team <team> --role <role> --json`, `bots tools ls --team <team> --role <role> --all --json` or `bots resolve --role auditor --json`. Sessions inherit `BOTS_CURRENT_TEAM`, `BOTS_CURRENT_ROLE`, `BOTS_CURRENT_MODE`, `BOTS_TEAM_RUN_ID`, `BOTS_TEAM_DIR`, `BOTS_TEAM_SPAWN` and live under `runtime/sessions/teams/<team>/<run-id>/<role>/`.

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
