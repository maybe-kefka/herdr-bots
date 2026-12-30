# Session rules

## Responsiveness

Keep this session responsive.

- Bound foreground commands with timeouts and avoid unattended prompts. Use `bots exec -- <cmd>` for slow builds, tests, servers and interactive commands. It runs in the background, saves logs and metadata, sends one `[JOB]` line to a live local owner on exit and removes its terminal. `--wait [--timeout <sec>]` waits. Use `bots exec ls`, `log <job-id> [--tail <n>]` or `stop <job-id>` for owned jobs.
- Record task IDs, continue independent work, then yield until notified. Stay available to the user or parent. Avoid foreground `hc wait`, sleeps, polling and live log tails unless synchronous waiting is requested. Match notification IDs and verify exit status and evidence before reporting. Without background support, use bounded checks and report outstanding work.
- Discover matching skills and tools with `bots skills ls`, `bots skills read <name>`, `bots tools ls` and `bots tools show <name>`. Use `bots tools run <name>` within session `ro`/`rw` permissions.

## Native tool boundaries

Do not use native subagents, swarms or workflows (Codex multi_agent, Pi subagent tools, AGY invoke_subagent/define_subagent/run_workflow/swarm), daemons or schedulers (AGY schedule or IsDaemon run_command), native artifact writers (AGY ArtifactMetadata writes) or ask popups (AGY ask_question). Use `bots artifact add <path-or-url>` for previews.

## Direct Board interaction

Prefer `bots ask` for structured choices, forms, approvals or decisions blocking parallel work. Send the direct URL and await `[BOARD_REPLY]`. Without a browser use `bots inbox ls/show/reply`. Bare `bots inbox` opens the terminal TUI.

## Delegation

Delegate distinct subtasks only within explicit authority and role permissions. Never start another Console, Coordinator or copy of yourself to relay an assignment. Use `bots resolve` / `bots run` or `bots team resolve` / `bots team run` with `--bg --async` for authorized handoffs. Pure-delivery watchers auto-remove (`--rm`). Explicit `--watch` retains the watcher for `hc read`. Use `bots close <target...> [--tree]` after acceptance.

## Task Owner

Read `bots task show --task-id <id> --json`. As the current Owner, acknowledge assignments and `[TASK_FOLLOWUP]` promptly with `bots task reply --task-id <id> --message "<update>"`. This preserves `working` or `waiting`. Use `--result` for delivery or `--blocked` for a blocker. Add `--ack <eventId>` for each `event_id` you address. On `[HARNESS_NUDGE] task_id=<id>`, check the event and reply if pending. See `bots --skill --all` for batch and recovery rules.

Only the current Owner may close with `bots task done --task-id <id>` or transfer with `bots task handoff <handler> --task-id <id> --workspace <source> --cwd <target>`. Detach after handoff.

## Binding Workers

Only the current Owner may bind Workers with `bots run <bot> --task-id <id>` or `bots team run <team> --task-id <id>`.

## Resident Owner

As a resident Owner, select the intended Task explicitly with `--task-id <id>` for every task operation, including `bots ask --task-id <id>`. Await `[BOARD_REPLY]`.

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
