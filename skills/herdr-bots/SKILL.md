---
name: herdr-bots
description: Guide installation and workspace initialization for herdr-bots. Use the bundled scripts for ongoing orchestration, bots skills, bots tools, teams and Board collaboration including board ask.
---

# Set up herdr-bots

Start read-only in the project root. Check `node --version` (22.19+), `hc --version`, then `pi --version` (default) or the chosen coding CLI. Confirm authentication without collecting secrets. If a prerequisite is missing, explain what is needed and pause dependent steps. Check that the complete Skill is present at `.agents/skills/herdr-bots/` or substitute its actual path throughout. Obtain **explicit consent** before copying, updating or writing any file.

Ask the following questions separately. Show the exact paths and changes first. Wait for explicit consent to each action. Silence authorizes nothing. The user can decline all three. Keep using the bundled Node commands for everyday work. They need no project install.

## 1. Project scripts

Ask “Add both `bots` and `board` to this project's commands?” Read existing scripts and hooks as text. Reuse matches and preserve unrelated entries. On conflict propose free names for approval. Merge only the agreed keys into `package.json`.

```json
{
  "scripts": {
    "bots": "node .agents/skills/herdr-bots/scripts/bots.mjs",
    "board": "node .agents/skills/herdr-bots/scripts/board.mjs"
  }
}
```

Use `npm run bots -- --help` and `npm run board -- --help` after reviewing hooks. For Make or just, offer both commands as targets in the existing `Makefile` or `justfile`. For Cargo projects, check the existing task runner before proposing changes. If declined, use the direct commands below for every step.

## 2. Global command

Skip global installation by default. Ask “Install `bots` globally for this npm prefix?” The package exposes only `bin.bots`. Keep using the Board script directly or through the project. If declined, keep using Node or the approved scripts. Before installing, check `npm prefix -g`, inspect launchers and the package directory, and [back up conflicts](references/install-and-setup.md#global-command) with permission. Never use `--force`.

```sh
npm install -g --install-links ./.agents/skills/herdr-bots
bots --version
```

The private zero-dependency `herdr-bots` package has no install hooks. To remove it on request, run `npm uninstall -g herdr-bots`.

## 3. Workspace and verification

Ask “Initialize `.herdr-bots/` here for orchestration, include Board handlers, or skip?” Confirm the target and templates. If declined, leave the workspace alone. Offer previews only for an existing trusted workspace. Otherwise run **one** approved example.

For orchestration use `bots setup`.

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-implementer
```

For Board use `board setup`. To add just one Handler to an existing workspace use `board init router --template router --home .`.

```sh
node .agents/skills/herdr-bots/scripts/board.mjs setup --home . --with-implementer --with-router --with-supervisor
```

Both accept `--with-coordinator` (one assignment, rw `spawn="self"`), `--with-implementer` (scoped work, rw `spawn=false`) and `--with-inspector` (independent review, ro `spawn=false`). Board adds `--with-router` (per-task routing) and `--with-supervisor` (resident delivery, coordination and review).

Setup preserves settings and existing bots, refreshes schemas and `runtime/types/tool.d.ts`, and writes only inside `.herdr-bots/`. For a CLI other than Pi, get approval for the [configuration](references/install-and-setup.md#configure-configlocaljsonc). Review workspace adapters and tools before diagnostics because Node executes them. Substitute an actual bot if needed.

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve implementer --home . --cwd . --json
```

Verify `bots doctor` exits 0 and `bots resolve` previews the intended cwd, CLI, permissions, `sessionProfile` and `sessionRulesPath`. Report changes, skipped steps and failed checks. Stop before launching sessions or services.

## After setup

- **Workspace.** Choose `--home` or `-g/--global` (personal `~/.herdr-bots/`). Plain sessions get `bots-cli` and `runtime/bin-core/`; task sessions also get `board-cli` and both commands in `runtime/bin/`. Cross-checkout launches use `runtime/bin-alt/<hash>/`; Windows uses code-page-independent `bots.cmd` and `herdr-bots-launcher.ps1`. See [upgrades](references/install-and-setup.md#upgrades).
- **[Bot context](references/authoring-bots.md#skills-and-tools).** Queries default to the caller directory. Context subjects inject `session → bot → repo → team → role`; skills resolve `cwd < repo < bot < team < role`, tools `repo < bot < team < role` with role-private tools and `*.local.*` overrides, excluding `cwd/tools`. Use `bots skills ls`, `bots skills read <name>`, `bots tools ls`, `bots tools show <name>` before `bots tools run <name>`; check `<available_tools>`, `missingToolPaths` and `BOTS_CURRENT_MODE`.
- **[Teams](references/choosing-a-team.md#first-assignment).** See `bots --skill --all` for `bots reply`, `bots send`, `bots close` and [handoffs](references/teams.md#asynchronous-handoff) (`--reply-to`, watcher `--rm`). Save the `id` on `queued`; confirm non-delivery before retrying `unknown`. For slow jobs use `bots exec [--wait] -- <cmd>`, `[JOB]`, `bots exec ls`, `bots exec log` and `bots exec stop`.
- **[CLI adapters](references/how-to-adapt-new-cli.md).** Codex disables `multi_agent`, Pi excludes subagents and AGY `PreToolUse` blocks native automation including `IsDaemon` runs and `ArtifactMetadata` writes.

### [Board collaboration](references/board.md)

Before upgrading a legacy Board, [stop writers, back up and migrate](references/board.md#sqlite-upgrade-and-recovery) explicitly with `board migrate --dry-run --json` then `board migrate --json`; ordinary opens reject older stores without writing.

`board task`, `board ask`, `board inbox` and `board artifact` use the running Board API or offline `board.db`; `--no-board`, `board: false` or `BOTS_NO_BOARD=1` selects local collaboration. Start with `board web`, `board tui` or `board start --api-only`.

- Select a `taskHandler` via `board task handlers --json`; use `board task create --title "Review" --handler <name>` and `board task ls --all`. Borrow with `board task handoff <handler> --task-id <id> --workspace <defaultWorkspace> --cwd <targetWorkspace>`; handoff increments `ownerEpoch`.
- On `[TASK_DIGEST]` use `board task use <id>` and reselect if stale. For `[TASK_FOLLOWUP]` use `board task reply --task-id <id> --message "…"` or `--result`; add `--ack <eventId>` per `event_id` and check `ownerTasks`.
- Owners delegate via `board task run`/`board task team` and reclaim via `board close`; Workers report `[RESULT]`/`[BLOCKED]` via `board reply`. Per-task Owners and running bound Workers in this epoch inherit `$BOTS_TASK_ID`; use `board ask --task-id <id>` with `--field` for `[BOARD_REPLY]`, or `board task use --clear`/`board ask --no-task` for standalone questions.
- Asks and Artifacts carry `assetScope` and a `scope` display label; Task `revision` increments on change. `board artifact add/ls/rm --task-id <id>`/`--no-task` share Ask binding, context and stale rules; `link/unlink <id>` and `board task create --artifact <id>` reference visible artifacts without changing ownership. Deleting a referenced artifact returns 409 with reference counts. The Board announces `protocolMajor: 2` with `scoped-assets`; older servers prompt an upgrade and restart.
- Online, `查看任务` opens Timeline at `#task=<id>`. See [files](references/board.md#files-and-quick-launch) for 文件, ETag, SSE `overflow`, preview modal and `TerminalDrawer`; [liveness](references/board.md) covers `[HARNESS_NUDGE]`, `[STALLED]`, `[CRASHED]` and `[RUN_STALLED]`.
