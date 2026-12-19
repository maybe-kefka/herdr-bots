# Choosing a team and making the first handoff

Start with one writer and one check that could fail. Add a role for an independent output or a question the writer cannot settle. [Already in a team? Use an existing role](#first-assignment) or [copy a two-role team](#new-project).

## Choose the smallest workable split

| Signal | First move | When to stop or change course |
| --- | --- | --- |
| Short task, one voice or frequent edits to shared state | One writer runs the checks. | Add a reader only for a remaining question the writer cannot settle. |
| Independent sections with shared facts | One editor owns the facts, writes a section and integrates isolated drafts. | If the next section keeps invalidating the previous one, finish in order with the editor. |
| Instructions must work on first use | Freeze a public copy and ask a fresh reader to try it unaided. | Return a reproducible obstacle to the author. Use a new reader only for a new first-use check. |
| Two defensible objectives, one decision | Have independent authors each deliver a complete candidate under the same hard constraints. | Apply a preset tie-break and stop at the candidate budget. For a small late change, repair the selected version with its owner. |
| Many independent items | Use fixed shards for predictable work. Use dynamic claims when uneven costs leave workers idle and units can move safely. | If handoffs cost more than the remaining tail, freeze new claims, reconcile ownership and assign the remainder once. |
| Separate producers and consumers | Agree on one versioned example and one rejected input before parallel work. | If the example fails across the boundary, resolve the contract before adding more implementations. |

Keep **one writer per worktree** and one direct owner per assignment. Give concurrent writers separate worktrees or project copies. Only the integrator changes the combined version. If authority, ownership or input version is unclear, pause affected work and escalate.

### Compare a split with one writer

Split only when independent outputs can be checked separately and the work saved exceeds dispatch, reporting, review and rework. A faster first delivery can still lose at acceptance, and a second writer can take longer while using more sessions or tokens.

- Keep the leader responsible for integration and review. When work allows, give the leader an independent piece; when deliberate cross-check or review is the leader's main job, keep that role explicit instead of treating duplicated work as waste.
- Start with one writer for a short task, one voice, or frequent edits to shared state. Try parallel writers when modules, sections or candidates have separate checks and a common frozen input.
- Stop adding roles when handoffs or rework exceed the remaining work, when the same failure repeats under unchanged instructions, or when the split adds no independent check. Fix the brief, contract or checker before another run.

For how to compare a split with one writer, use [Measure first delivery, acceptance and waits](#measure-first-delivery-acceptance-and-waits).

## New project

From a fresh project root in an hc terminal with notifications, use Bash, Node.js 20+ and the complete Skill at `.agents/skills/herdr-bots/`. This example assumes a configured Pi CLI. Keep the same project root throughout. `--home "$PWD"` selects this workspace even if the shell inherited `HERDR_BOTS_HOME` from a parent project. See [setup](install-and-setup.md) for other routes.

```bash
skill=.agents/skills/herdr-bots
cli="$skill/scripts/bots.mjs"
node "$cli" setup --with-coordinator --home "$PWD"
node "$cli" init reader --mode ro --spawn forbidden --home "$PWD"
mkdir -p .herdr-bots/teams
mkdir .herdr-bots/teams/first-review && cp -R "$skill/references/examples/first-review/." .herdr-bots/teams/first-review/
mkdir public && printf '%s\n' '1. Enter the code.' '2. Request a code by email.' > public/steps.md
```

In this **new workspace** set `.herdr-bots/config.local.jsonc` to use Pi's default model for both routes.

```json
{ "routes": { "architecture": { "cli": "pi" }, "work": { "cli": "pi" } } }
```

```bash
node "$cli" doctor --home "$PWD"
node "$cli" team resolve first-review --all --cwd . --json --home "$PWD"
node "$cli" team resolve first-review --cwd . --json --home "$PWD"
```

Check doctor, route, trust, cwd and permissions. Expect `leader` to spawn only `reader`, a read-only leaf. Start the leader with `node "$cli" team run first-review --cwd . --home "$PWD"`. If authorized, give it this task.

> I authorize one reader pass on public/steps.md v1. Follow the first assignment in `.agents/skills/herdr-bots/references/choosing-a-team.md`. Verify the finding against v1, write corrected steps to steps-v2.md and check that every prerequisite is available before use. Report both versions and any untested assumptions.

## First assignment

**Already in a team?** Stay in the current run and skip setup. Use the inherited `bots` command in the assigning role's hc terminal. Check both the declaration and your active permissions.

```bash
bots team show "$BOTS_CURRENT_TEAM"
printf 'role=%s allowed=%s run=%s\n' "$BOTS_CURRENT_ROLE" "$BOTS_TEAM_SPAWN" "$BOTS_TEAM_RUN_ID"
```

Use only a child role present in both lists and authorized for this task. With none, work directly within scope or report the blocker. For another team replace the four values below with its role, absolute directory, scope and bounded task.

**Choose a new scope different from the parent and all other assignments in this run.** Check the incoming task and earlier dispatches. For parent `steps-v1`, use `steps-v1-read` for the reader and, if separately authorized, `steps-v1-format` for a sibling. For rechecks or rework, keep the original scope and contact the existing assignee at its verified target.

```bash
role=reader
target="$PWD/public"
scope=steps-v1-read
task='Read only steps.md v1. Try the steps in order on paper. Report the first obstacle with a quote, or explain success. No writes or external actions. Stop after one pass.'
args=(--role "$role" --cwd "$target" --scope "$scope" --task "$task" --bg --async --json)
bots resolve "${args[@]}"
```

Check role, mode, route, context, trust, run ID and owner. Launch with identical arguments in the same Bash session. If each command opens a fresh shell, repeat the variable definitions through `args=(...)` before launch.

```bash
bots run "${args[@]}"
```

For longer instructions replace `--task "$task"` on both calls with `--brief "$BRIEF"` pointing to an absolute file. Keep sensitive details out of arguments.

Save one launch receipt per assignment, apart from the work. The actual `runId` is shared across the team. Each launch gets its own `target` (assignee) and `watcher` (delivery). The `owner` is the direct caller. For a background leader, its target becomes the owner of its children. Match each scope to those IDs even when everyone shares a cwd.

`pending` means queued. Yield when only waiting remains. On notification inspect the original IDs. Resolve startup prompts there and let the watcher resume. [Check delivery before retrying](teams.md#asynchronous-handoff).

## What crosses the boundary

Copy this into the project brief and fill in the checks before launching.

```text
Scope / direct owner / authorized role / deadline or stop condition
New task or rework / parent and sibling scopes / frozen version
Input path + version / visible facts / private material to exclude
Shared state at the join: version or hash, state of shared objects, who knows what, elapsed time, open inputs and owner
Exclusive output path / expected entry and exit state / unresolved facts
Acceptance command or reader task / expected result / one failing example / checks for data, claims and collaboration
Reply with scope, version, paths, checks and exit codes, limits or decision needed
```

- **Shared facts.** Track who knows what, when it becomes observable and where a promise pays off. A topic list is not enough: record the current version or hash, the state of shared objects at each cut, elapsed time and who owns each open input. An actor or premise needed in section two must still hold after section one; if an early choice removes it, return at the join before continuing. Separate copies isolate writes, not versions: test against a frozen copy or clean checkout.
- **Fresh eyes.** Keep answers and evaluation outside the reader's directory and injected context. `ro` restricts tools. Use a sandbox for enforced isolation. Label simulations, retain dissent and verify quotes against the frozen copy. Check the final format too, including printed pages when relevant.
- **Same task.** Use fresh sessions, identical input, thresholds and change trigger. Alternate order across trials; limit conclusions to the observed cases.
- **Competing plans.** Rank feasible candidates by score, then e.g. larger minimum margin. Freeze the choice before changing a constraint. Recheck feasibility, changed decisions, unused preparation and remaining margin.

### Compose authority, allocation, exchange and acceptance

Fix these four before launch. Each needs a named owner and a record; a role declaration only shows what can be sent.

| Decision | Assign and record | Check before accepting |
| --- | --- | --- |
| Decision authority | One owner per assignment, one integrator for the combined version, and who resolves conflicts or escalates. | The choice is frozen before a constraint changes. Peer messages stay claims until the owner decides. |
| Allocation | Who sends work, fixed shards or dynamic claims, one recorder, capacity, return priority and release order. | Re-read current load and return priority immediately before each send. One unit has one owner at a time. |
| Information exchange | One versioned input or contract, where shared state lives, and the message fields: checked finding, out-of-scope note, decision needed. | Compare versions or hashes. Keep side notes separate from accepted results and verify derived numbers. |
| Acceptance | Who checks against the frozen version, the command or reader task, the failing example and who can reopen a returned item. | Check data, written claims and collaboration separately. Keep the rejected version and rerun both old and new checks after revision. |

## Check a contract across repositories

Give one owner the contract and integration check. Keep one writer if both sides need frequent joint edits. Split once each side can test against a frozen example. Record allowed dependencies, field types, defaults, exact errors and which versions must interoperate.

| Check | Example acceptance rule |
| --- | --- |
| Before splitting | Round-trip `{"id":"01"}` with its leading zero. Accept a literal string such as `"--help"` when the field allows it. Reject numeric `{"id":1}`. Distinguish value rules from command syntax. |
| Isolated copies | Copy only each component and its declared dependencies into an empty directory. Run its tests without the other component or parent fixtures. Then run both real commands together. |
| Rejected write | Check exit code and error output. Test a missing destination and an existing one. Expect no new file and no change to the old bytes. |
| Compatibility change | Freeze the passing writer, contract and tests. Update the contract first. Generate old data with that writer, read it directly with the new reader and compare the old bytes before and after. Also test a new write and read. Check the reverse direction if promised. |

Send a failing case to the original owner, add a regression and repeat the isolated and integrated checks.

## Recover a partial handoff

For fixed shards list the owner of every ID up front and audit the union and overlaps. For a dynamic queue appoint one recorder. Freeze the ID list, capacity and return priority. Process incoming messages in order and record receipt, processing, actual send and acceptance times separately. A partial report lists completed IDs and the remainder together. Release the old writer before reassignment.

The optional [project example](examples/handoff/example.json) allows one batch per worker. Before each send, replay the latest events and recheck the recipient's current load and return priority; an earlier return does not reserve a busy worker. Each recipient finishes any current batch, then takes their own oldest return before fresh work. Other workers may continue with their own shards. Check fixed shard ownership separately against the project plan. Confirm sending, then record that send before processing another reply. If sending or recording is uncertain, stop and reconcile with the original messages.

```bash
kit=.agents/skills/herdr-bots/references/examples/handoff
node "$kit/check.mjs" "$kit/example.json" status
node "$kit/check.mjs" "$kit/example.json" check
```

Copy the JSON to start your own log with `events` set to `[]`. `status` lists idle workers, held batches and fresh items. `priorities` shows the next required return for each idle recipient. `check` also requires closure. For both commands a rule violation exits 1 and leaves the log unchanged. For a negative test, swap `b` and `d` in events 5–8 only. All units still finish once, but event 5 fails because `sam` must take `b` before `d`. Sending `d` to `lee` first is valid. Check actual times, delivery evidence and output contents separately.

### Notice failure and shrink

Use these signals to change the split or protocol rather than repeat a run.

| Signal | Move |
| --- | --- |
| The leader redoes the members' parts without an independent check, or roles wait on one writer | Check whether the lead is doing intended review or duplicate work. Remove or reorder the role when it adds no independent check. |
| The same failure repeats under unchanged instructions, inputs or checkers | Stop retrying. Fix the brief, contract or checker and test the failing case before another run. |
| A script passes but the owner rejects a claim, number or example | Treat the script as partial coverage. Add an assertion or failing case, return it to the original owner and rerun old and new checks. |
| A returned item goes to a busy worker, or an old choice overrides a fresh return | Hold the send, re-read current load and priority, and assign the return before ordinary work. |
| Tail handoffs or waiting cost more than the remaining work | Freeze new claims, reconcile ownership and assign the remainder once under one owner. |
| A producer-consumer contract fails in a new implementation | Resolve the contract and rerun the frozen example before adding implementations. |

Shrink in this order when progress stalls: reduce concurrent writers, narrow the contract, freeze new claims, or return to one writer. Keep the original assignee and scope for rework. Escalate when authority, ownership or a missing decision blocks progress. A local script pass or a peer note is evidence to check, not a result to accept on its own.

### Measure first delivery, acceptance and waits

Write the origin and end points before launch. Keep one log per assignment outside the deliverable:

```text
assignment / role / input version and hash / origin timestamp
first delivery / final candidate / accepted or rejected
stage wait (blind review, change notice) with start, end and cause
rework cycles / checks (data, claims, collaboration) / accepted version
sessions / reported input, output and cache use / decision and limits
```

- Record the origin: a formal queue receipt or the dispatch start. Keep one origin within a comparison. Do not compare absolute seconds across experiments with different origins or phase rules.
- First delivery is the first inspectable version sent to the owner. The final candidate is the version submitted for final acceptance. Accepted is when the check completes. A run that fails the threshold has no same-quality completion time.
- Keep raw wall clock. Subtract a wait only when its start, end and cause are recorded, and report raw and net separately. Waiting for a blind review, another draft or an external change is a stage wait; rework, review and verification stay in accepted time.
- Report sessions and reported use separately. Include the roles that produce the deliverable in the group's use; list external evaluation, blind readers, task authoring and independent review separately, even with the same model. Cache reads are not new input or billing.
- For a split against one writer, use fresh sessions, identical input, thresholds and change trigger, alternate launch order and keep failed runs. State the sample size, order and uncontrolled load; one pair is one observation.

## Accept or return

The assignee freezes files and verifies `labels.owner` in `hc get "$HC_TERMINAL_ID"` against the reply address before `hc send "$OWNER" "$MESSAGE"`. Keep delivery receipts and send times in a separate log so the reviewed version stays stable. Send one scoped `[RESULT]` or escalate a decision with `[BLOCKED]`.

The owner checks the version, reruns checks and inspects the usable output. Return the failing input, expected and observed behavior to the same active assignee. Preserve the first version and recheck the revision and its joins. Stop when all units are accounted for, checks pass and limits are recorded. Clean up owned terminals after acceptance.

This guide helps choose a split. [Team declarations](examples/first-review/team.jsonc) bind roles and narrow permissions. [Team instructions](examples/first-review/AGENTS.md) define the working agreement. The CLI previews and launches roles and returns queue receipts. Keep priorities, scoring, input formats and [replay checks](examples/handoff/check.mjs) in project scripts.
