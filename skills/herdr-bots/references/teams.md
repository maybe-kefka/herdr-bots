# Configure a team and verify delivery

Use this page to bind roles, check permissions and recover a launch. For workflow selection or a ready-made team, see [Choosing a team](choosing-a-team.md). In a running team, [dispatch an allowed child](choosing-a-team.md#first-assignment) without starting another leader.

A bot supplies reusable skills and instructions. A team binds bots to roles and owns the collaboration rules, shared contracts and checks. When copying a team, supply its bots or [bind local alternatives](#local-role-bindings).

## Create and inspect

From the project root, use `bots` for the [packaged Node entry](install-and-setup.md). Add Coordinator, create a reviewer if needed, then scaffold a team named `delivery`.

```sh
bots setup --with-coordinator
bots init reviewer --mode ro --spawn forbidden
bots team init delivery
```

`team init` binds an existing `coordinator` as leader. Use `--bot <bot-ref>` for another leader. Creating a shared team requires a cwd inside its workspace. A private `--local` team in `teams.local/` replaces the entire shared definition of the same name.

In the new `.herdr-bots/teams/delivery/team.jsonc`, allow the leader to send work to one auditor.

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

Put the review criteria and reply format in `roles/auditor/AGENTS.md` under the team directory. Then check the declaration and effective settings.

```sh
bots team ls
bots team show delivery --json
bots doctor
bots team resolve delivery --all --cwd . --json
bots team resolve delivery --role auditor --cwd . --json
bots team resolve delivery --cwd . --json
```

| Preview | What to verify |
| --- | --- |
| `--all` | Check every role's bot, mode, spawn list, cwd, trust and launch settings at one directory. An invalid role fails the whole preview. |
| `--role auditor` | Check the full command, instructions and skills at the auditor's actual cwd. Expect `ro` and no child roles. |
| No role flag | Check the leader and its allowed children. Expect only `auditor` in `spawn`. |

When authorized, start the leader with `bots team run delivery --cwd .`. Only the leader starts. Top-level previews generate provisional run IDs and leave runtime state untouched. Inside the run, `bots resolve --role auditor` and `bots run --role auditor` inherit the run ID and enforce the child list. The team CLI prevents members from launching unrelated bots or nested teams.

Top-level `bots team run` auto-enables the single-instance board when `hc` is available and exposes `BOTS_BOARD_URL` (`--no-board` or config `board: false` disables it). A directly started leader can use `bots ask` for user decisions; delegated child roles keep their original parent and escalate decisions to `labels.owner` via `[BLOCKED]`. Preview mount and link metadata read-only with `bots team resolve`, and pass one-off native CLI arguments after `--`. See [Kanban and ask board](board.md).

## Asynchronous handoff

Use a parent hc terminal with notifications enabled. Confirm delegation authority, the target directory, write limits, scope, check and stop condition. Keep sensitive material in a protected brief. Task text and paths are visible in terminal arguments.

For example, in the authorized leader's Bash session, set `TARGET` and `BRIEF` to absolute paths. Choose a scope unique within the run.

```bash
args=(--role auditor --cwd "$TARGET" --scope review-v1 --brief "$BRIEF" --bg --async --json)
bots resolve "${args[@]}"
```

Check the team, role, cwd, mode, launch settings, trust, run ID and `watcher.owner`. Use `bots run "${args[@]}"` in the same shell after verifying the preview. For a short task use `--task "$TASK"` in place of `--brief "$BRIEF"`. Keep preview and launch arguments identical.

The same flags work for standalone `bots resolve <bot>` and `bots run <bot>`, or `bots team resolve <team>` and `bots team run <team>` from outside a team. Plain `--bg` waits for initial task delivery.

### Check the terminal name

In a background preview, `terminalName` is the name passed to hc. Standalone bots use `<bot>-<scope>` or `bot-<bot>` without a scope. Team roles use `<role>-<first 8 characters of runId>`. A new top-level run gets a fresh ID. When a generated name exceeds 32 characters or contains unsupported characters, bots uses up to 23 sanitized characters and appends a hyphen and eight hex digits from the SHA-256 of the original name. Labels, task text and receipts retain the full scope.

For an exact name, use `--name` with 1–32 characters from `[a-z0-9._-]`, starting with a lowercase letter or digit. Avoid hc IDs such as `t7` and `t7z`. Preview and launch reject invalid explicit names. Choose a unique name for each live terminal.

### Read the receipt

Save the launch receipt separately from the work under review. Yield the caller's terminal when only waiting remains.

| Field | Meaning |
| --- | --- |
| `target`, `watcher` | hc IDs for the assignee and delivery process. The watcher sends the first task. Replies go to the owner. |
| `delivery`, `files` | Initially `pending` and the list of optional watch paths. |
| `scope`, `owner`, `team`, `runId`, `role`, `bot` | With `--json`, join each assignment to its direct owner and actual run. Absent scope, owner, team or run ID is `null`. |
| `cwd`, `mode`, `trust`, `launch`, `queuedAt` | With `--json`, the launch settings and UTC registration time. Verify actual model use in the agent session. |

### Check delivery

On notification, inspect `hc get <target>` and `hc read <watcher>` using the original IDs. The watcher waits up to 60 seconds for initial readiness and attempts one send.

| State | Action |
| --- | --- |
| `pending` | The terminals are registered. Keep the original assignment in place. |
| `delivery=blocked` | Inspect the startup prompt in the target terminal. Once the operator resolves it, the watcher sends on idle. Default grace is 300 seconds. Set `--blocked-timeout <seconds>` on both commands for 1–86400 seconds with `--async`. |
| `sent` | The task reached the assignee. Expect a result or blocker from that assignee. Idle can mark an intermediate turn. |
| `failed`, `unknown` or missing receipt | Inspect the original target and watcher before any resend. The target may already be running. A watcher never answers a prompt or retries an uncertain send. |

Inside hc, a delivery-only watcher exits silently on success and reports detected failures with `[DISPATCH]`. A startup error, exit or expired grace period can end delivery.

### Accept a result

The assignee verifies the files, compares the reply address to `labels.owner` in `hc get "$HC_TERMINAL_ID"` and uses `hc send "$OWNER" "$MESSAGE"`. Send one scoped `[RESULT]` with the version, evidence and limits, or `[BLOCKED]` with the decision or failure. Follow any agreed team format.

The direct owner checks outputs and exit codes against the requested version. Send corrections to the original assignee under the same scope. The leader handles internal reviews, retries and [partial deliveries](choosing-a-team.md#recover-a-partial-handoff). After acceptance, clean up owned targets and watchers with `hc kill` and `hc rm`.

**File handoff.** If a direct assignee cannot reply, add `--watch "$SCRATCH/result.md" --watch "$SCRATCH/blocked.md"` to preview and launch. Choose new paths with existing parents. Relative paths start in the invoking directory. Publish a complete file by atomic rename. The first nonempty file wakes the parent. If the host runs out of directory watches during registration, the watcher checks the requested paths every 250 ms. A blocked, failed or exited target after submission also ends the file watcher. Check the file contents and terminal before accepting.

## Context and permissions

- Use lowercase letters, digits, underscores and hyphens for team, role and team skill names. Start with a letter or digit. A role can bind a local bot, peer alias or workspace path. Relative binding paths start at the caller's workspace root.
- Every role must be reachable from the leader. `spawn` defaults to `[]`. A bot with forbidden spawn must be a leaf. Roles can narrow `rw` to `ro`. Tool restrictions depend on the adapter. Use OS isolation for shell access, external programs and environment variables when needed.
- After the base context, the runner adds team `AGENTS.md` and then `roles/<role>/AGENTS.md`. Each can have an adjacent `AGENTS.local.md` loaded immediately afterward. Edit those files in place. `bots memory` manages the underlying bot's instructions.
- A role with `"skills": ["handoff"]` loads this team's `skills/handoff/SKILL.md`. Omit the list to load no team skills. Other roles' instructions stay outside this role's injected context.
- A role with `"tools": ["handoff_tool"]` assigns matching team tools from `teams/<team>/tools/`; path entries such as `"extra/tool.mjs"` resolve relative to the team directory. Omit the list to load no team tools. Owners can combine team and role tools with bot and repository tools using `bots tools ls --team <team> --role <role> --all --json`. Priority is `role/team > bot > repo`; `*.local.*` overrides the same name within a layer. A `ro` role hides and blocks every `rw` tool.
- Check `bots skills ls --team <team> --role <role> --json`, `bots tools ls --team <team> --role <role> --all --json` and `bots resolve --role auditor --json` to confirm the role's visible skills, tools and missing paths. Session processes inherit `BOTS_CURRENT_TEAM`, `BOTS_CURRENT_ROLE`, `BOTS_CURRENT_MODE` and `BOTS_TEAM_RUN_ID`, so `bots skills` and `bots tools` resolve the same role view inside the run.
- Check `BOTS_CURRENT_TEAM`, `BOTS_CURRENT_ROLE`, `BOTS_TEAM_DIR`, `BOTS_TEAM_SPAWN` (comma-separated) and `BOTS_TEAM_RUN_ID`. Supported adapters store sessions in the caller's `runtime/sessions/teams/<team>/<run-id>/<role>/`. Give concurrent instances of the same role distinct `--name` values.

## Local role bindings

Merge overrides into the caller's `.herdr-bots/config.local.jsonc`. This example keeps saved instructions and project or repository skills out of the auditor's injected context. The team manifest still controls team skills.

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

The role can override its bot, launch, [trust](install-and-setup.md#project-trust), context, skills and bot/repository tools. A role without a launch inherits the selected bot's launch or the workspace default. Setting a launch replaces it in full. Use `bots config --role delivery/auditor` to inspect it and `bots team resolve delivery --role auditor --json` to check the effective permissions and context.
