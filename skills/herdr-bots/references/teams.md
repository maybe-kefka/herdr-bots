# Teams and roles

A bot owns its general instructions and professional skills. A team owns collaboration rules, role assignments, selected team skills, contracts and scripts. Keep each bot independently usable. Supply all referenced bots when moving a team, or bind alternatives in the caller's configuration.

## Choose a workflow

[Choose a split and a stopping point](choosing-a-team.md), then copy the [two-role example](examples/first-review/team.jsonc) with its [instructions](examples/first-review/AGENTS.md). In an active team, skip setup and [dispatch an allowed role](choosing-a-team.md#first-assignment). For partial deliveries, [replay the handoff](choosing-a-team.md#recover-a-partial-handoff) before assigning more work.

Start with the smallest independently verifiable deliverable. Use one bot for a short script or tightly coupled edit. When independent work is expensive, give the leader a concrete piece as well as responsibility for integration. Use a separate worktree for each concurrent writer. Keep reusable permissions in `team.jsonc`, handoff rules in team or role instructions and task-specific checks in a brief or a script.

| Work shape | Organize it | Evidence to keep |
| --- | --- | --- |
| Parallel modules | A supervisor assigns disjoint outputs to siblings | Per-module tests, source versions and integrated checks |
| Subsystems with their own owners | A lead delegates a branch to a manager who can dispatch its specialists | A reviewed result per branch, returned one level at a time |
| Many uneven independent items | A swarm claims work from a shared queue | Atomic claim, ownership, completion and recovery rules for abandoned items |
| Related judgments | Mesh peers publish drafts to isolated directories and read each other’s versions | Peer observations tied to versions and a recorded decision on disagreements |
| Ordered dependencies | A pipeline consumes each accepted stage in order | Input and output versions at each handoff |
| One consequential disputed claim | A second bot challenges the claim with a counterexample | The disputed fact, reproducible check and final decision |

`spawn` grants permission to start roles. The leader still decides when to start each role. A queue, peer workspace or version checkpoint belongs to the project. Keep one direct owner for each assignment, even when peers read each other’s work.

To compare approaches, give a single bot and a team the same fresh inputs and checks. Alternate the launch order on new cases. Measure dispatch through acceptance, including review and rework. Record tool setup time and model usage separately. Inspect data, written claims and handoffs independently. A correct result file can come with an incorrect example in the report.

## Create and inspect

Run `bots setup --with-coordinator`, then `bots team init delivery`. This creates `.herdr-bots/teams/delivery/` with an existing `coordinator` as leader. Choose another leader bot with `--bot <bot-ref>`. Creating a shared team requires a working directory inside its workspace. `--local` creates an ignored `teams.local/` definition that takes precedence as a whole.

For a two-role team create `bots init reviewer --mode ro --spawn forbidden`. Use the following `team.jsonc` and add `roles/auditor/AGENTS.md` describing the checks and expected reply.

```jsonc
{
  "$schema": "../../runtime/schemas/team.schema.json",
  "leader": "leader",
  "roles": {
    "leader": { "bot": "coordinator", "spawn": ["auditor"] },
    "auditor": { "bot": "reviewer", "mode": "ro", "spawn": [] }
  }
}
```

```bash
bots team ls
bots team show delivery --json
bots doctor
bots team resolve delivery --all --cwd . --json
bots team resolve delivery --role auditor --cwd . --json
bots team resolve delivery --cwd .
bots team run delivery --cwd .
```

`--all` gives a read-only roster with `team`, `leader` and a `roles` array. Each role has `role`, `bot`, `spawn`, `mode`, `cwd`, effective `trust` and the selected `route`. All roles use the supplied directory and flags. Use `--role` separately for a full preview, especially for per-role worktrees or overrides. An invalid role fails the whole roster check before any output.

Only the leader starts automatically. An authorized leader uses the following commands for a child. Set `TARGET` and `BRIEF` to absolute paths. Run inside an hc terminal to receive replies.

```bash
bots resolve --role auditor --cwd "$TARGET" --bg --brief "$BRIEF" --json
bots run --role auditor --cwd "$TARGET" --bg --brief "$BRIEF"
```

`bots team resolve` can preview any role. Each top-level preview gets a provisional run ID and creates no runtime state. `bots resolve --role` and `bots run --role` inherit the active run, check the allowed child list and default to the current cwd. A team session cannot launch an unrelated bot or a nested team through these CLI commands.

## Asynchronous handoff

Console can hand an authorized team assignment directly to its leader with `bots team resolve <team>` and `bots team run <team>`. Coordinator remains the default leader. Members send results to their verified direct owner. Check the owner label with `hc get "$HC_TERMINAL_ID"` before using `hc send "$OWNER" "$MESSAGE"` for a scoped `[RESULT]` or `[BLOCKED]`. Follow the team's message format. Keep corrections with the original assignee and avoid recursive handoffs.

For delegated work use `--bg --async` with `--brief` or `--task` on both preview and launch. This works with bots, team leaders and authorized child roles. Use a short task summary and put private details in a protected brief. The task summary and paths are visible in terminal arguments. Use a parent hc terminal with notifications enabled for automatic wake-up.

```bash
bots resolve --role auditor --bg --async --cwd "$TARGET" --brief "$BRIEF" --json
bots run --role auditor --bg --async --cwd "$TARGET" --brief "$BRIEF" --json
```

An async launch returns `target`, `watcher`, `delivery` and `files`. Add `--json` on `run`, `team run`, `console` or `coord` with `--bg --async` to also get `scope`, `owner`, `team`, `runId`, `role`, `bot`, `mode`, `cwd`, `trust`, `route` and `queuedAt`. The timestamp is the local CLI’s UTC time after both registrations. `route` contains the selected `cli`, `provider`, `model` and `thinking`. Check the agent session for actual model use. Absent scope, owner, team or run ID appears as `null`. Use the launch `runId` to join team records across roles. Keep that receipt in a separate log. Finish the agreed files and capture their version before sending `[RESULT]` so the owner can review stable evidence.

The CLI registers the target and an hc terminal labeled `kind=watcher`. Record both IDs, then yield the user terminal. The watcher waits up to 60 seconds for initial readiness and sends once to the original ID. Its sender ID differs from the owner in the task envelope. Verify the target and owner labels before replying.

- The launch receipt says `pending`. On notification use `hc get <target>` to inspect the delivery label and `hc read <watcher>` for details. A `sent` label confirms submission. With `failed`, `unknown`, or a missing receipt, inspect the original target before considering a resend.
- If startup encounters a prompt, the target gets `delivery=blocked`. The original watcher subscribes to hc events for up to 300 additional seconds. Set `--blocked-timeout <seconds>` (integer 1–86400, requires `--async`) on both preview and launch to change the grace period. Inspect the prompt in the original terminal. Once an operator resolves it and the target is idle, the watcher submits the task automatically. Leave the original submission in place. The watcher never answers a prompt or retries an uncertain send. An exit, error or expired grace period before submission fails the dispatch.
- Each role reports only to its direct owner. The leader accepts and cleans up internal work before returning a final result to the caller. Escalate blockers only when they require a higher-level decision. Callers leave the developer’s internal results and review files to the leader.
- Only if your direct assignee lacks an active reply channel and writes designated handoff files for you, add `--watch "$SCRATCH/result.md" --watch "$SCRATCH/blocked.md"`. Use fresh paths, relative to the invoking directory or absolute, with existing parent directories. Publish complete files by atomic rename. The first nonempty file wakes the parent. After submission a blocked, failed or exited target also ends the file watcher. Agent idle may only mark an intermediate turn.
- Without watch paths the watcher exits after delivery. Inside hc, successful delivery is silent. On a detected delivery failure it sends `[DISPATCH]` to its creator. The target still sends its own result or blocker. The child remains available for replies. After notification verify scope, actual artifacts and exit codes. A watcher notification alone does not prove acceptance. Clean up owned target and watcher terminals after verification. Plain `--bg` preserves synchronous initial delivery.

## Context and permissions

- Use lowercase letters, digits, underscores and hyphens for team, role and team skill names. Start with a letter or digit. A role's `bot` can use a local name, peer alias or workspace path. Relative peer paths in team bindings resolve from the caller workspace root.
- Every role must be reachable from the leader. `spawn` lists permitted child roles and defaults to `[]`. A bot with forbidden spawn can only be a leaf. A role may narrow `rw` to `ro`. Adapters implement specific tool restrictions. Shell access, external programs and environment variables remain under control of the running agent, so use an OS sandbox when required.
- The standard cwd, bot and repo context is followed by team `AGENTS.md`, then `roles/<role>/AGENTS.md`. Each shared instruction file can have an adjacent Git-ignored `AGENTS.local.md` loaded immediately after it. `bots memory` manages bot-local instructions. Team and role files are edited in their own directories.
- Add `"skills": ["handoff"]` to a role to load `skills/handoff/SKILL.md` from this team. Omitted lists load no team skills. Other roles' instructions and unselected team skills stay outside the launch context. Choose a CLI supporting the required context and skill controls.
- Use `BOTS_CURRENT_TEAM`, `BOTS_CURRENT_ROLE`, `BOTS_TEAM_DIR`, `BOTS_TEAM_SPAWN` (comma-separated) and `BOTS_TEAM_RUN_ID` in launched processes. Session directories use `runtime/sessions/teams/<team>/<run-id>/<role>/` in the caller workspace where supported. Use distinct `--name` values for concurrent instances of the same role.

## Local role bindings

Merge settings into the caller's `.herdr-bots/config.local.jsonc`. A role override can replace the bot, route, [project trust](install-and-setup.md#project-trust), context or skills. The `skills` object here selects base sources. The team manifest selects team skills.

```jsonc
{
  "extends": "./config.example.jsonc",
  "teams": {
    "delivery": {
      "roles": {
        "auditor": {
          "bot": "reviewer",
          "route": { "cli": "pi" },
          "context": { "repo": false },
          "skills": { "cwd": false, "repo": false }
        }
      }
    }
  }
}
```

Settings apply in order from workspace defaults to exact bot reference to team role. A role route takes priority over bot and task routes. Explicit launch flags apply last. Verify the source file and effective values with `bots team resolve delivery --role auditor --json`.
