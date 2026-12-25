# Choose a team and make the first handoff

Start with one writer and a check that could fail. Add a role when it can produce a separately testable result or answer a question the writer cannot settle.

- [Try the two-role example in a new project](#new-project).
- [Assign a child in a running team](#first-assignment).
- [Recover incomplete work](#recover-a-partial-handoff) or [verify a result](#accept-or-return).
- [Configure roles, inspect receipts or troubleshoot delivery](teams.md).

## Choose the smallest workable split

| Work | First move | When to change course |
| --- | --- | --- |
| Short task, one voice or frequent edits to shared state | One writer runs the checks. | Add a reader for a specific unresolved question. |
| Independent sections with shared facts | One editor owns the facts, writes a section and integrates isolated drafts. | If each section invalidates another, finish in order with the editor. |
| Instructions must work on first use | Give a fresh reader only the public copy. | Return the first reproducible obstacle to the author. Use a fresh reader for another first-use check. |
| Competing objectives | Ask independent authors for complete candidates under identical constraints. | Stop at the agreed budget. Apply the preset tie-break. Send small changes to the selected author. |
| Many independent items | Assign fixed batches when costs are predictable. Use dynamic claims when uneven costs leave workers idle and items can move safely. | If handoffs cost more than finishing, freeze claims and reconcile ownership. |
| Producer and consumer in separate repositories | Agree on one passing and one rejected input. | If the example fails across the boundary, [fix the contract](#check-a-contract-across-repositories) before adding implementations. |

Keep **one writer per worktree** and one direct owner per assignment. Give concurrent writers separate worktrees or project copies. Only the integrator edits the combined version. Pause affected work when authority, ownership or the input version is unclear.

Choose how work moves. A leader can assign independent parts directly or give a subsystem to a lead who accepts its own specialists' work. For ordered dependencies, accept each stage before starting the next. For disputed claims, ask for a reproducible counterexample. If peers compare drafts, freeze each draft first and record who settles disagreements.

Give the leader an independent part when it fits. If the leader repeats a check for independent verification, state which failure it can catch. [Measure through acceptance](#measure-first-delivery-acceptance-and-waits) to see whether the split pays for dispatch, review and rework.

## New project

This exercise tests whether someone can follow two instructions in order. Use a fresh project root in an hc terminal with notifications, Bash, Node.js 22.19+, a configured Pi CLI and the complete Skill at `.agents/skills/herdr-bots/`. For another CLI, see [setup](install-and-setup.md).

Stay in that root. Explicit `--home "$PWD"` protects any parent workspace inherited through `HERDR_BOTS_HOME`. Stop if a command fails or a sample destination already exists.

```bash
skill=.agents/skills/herdr-bots
cli="$skill/scripts/bots.mjs"
node "$cli" setup --with-coordinator --home "$PWD"
node "$cli" init reader --mode ro --spawn forbidden --home "$PWD"
mkdir -p .herdr-bots/teams
mkdir .herdr-bots/teams/first-review && cp -R "$skill/references/examples/first-review/." .herdr-bots/teams/first-review/
mkdir public && printf '%s\n' '1. Enter the code.' '2. Request a code by email.' > public/steps.md
```

The [manifest](examples/first-review/team.jsonc) defines who can dispatch. The [instructions](examples/first-review/AGENTS.md) define what each role checks.

```bash
node "$cli" doctor --home "$PWD"
node "$cli" team resolve first-review --all --cwd . --json --home "$PWD"
node "$cli" team resolve first-review --cwd . --json --home "$PWD"
```

Expect a successful diagnostic and two roles using Pi's default model. Only `leader` can dispatch `reader`. The reader has `mode=ro` and an empty child list. Verify cwd, launch settings and trust. Start the leader with `node "$cli" team run first-review --cwd . --home "$PWD"`. If authorized, give it this task.

> I authorize one reader pass on public/steps.md v1. Follow the first assignment in .agents/skills/herdr-bots/references/choosing-a-team.md. Verify the finding against v1. Write corrected instructions to steps-v2.md and check that each prerequisite is available before use. Report both versions and any untested assumptions.

## First assignment

In a running team, skip setup. Use the inherited `bots` command in the assigning role's hc terminal.

```bash
bots team show "$BOTS_CURRENT_TEAM"
printf 'role=%s allowed=%s run=%s\n' "$BOTS_CURRENT_ROLE" "$BOTS_TEAM_SPAWN" "$BOTS_TEAM_RUN_ID"
```

Choose a child allowed by both the declaration and the active spawn list. Confirm authority for this task. With no permitted child, work directly within scope or report the blocker.

**Give a new assignment a scope distinct from the parent and siblings.** For parent `steps-v1`, use `steps-v1-read` for the reader. For rework, keep the original scope and message the existing assignee.

For a different team, replace the role, absolute directory, scope and task. Keep private material out of arguments. For longer instructions use `--brief "$BRIEF"` with an absolute path in place of `--task "$task"`.

```bash
role=reader
target="$PWD/public"
scope=steps-v1-read
task='Read only steps.md v1. Try the steps in order on paper. Quote the first obstacle or explain success. No writes or external actions. Stop after one pass.'
args=(--role "$role" --cwd "$target" --scope "$scope" --task "$task" --bg --async --json)
bots resolve "${args[@]}"
```

Check the role, mode, launch settings, trust, context, run ID and `watcher.owner`. Verify the reader receives only the intended material. Keep the answer key and other reviews outside its directory and injected context. Use an OS sandbox when isolation must be enforced.

Launch in the same Bash session. If each command gets a fresh shell, repeat the variable definitions through `args=(...)` before launch.

```bash
bots run "${args[@]}"
```

Save the receipt separately. Join records by the actual `runId` and each assignment's `scope`, `target`, `watcher` and `owner`. A background leader's target is the owner of its children. `pending` means queued. Yield when only waiting remains. [Inspect delivery before retrying](teams.md#asynchronous-handoff).

**Check the example.** The reader should flag the first step because the code has yet to be requested. Confirm the quote against v1. Check that v1 is unchanged and v2 requests the code before entry. Record that a paper exercise cannot verify email delivery.

## Write a brief that can be checked

Fill this in before assigning work. Use a frozen copy or a clean checkout. Separate directories alone can contain different versions.

```text
Assignment and scope / parent scope / direct owner / authorized role
Input paths and version or hash / facts visible to this role / material to exclude
Output path and sole writer / allowed actions / stop condition or deadline
State before and after this part / dependencies / open decisions and owners
Acceptance command or reader task / expected result / one failing example
Reply with scope, version, paths, checks, exit codes, limits and decisions needed
```

| Decision | What to agree on | How to check it |
| --- | --- | --- |
| Authority | Name the integrator and the person who settles disagreements. | Tie observations to versions. Record the decision before changing a constraint. |
| Allocation | Name the dispatcher and recorder. Choose fixed batches or dynamic claims, capacity, return priority and release order. | Check current load before each send. Each item has one active owner. |
| Shared facts | Record the state at each handoff, who knows what, elapsed time and open inputs. | Check that every premise needed by the next part still holds. If an earlier edit removes one, resolve it before proceeding. |
| Acceptance | Name the checker and who can reopen an item. | Check data, written claims and handoffs separately. Preserve rejected versions and repeat old and new checks. |

For competing plans, screen for feasibility first. Rank by the agreed score and break ties by a stated rule such as largest minimum margin. After a constraint changes, check feasibility, changed decisions, unused preparation and remaining margin.

For independent reviews, retain dissent and verify quotes against the frozen source. Label simulations. Check the delivered format, including printed pages where relevant. Give the reviewer and the executor the same frozen originals, version and scope, and receiver format constraints. Keep the finished draft in its own section, separate from reference summaries.

## Check a contract across repositories

Give one owner the contract and integration test. Record allowed dependencies, types, defaults, exact errors and supported version pairs. Split only when each side can test against the same frozen example.

| Check | Example |
| --- | --- |
| Valid and invalid input | Round-trip `{"id":"01"}` with its leading zero. Reject `{"id":1}`. Test literal `"--help"` when allowed as a value. |
| Independent use | Copy each component and declared dependencies into an empty directory. Test without sibling code or parent fixtures. Then run the real commands together. |
| Rejected write | Inspect exit status and error text. For a missing destination expect no new file. For an existing one compare the original bytes. |
| Version change | Freeze the passing writer, contract and tests. Revise the contract. Read old output with the new reader and confirm the original bytes stay intact. Try a new round-trip and any promised reverse direction. |

Return failures to the original owner. Add a regression and repeat both isolated and integrated checks.

## Recover a partial handoff

For fixed batches, compare the union of completed and remaining IDs with the original assignment. Check for overlaps, omissions and misplaced ownership.

For a dynamic queue, appoint one recorder. Freeze the ID list, capacity and return priority. Process messages in order. Record receipt, processing, send and acceptance times separately.

1. Require a partial report to include completed and remaining IDs together. Release the original writer before reassignment.
2. Replay the latest events before every send. Check capacity and return priority again. A previous return cannot reserve a busy worker.
3. Confirm the send and record it before processing the next reply. If either step is uncertain, pause and reconcile the original messages.

### Replay the example

The [sample log](examples/handoff/example.json) allows one active batch per worker. Each worker finishes that batch, then takes their own oldest return before fresh work. Other workers can continue. Run the [checker](examples/handoff/check.mjs) from the project root.

```bash
kit=.agents/skills/herdr-bots/references/examples/handoff
node "$kit/check.mjs" "$kit/example.json" status
node "$kit/check.mjs" "$kit/example.json" check
```

`status` lists idle workers, held batches, fresh items and each idle worker's next required return in `priorities`. `check` also requires closure. Both exit 1 on a rule violation and leave the log unchanged.

**Try a failing case on a copy.** Swap `b` and `d` in events 5–8 only. Every item still finishes once, but event 5 must fail because Sam owes `b` before fresh work `d`. Sending `d` to Lee first would be valid. For a new log, copy the JSON and set `events` to `[]`. Check fixed ownership, delivery evidence, actual times and output contents separately.

## Accept or return

The assignee finishes and freezes the files. Verify the reply address against `labels.owner` from `hc get "$HC_TERMINAL_ID"` before `hc send "$OWNER" "$MESSAGE"`. Send one scoped `[RESULT]` or escalate a decision or failure with `[BLOCKED]`. Keep delivery records separate.

The owner reruns the checks and inspects the usable output. Return the failing input, expected behavior and observed result to the same assignee. Recheck the revision and adjoining parts. Accept when every item is accounted for, checks pass and limits are recorded. Clean up owned terminals after acceptance.

Check evidence in three separate steps: the cited original exists and the role is authorized to read it; the role fetched that exact version and scope; and the fetched original supports the claim. Review approval leaves missing or unfetched evidence open. When a premise or version changes, fetch the same source identifier again and reopen only the judgments it affects.

If a failure repeats, fix the brief, contract or checker before another attempt. If the script passes but a claim fails, add that counterexample. When integration or waiting costs exceed the work left, reduce concurrent writers, narrow the contract or freeze new claims and assign the remainder once.

### Measure first delivery, acceptance and waits

Keep a separate log per assignment. Compare a team with one writer using fresh sessions, identical inputs, thresholds and change triggers. Alternate launch order. Keep failed runs and report sample size, order and uncontrolled load. One pair gives one observation.

| Record | Definition |
| --- | --- |
| Origin | Dispatch start or formal queue receipt. Use one origin and the same phase rules throughout a comparison. |
| First delivery | First inspectable version sent to the owner. Record its version and time. |
| Final candidate and acceptance | Record submission and successful verification separately. A failed threshold has no accepted completion time. |
| Waits | Log start, end and cause for blind review, another draft or an external change. Show raw elapsed time and any adjusted time separately. Keep active review, verification and rework in accepted time. |
| Cost | Count sessions, input, output and cache reads separately. Separate production from task authoring, external evaluation, blind readers and independent review. Cache reads alone do not establish billing. |
