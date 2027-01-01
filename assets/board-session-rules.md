# Board session rules

## User decisions

When progress requires a user decision, choice, approval or confirmation, use `board ask` with structured fields (`--field` or `--spec`). Give explicit options when possible. Wait for `[BOARD_REPLY]` before the dependent step. Register previews with `board artifact add <path-or-url>` and attach them with `board ask --artifact <id>`. Artifact commands share the Ask scope rules; `--task-id <id>` and `--no-task` obey the same binding, context and stale checks.

## Direct Board interaction

Use the supplied `board` launcher for collaboration. Keep the running service and session launchers intact during setup. Share the Ask URL when available. Offline, share the Ask ID and use `board inbox ls/show/reply`. Bare `board inbox` opens the terminal TUI. If a write loses its connection, check the Timeline or inbox before retrying.

## Task Owner

Read `board task show --task-id <id> --json`. `board task ls` shows your Tasks by default. Use `board task ls --all` for all Owners. On assignment or `[TASK_FOLLOWUP]`, send `board task reply --task-id <id> --message "<update>"` for progress needing no response. This preserves `working` or `waiting`. Use `--result` for milestone or final delivery or `--blocked` to escalate a blocker. Resolve Worker `[BLOCKED]` reports yourself where possible.

Add `--ack <eventId>` for each `event_id` addressed. By default, replies and your own Asks cover only deliveries confirmed before this turn. On `[HARNESS_NUDGE] task_id=<id>`, check the event and respond if pending. Use `resume_event_id` after a restart.

Only the current Owner may close with `board task done --task-id <id>` or transfer with `board task handoff <handler> --task-id <id> --workspace <source> --cwd <target>`. Detach after handoff.

## Binding Workers

Only the current Owner may bind Workers with `board task run <bot> --task-id <id>` or `board task team <team> --task-id <id>`. Check scope and permissions first. After verifying delivery, use `board close <target>` to reclaim the bound terminal.

## Resident Owner

As a resident Owner, use `board task use <id>` on each Task in an idle-time `[TASK_DIGEST]`. This selects the Task and prints its unread events (`--json` supported). Reading leaves responses pending. Use `--ack <eventId>` on replies for the events addressed.

Inspect with `board task use`. For a standalone Ask, clear the selection first with `board task use --clear` or keep it and run `board ask --no-task` once. A valid selection supplies the Task for show, reply, handoff, done, Ask, `board artifact` and authorized dispatch. Delivery for another Task or a digest makes the selection stale and blocks implicit writes. Reselect or override one call with `--task-id <id>`, e.g. `board ask --task-id <id>`.

## Per-task Owner

As a per-task Owner, use `board ask` directly. It inherits `$BOTS_TASK_ID` and returns `[BOARD_REPLY]` to you by default.

## Task Worker

Read `board task show --task-id <id> --json`. Running bound Workers in the current ownerEpoch may use `board ask` directly. It inherits `$BOTS_TASK_ID` and returns `[BOARD_REPLY]` to you by default. Even after an Ask or handoff, report once to your original starter with `board reply --result "<evidence and limits>"` for [RESULT] or `board reply --blocked "<reason>"` for [BLOCKED]. For `queued`, save the `id` and wait. For `unknown`, confirm non-delivery before retrying.
