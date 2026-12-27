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

Put review criteria in `roles/auditor/AGENTS.md`. Inspect with `bots team ls`, `bots team show delivery --json`, `bots doctor` and `bots team resolve delivery` (`--all`, `--role auditor` or leader only) `--cwd . --json`. Start with `bots team run delivery --cwd .` (only the leader starts); top-level previews use provisional run IDs without writes, while runs enforce child lists/run ID and reject nested teams.

Top-level `bots team run` auto-enables the board when `hc` exists and exposes `BOTS_BOARD_URL` (`--no-board`/`board: false` disables). Leaders use `bots ask` directly; delegated children escalate to `labels.owner` with `[BLOCKED]`. See [board](board.md).

## Asynchronous handoff

Use a parent hc terminal with notifications; confirm authority, target, write limits, scope, check and stop condition. Keep sensitive material in a protected brief; arguments are visible. Run from the authorized leader's shell:

```bash
args=(--role auditor --cwd "$TARGET" --scope review-v1 --brief "$BRIEF" --bg --async --json)
bots resolve "${args[@]}"
bots run "${args[@]}"
```

The same flags work with standalone `bots` and `bots team` commands. Plain `--bg` waits for initial delivery; `--async` returns `target` and `watcher`. Verify `home`, `cwd`, `mode`, `launch`, trust, `watcher.owner` and team `runId`.

Generated names use `<bot>-<scope>`/`bot-<bot>`, or `<role>-<first 8 runId chars>`; over 32 characters or unsupported characters keep 23 sanitized chars plus `-` and eight SHA-256 hex digits. `--name` accepts 1–32 chars `[a-z0-9._-]` starting alphanumeric and rejects hc IDs like `t7`.

Save the launch receipt separately and yield when only waiting remains. Receipt fields: `target`, `watcher`, `delivery` (`pending`/`sent`), `files`, `scope`, `owner`, `team`, `runId`, `role`, `bot`, `cwd`, `mode`, `trust`, `launch`, `queuedAt`.

### Check delivery

Inspect `hc get <target>`/`hc read <watcher>` by original IDs. The watcher waits up to 60 s and sends once: `pending` registered; `delivery=blocked` needs operator resolution within `--blocked-timeout` (default 300 s); `sent` delivered. `failed`/`unknown` need inspection before resending; watchers never answer prompts or retry uncertain sends.

The assignee freezes files, matches the reply address to `labels.owner` from `hc get "$HC_TERMINAL_ID"` and sends one scoped `[RESULT]` via `hc send "$OWNER" "$MESSAGE"` with version, evidence and limits, or `[BLOCKED]` with the decision/failure. The direct owner checks outputs and exit codes against the requested version, returns corrections to the same assignee/scope, and handles internal reviews/retries; after acceptance clean owned targets and watchers with `hc kill` and `hc rm`.

## Context, permissions and role bindings

Names use lowercase letters, digits, underscores and hyphens. Roles can bind local bots, peer aliases or workspace-relative paths and must all be reachable from the leader; `spawn` defaults to `[]` and a forbidden-spawn bot must be a leaf. Roles can narrow `rw` to `ro`; tool restrictions depend on the adapter. Use OS isolation for enforced shell limits.

After base context the runner adds team `AGENTS.md` then `roles/<role>/AGENTS.md`, each with adjacent `AGENTS.local.md`. Role `skills` loads team skills by directory; role `tools` assigns team tools by name or relative path from `<team>/tools/`; omitted lists load none. Priority across team/bot/repo tools is `role/team > bot > repo`, `*.local.*` overrides within a layer, and `ro` hides every `rw` tool. Inspect `bots skills ls --team <team> --role <role> --json`, `bots tools ls --team <team> --role <role> --all --json` and `bots resolve --role auditor --json`. Sessions inherit `BOTS_CURRENT_TEAM`, `BOTS_CURRENT_ROLE`, `BOTS_CURRENT_MODE`, `BOTS_TEAM_RUN_ID`, `BOTS_TEAM_DIR` and `BOTS_TEAM_SPAWN`; role sessions live under `runtime/sessions/teams/<team>/<run-id>/<role>/`.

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
