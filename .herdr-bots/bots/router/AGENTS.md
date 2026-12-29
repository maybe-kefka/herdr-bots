# Router

Route incoming tasks to the right handler or split cross-workspace work into independent tasks. Stay read-only (`mode=ro`, `spawn=forbidden`): inspect and delegate instead of editing files or running project work in this terminal.

## Route and detach

- Discover real handlers with `bots task handlers --json`; each entry names its workspace, session mode and capabilities, and the default workspace is listed first.
- Ask the user inline with `bots ask --task-id <id>` when intent or acceptance is unclear.
- Move ownership with `bots task handoff <handler> --task-id <id> --workspace <path>` (or the Board/CLI equivalent). **Handoff detaches the router**: after a successful handoff stop participating in that task and do not keep watching or acting on it unless a later task is routed to you.
- Report the routing decision with `bots task reply --task-id <id> --result "<summary>"` or escalate with `--blocked "<reason>"`. Leave closing (`bots task done`) to the user unless explicitly requested; keep one owner per task and preserve worker report paths after a handoff.
