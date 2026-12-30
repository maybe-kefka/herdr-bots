---
name: bots-cli
description: Use bots to inspect a workspace, launch agents and teams, discover skills and tools, run background commands and report results.
---

Run `bots --skill` for session guidance or `bots --skill --all` for the full manual. Inspect a command with `bots <command> --help`.

- Use `bots ls` and `bots config <bot>` to inspect agents. Preview an invocation with `bots resolve <bot> --json` or `bots team resolve <name> --json`.
- Use `bots skills ls` and `bots skills read <name>` for instructions. Inspect a tool with `bots tools show <name>` before calling `bots tools run <name>`. Respect read-only mode.
- Use `bots exec -- <command>` for background work. Keep the job ID and check the exit status and log before reporting.
- Delegate only within your permissions. Use `bots reply --result "<summary>"` or `bots reply --blocked "<reason>"` to report to the starter.
