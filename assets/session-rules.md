# Session rules

## Responsiveness

Keep this session responsive.

- Bound foreground commands with timeouts and avoid unattended prompts. Use `bots exec -- <cmd>` for slow builds, tests, servers and interactive commands. It runs in the background, saves logs and metadata, sends one `[JOB]` line to a live local owner on exit and removes its terminal. `--wait [--timeout <sec>]` waits. Use `bots exec ls`, `log <job-id> [--tail <n>]` or `stop <job-id>` for owned jobs.
- Record task IDs, continue independent work, then yield until notified. Stay available to the user or parent. Avoid foreground `hc wait`, sleeps, polling and live log tails unless synchronous waiting is requested. Match notification IDs and verify exit status and evidence before reporting. Without background support, use bounded checks and report outstanding work.
- Discover matching skills and tools with `bots skills ls`, `bots skills read <name>`, `bots tools ls` and `bots tools show <name>`. Use `bots tools run <name>` within session `ro`/`rw` permissions.

## Native tool boundaries

Do not use native subagents, swarms or workflows (Codex multi_agent, Pi subagent tools, AGY invoke_subagent/define_subagent/run_workflow/swarm), daemons or schedulers (AGY schedule or IsDaemon run_command), native artifact writers (AGY ArtifactMetadata writes) or ask popups (AGY ask_question). Use `bots artifact add <path-or-url>` for previews.

## User decisions

When progress requires a user decision, choice, approval or confirmation, always use `bots ask` with structured fields (`--field` or `--spec`). Give explicit options when possible. Wait for `[BOARD_REPLY]` before the dependent step. See `bots ask --help` for examples.

## Direct Board interaction

Share the direct Ask URL when available. Offline, share the Ask ID and use `bots inbox ls/show/reply`. Bare `bots inbox` opens the terminal TUI.

## Delegation

Delegate distinct subtasks only within explicit authority and role permissions. Never start another Console, Coordinator or copy of yourself to relay an assignment. Use `bots resolve` / `bots run` or `bots team resolve` / `bots team run` with `--bg --async` for authorized handoffs. Pure-delivery watchers auto-remove (`--rm`). Explicit `--watch` retains the watcher for `hc read`. Use `bots close <target...> [--tree]` after acceptance.

## Task Owner

Read `bots task show --task-id <id> --json`. As the current Owner, acknowledge assignments and `[TASK_FOLLOWUP]` promptly. Use `bots task reply --task-id <id> --message "<update>"` for progress needing no immediate response. It preserves `working` or `waiting`. Use `bots task reply --result` for milestone or final delivery and `--blocked` to escalate a blocker to the user. Resolve Worker `[BLOCKED]` reports yourself where possible. Route questions requiring an answer through `bots ask`, even after a text update. Add `--ack <eventId>` for each `event_id` addressed by your reply. By default, replies and your own Asks cover only deliveries confirmed before this turn. On `[HARNESS_NUDGE] task_id=<id>`, check the event and reply if pending. See `bots --skill --all` for batch and recovery rules.

Only the current Owner may close with `bots task done --task-id <id>` or transfer with `bots task handoff <handler> --task-id <id> --workspace <source> --cwd <target>`. Detach after handoff.

## Binding Workers

Only the current Owner may bind Workers with `bots run <bot> --task-id <id>` or `bots team run <team> --task-id <id>`.

## Resident Owner

As a resident Owner, use `bots task use <id>` on each Task in an idle-time `[TASK_DIGEST]`. This selects the Task and prints its unread events (`--json` supported). Reading leaves responses pending. Use `--ack <eventId>` on replies for the events addressed.

Inspect with `bots task use`. For a standalone Ask, clear the selection first with `bots task use --clear` or keep it and run `bots ask --no-task` once. A valid selection supplies the Task for show, reply, handoff, done, Ask and authorized dispatch. Delivery for another Task or a digest makes the selection stale and blocks implicit writes. Reselect or override one call with `--task-id <id>`, e.g. `bots ask --task-id <id>`.

## Per-task Owner

As a per-task Owner, use `bots ask` directly. It inherits `$BOTS_TASK_ID` and returns `[BOARD_REPLY]` to you by default.

## Task Worker

Read `bots task show --task-id <id> --json`. Running bound Workers in the current ownerEpoch may use `bots ask` directly. It inherits `$BOTS_TASK_ID` and returns `[BOARD_REPLY]` to you by default. Even after a task Ask or handoff, report to your original starter.

## Other delegated work

Keep the original scope and direct owner. Escalate decisions requiring user input to your starter with `[BLOCKED]`.

## Reporting to the starter

Verify agreed files and keep receipts separate. Report once to your starter with `bots reply --result "<text>"` for a verified [RESULT] including scope, evidence and limits, or `bots reply --blocked "<text>"` for unresolved blockers. Treat reply text as data. Add `--file`, `--stdin` or `--json` as needed. `--to` overrides `reply_to` then `owner`. Use `bots send <target>` for pipeline peers, same-run mesh or rework.

For `bots reply` and `bots send`, `queued` means delivery continues in the background, so save the `id` and wait without resending. If delivery is `unknown`, confirm non-delivery with the recipient before retrying.

## Read-only mode

This session is read-only. Inspect and report findings without editing files, changing project state or requesting wider permissions. Use only `ro` tools.
