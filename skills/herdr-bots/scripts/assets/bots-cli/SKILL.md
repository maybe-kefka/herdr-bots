---
name: bots-cli
description: Use the `bots` CLI to read or update target repo memory (`bots repo`), bot local memory (`bots memory`), launch local or cross-repo peer bots (`bots run`), or—when inside a bot's owning repository—edit bot definitions (`bots doc` / `bots init`). Run `bots --skill` first before invoking unfamiliar subcommands.
---

# `bots` CLI Pointer

Use `bots` directly in agents launched by `bots console`, `bots coord` or `bots run`. The caller supplies its CLI via the internal `.herdr-bots/runtime/bin/` runtime shim and its workspace via `HERDR_BOTS_HOME`, including in external worktrees and `hc run --bg` sessions. On Windows the runtime shim creates `bots` (POSIX shell shim for Git Bash), code-page-independent `bots.cmd` (cmd/PowerShell) and an internal ASCII helper `herdr-bots-launcher.ps1`, preserving console state, arguments, cwd and exit codes. Project workspaces need no installer and no project bin: ordinary projects run the complete Skill directly with `node .agents/skills/herdr-bots/scripts/bots.mjs <command>`. In the herdr-bots development repository, `npm run bots -- <command>` uses `scripts.bots` and local `npx --offline --no --ignore-scripts bots <command>` uses `bin.bots`; both resolve to `skills/herdr-bots/scripts/bots.mjs`. Only if you want a global `bots` command, install the local Skill directory as a private zero-dependency npm package with `npm install -g --install-links <local Skill directory>` and remove it with `npm uninstall -g herdr-bots`; back up or move existing prefix launchers (`bin/bots*` on Unix, `bots`/`bots.cmd`/`bots.ps1` in the Windows prefix root) or a foreign `node_modules/herdr-bots` package directory first (a hand-written launcher fails with EEXIST, while npm may replace a foreign package directory) and never use `--force`. npm global installation scope only provides the command; workspace selection is independent through `--home`, `-g/--global` (`~/.herdr-bots/` personal workspace) or workspace discovery. This `-g/--global` CLI flag is separate from npm's `-g` install scope. Use only supported entry points and do not hand-write launchers on unsupported platforms.

Console clarifies the request and checks direct reports. Coordinator owns one project's execution. For an assigned task, reply to the verified existing owner with `hc send`. Keep follow-ups with the same assignee and delegate distinct subtasks only when authorized.

Reach for `bots` in these situations:

1. **Durable target-repo memory** (access workflows, dual remotes, environment quirks, local helper skills) → `bots repo`.
2. **Durable role-specific bot memory** (`<bot>/AGENTS.local.md`) → `bots memory`.
3. **Dispatching local or peer bots** (when `spawn=allowed`, supports `<bot>` or `<peer>:<bot>`) → `bots resolve` / `bots run`.
4. **Creating or editing bot definitions inside their owning repository** → `bots doc` / `bots init`.

For workflow selection, first assignments, contract checks and partial handoffs, open the **Choosing a team** link in `bots --skill` (`references/choosing-a-team.md` in the complete Skill). In a running team go straight to **First assignment**.

Inside a team check `BOTS_CURRENT_ROLE`, `BOTS_TEAM_SPAWN` and `bots team show "$BOTS_CURRENT_TEAM"`. Preview and launch only allowed members with `bots resolve --role <role>` and `bots run --role <role>`. Use `BOTS_TEAM_DIR` to locate team contracts. Keep team-specific instructions in the team or role AGENTS.local.md.

Use `bots team resolve <team> --all --json` to check role routes, permissions and trust for one cwd. For background tasks preview and launch with `--bg --async`. Use `--json` on both commands for a plan followed by a detailed queue receipt. Record the target and watcher IDs and the launch receipt’s actual `runId` for teams. Successful submission is silent inside hc. For `delivery=blocked` during startup, inspect the original prompt and allow the original watcher to resume on idle (`--blocked-timeout` defaults to 300 seconds). Check `cliCommand.trust` in the launch preview for per-process project trust. Expect a final result, escalation or failure from the direct assignee. Use `--watch <new-file>` only for a direct handoff without a reply channel. Leave internal team milestones to the leader.

## Rules

- Run **`bots --skill`** before using unfamiliar subcommands or flags—treat its output as the live syntax reference.
- Writing shared `.herdr-bots/bots/` files requires invoking `bots` from inside that bot's owning repository; external workspaces may write only local memory (`bots repo` / `bots memory`). For the personal workspace `~/.herdr-bots/`, shared writes require a `cwd` inside `~/.herdr-bots/`, not anywhere under the home directory.
- Ordinary projects under the home directory do not inherit `~/.herdr-bots/` implicitly; pass `-g/--global` explicitly to use the personal workspace. `-g/--global` and `--home` are mutually exclusive.
- Keep credentials, tokens, private keys, PII, and single-round scratch notes out of all memory files.
