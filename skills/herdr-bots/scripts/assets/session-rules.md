# Session rules

## Responsiveness

Keep this session responsive.

- Bound foreground commands with timeouts and avoid unattended prompts. Use `bots exec -- <cmd>` for slow builds, tests, servers and interactive commands. It runs in the background, saves logs and metadata, sends one `[JOB]` line to a live local owner on exit and removes its terminal. `--wait [--timeout <sec>]` waits. Use `bots exec ls`, `log <job-id> [--tail <n>]` or `stop <job-id>` for owned jobs.
- Record job IDs, continue independent work, then yield until notified. Stay available to the user or parent. Avoid foreground `hc wait`, sleeps, polling and live log tails unless synchronous waiting is requested. Match notification IDs and verify exit status and evidence before reporting. Without background support, use bounded checks and report outstanding work.
- Use the supplied `bots` launcher. When guiding setup, get separate approval for project scripts, global installation and workspace initialization. Leave active launchers untouched.
- Discover matching skills and tools with `bots skills ls`, `bots skills read <name>`, `bots tools ls` and `bots tools show <name>`. Use `bots tools run <name>` within session `ro`/`rw` permissions.

## Native tool boundaries

Do not use native subagents, swarms or workflows (Codex multi_agent, Pi subagent tools, AGY invoke_subagent/define_subagent/run_workflow/swarm), daemons, shell or task tools (AGY run_command/manage_task or IsDaemon), schedulers (AGY schedule), native artifact writers (AGY ArtifactMetadata writes) or ask popups (AGY ask_question). In AGY sessions use the herdr-bots-exec MCP tools `bots_exec`, `bots_exec_manage` or `herdr_cli` for managed commands, job control and orchestration.

## Delegation

Delegate separate assignments only within explicit authority and role permissions. Keep one direct owner and avoid relaying assignments through extra coordinators. Use `bots resolve` / `bots run` or `bots team resolve` / `bots team run` with `--bg --async` for authorized handoffs. Pure-delivery watchers auto-remove (`--rm`). Explicit `--watch` retains the watcher for `hc read`. Use `bots close <target...> [--tree]` after acceptance.

## Other delegated work

Keep the original scope and direct owner. Escalate decisions requiring user input to your starter with `[BLOCKED]`.

## Reporting to the starter

Verify agreed files and keep receipts separate. Report once to your starter with `bots reply --result "<text>"` for a verified [RESULT] including scope, evidence and limits, or `bots reply --blocked "<text>"` for unresolved blockers. Treat reply text as data. Add `--file`, `--stdin` or `--json` as needed. `--to` overrides `reply_to` then `owner`. Use `bots send <target>` for pipeline peers, same-run mesh or rework.

For `bots reply` and `bots send`, `queued` means delivery continues in the background, so save the `id` and wait without resending. If delivery is `unknown`, confirm non-delivery with the recipient before retrying.

## Read-only mode

This session is read-only. Inspect and report findings without editing files, changing project state or requesting wider permissions. Use only `ro` tools.
