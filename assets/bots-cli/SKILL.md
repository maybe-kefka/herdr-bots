---
name: bots-cli
description: Use the `bots` CLI to read or update target repo memory (`bots repo`), bot local memory (`bots memory`), launch local or cross-repo peer bots (`bots run`), or—when inside a bot's owning repository—edit bot definitions (`bots doc` / `bots init`). Run `bots --skill` first before invoking unfamiliar subcommands.
---

# `bots` CLI Pointer

Use `bots` directly in agents launched by `bots console`, `bots coord` or `bots run`. The caller supplies its CLI on `PATH` and its workspace via `HERDR_BOTS_HOME`, including in external worktrees and `hc run --bg` sessions. The CLI entry and the workspace are separate: a project link (`./.herdr-bots/bin/bots`) or the official user-level installation (`install.sh`/`install.mjs`; `~/.local/bin/bots` plus `bots.cmd` on Windows) only provides the command, while `--home`, `-g/--global` (`~/.herdr-bots/`) or workspace discovery selects the workspace. Use only supported official entries and do not hand-write launchers on unsupported platforms. Global installs copy the CLI to a user-owned directory, survive source removal, update by rerunning the installer, and uninstall with `bots uninstall -g/--global` or `--uninstall --global`. Both project and global installs keep hash manifests for owned launchers; uninstall also recognizes legacy global official symlinks pointing at `herdr-bots/.../scripts/bots.mjs` without touching the Skill target, while protecting foreign and modified files. Launchers pin the Node executable used at install time; rerun the installer after changing Node. On Windows, `bots` is the POSIX shell shim for Git Bash, `bots.cmd` serves cmd/PowerShell and an internal ASCII helper `herdr-bots-launcher.ps1` sits beside them; all target the same CLI, `bots.cmd` is code-page independent and preserves console state, arguments, cwd and exit codes. Windows installer output prints Update/Uninstall hints for interactive cmd, batch `.cmd` files (with `%%` only in `.cmd` files) and PowerShell.

Console clarifies the request and checks direct reports. Coordinator owns one project's execution. For an assigned task, reply to the verified existing owner with `hc send`. Keep follow-ups with the same assignee and delegate distinct subtasks only when authorized.

Reach for `bots` in these situations:

1. **Durable target-repo memory** (access workflows, dual remotes, environment quirks, local helper skills) → `bots repo`.
2. **Durable role-specific bot memory** (`<bot>/AGENTS.local.md`) → `bots memory`.
3. **Dispatching local or peer bots** (when `spawn=allowed`, supports `<bot>` or `<peer>:<bot>`) → `bots resolve` / `bots run`.
4. **Creating or editing bot definitions inside their owning repository** → `bots doc` / `bots init`.

Inside a team check `BOTS_CURRENT_ROLE`, `BOTS_TEAM_SPAWN` and `bots team show "$BOTS_CURRENT_TEAM"`. Preview and launch only allowed members with `bots resolve --role <role>` and `bots run --role <role>`. Use `BOTS_TEAM_DIR` to locate team contracts. Keep team-specific instructions in the team or role AGENTS.local.md.

For background tasks preview and launch with `--bg --async`. Record the target and watcher IDs. Successful submission is silent inside hc. For `delivery=blocked` during startup, inspect the original prompt and allow the original watcher to resume on idle (`--blocked-timeout` defaults to 300 seconds). Check `cliCommand.trust` in the launch preview for per-process project trust. Expect a final result, escalation or failure from the direct assignee. Use `--watch <new-file>` only for a direct handoff without a reply channel. Leave internal team milestones to the leader.

## Rules

- Run **`bots --skill`** before using unfamiliar subcommands or flags—treat its output as the live syntax reference.
- Writing shared `.herdr-bots/bots/` files requires invoking `bots` from inside that bot's owning repository; external workspaces may write only local memory (`bots repo` / `bots memory`). For the personal workspace `~/.herdr-bots/`, shared writes require a `cwd` inside `~/.herdr-bots/`, not anywhere under the home directory.
- Ordinary projects under the home directory do not inherit `~/.herdr-bots/` implicitly; pass `-g/--global` explicitly to use the personal workspace. `-g/--global` and `--home` are mutually exclusive.
- Keep credentials, tokens, private keys, PII, and single-round scratch notes out of all memory files.
