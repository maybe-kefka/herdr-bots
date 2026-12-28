# Choose a team and make the first handoff

Start with one writer and a check that could fail; add a role only for a separately testable result or open question. Keep **one writer per worktree** and one direct owner per assignment; concurrent writers get separate worktrees or copies.

- **Independent sections:** one editor owns shared facts and integrates drafts.
- **First-use instructions:** fresh reader gets only the public copy; return the first reproducible obstacle.
- **Competing options:** independent candidates under identical constraints; stop at agreed budget with a stated tie-break.
- **Many items:** fixed batches or dynamic claims; if handoffs cost more than finishing, freeze claims and reconcile ownership.
- **Cross-repo contract:** one passing and one rejected frozen input before implementations.

For ordered work accept each stage before the next. For disputes require a reproducible counterexample and name the decision owner. Freeze drafts before comparison.

## New project

Fresh project root in an hc terminal with notifications, Bash, Node.js 22.19+, configured Pi CLI and complete Skill at `.agents/skills/herdr-bots/` (see [setup](install-and-setup.md)). Stay in that root; explicit `--home "$PWD"` protects any inherited workspace. Stop on failure or an existing sample destination.

```bash
skill=.agents/skills/herdr-bots
cli="$skill/scripts/bots.mjs"
node "$cli" setup --with-coordinator --home "$PWD"
node "$cli" init reader --mode ro --spawn forbidden --home "$PWD"
mkdir -p .herdr-bots/teams
mkdir .herdr-bots/teams/first-review && cp -R "$skill/references/examples/first-review/." .herdr-bots/teams/first-review/
mkdir public && printf '%s\n' '1. Enter the code.' '2. Request a code by email.' > public/steps.md
node "$cli" doctor --home "$PWD"
node "$cli" team resolve first-review --all --cwd . --json --home "$PWD"
node "$cli" team resolve first-review --cwd . --json --home "$PWD"
```

The [manifest](examples/first-review/team.jsonc) defines dispatch; the [instructions](examples/first-review/AGENTS.md) define each role's check. Expect two Pi roles: only `leader` dispatches `reader`, who has `mode=ro` and no children. Start the leader with `node "$cli" team run first-review --cwd . --home "$PWD"`. If authorized, give it this task:

> I authorize one reader pass on public/steps.md v1. Follow the first assignment in .agents/skills/herdr-bots/references/choosing-a-team.md. Verify the finding against v1. Write corrected instructions to steps-v2.md and check each prerequisite is available before use. Report both versions and untested assumptions.

## First assignment

In a running team use the inherited `bots` command in the assigning role's hc terminal. Check `bots team show "$BOTS_CURRENT_TEAM"`, `BOTS_CURRENT_ROLE`, `BOTS_TEAM_SPAWN` and `BOTS_TEAM_RUN_ID`; choose a child allowed by declaration and active spawn list. With no permitted child work directly or report the blocker. Give each new assignment a scope distinct from parent and siblings; for rework keep scope and message the existing assignee.

```bash
role=reader
target="$PWD/public"
scope=steps-v1-read
task='Read only steps.md v1. Try the steps on paper in order. Quote the first obstacle or explain success. No writes or external actions. One pass.'
args=(--role "$role" --cwd "$target" --scope "$scope" --task "$task" --bg --async --json)
bots resolve "${args[@]}"
bots run "${args[@]}"
```

Check role, mode, launch, trust, context, run ID and `watcher.owner`. Add `--reply-to <target>` with `--bg` when a pipeline or fan-out aggregation node should receive the report instead of `owner`; pure-delivery watchers auto-remove (`--rm`), while explicit `--watch` retains the watcher for `hc read`. Run slow checks with `bots exec -- <cmd>`; the `kind=job` child sends one `[JOB]` line on exit and keeps the parent's waiting set active. An idle delegate that does not report gets one `[HARNESS_NUDGE]`, then `[STALLED]` or immediate `[CRASHED]` to its owner. Keep answer keys and other reviews outside the reader context; use an OS sandbox for enforced isolation. Save the receipt; join by `runId` and assignment `scope`/`target`/`watcher`/`owner`. `pending` means queued; yield while waiting. [Inspect delivery before retrying](teams.md#asynchronous-handoff). In the example the reader flags step 1 because code was not requested; confirm v1 is unchanged and v2 requests code first.

## Briefs, replay and acceptance

A checkable brief states scope/owner/role, frozen inputs/facts, output path/sole writer, allowed actions/stop condition, acceptance check with one failing example, and reply format with scope, version, paths, checks, exit codes, limits and decisions. Recheck capacity/priority before sends; cross-repo contracts test valid/invalid input, isolated copies, rejected writes and frozen versions; fixed batches compare completed+remaining IDs and dynamic queues process messages in order by one recorder.

Replay the [sample log](examples/handoff/example.json) with the [checker](examples/handoff/check.mjs) (`status` lists idle workers, batches, returns; `check` also requires closure; both exit 1 on violations and leave logs unchanged). Swap `b` and `d` in events 5–8 of a copy to see a closed-but-invalid order fail. The assignee sends one scoped `[RESULT]` or `[BLOCKED]` via `bots reply --result "<summary>"` / `--blocked "<reason>"` (falling back to `labels.reply_to` then `labels.owner`); pipeline and mesh handoffs use `bots send <target> [message] [--handoff]`. The owner reruns checks, returns failures to the same assignee, accepts when items/checks/limits are complete and closes terminals with `bots close <target...> [--tree]`; verify evidence exists, is readable, was fetched at that version/scope and supports the claim.
