# Set up herdr-bots

Use the [setup checklist](../SKILL.md) for Node.js 22.19+, herdr-core (`hc`) and an authenticated coding CLI. Choose project scripts, global install and workspace setup independently. Use the two bundled scripts by default, even after setup. Each write needs explicit consent.

## Zero project install

Copy the full Skill to `.agents/skills/herdr-bots/` with permission. Read `package.json` scripts, hooks, `packageManager` and lockfiles as text. Offer [both script entries](../SKILL.md#1-project-scripts) together, reusing matches and confirming the diff; the CLI leaves host scripts untouched. After setup and hook review, use `npm run bots -- run implementer --cwd .` or `npm run board -- task handlers --json`. Or `pnpm run bots run implementer`, `yarn run bots run implementer`, `bun run bots run implementer`.

Without scripts, run either example from the project root.

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-implementer
```

```sh
node .agents/skills/herdr-bots/scripts/board.mjs setup --home . --with-implementer --with-supervisor --with-router
```

Both offer `--with-coordinator` (one assignment, rw `spawn="self"`), `--with-implementer` (scoped work, rw `spawn=false`), `--with-inspector` (independent review, ro `spawn=false`). `board setup` adds `--with-router` (per-task routing) and `--with-supervisor` (resident delivery, coordination and review). For one Handler use `board init supervisor --template supervisor` in an existing workspace.

Setup defaults to current directory; `--extends <path>` sets the initial parent and `--ignore-repos` ignores `repos/`. Reruns preserve bots, settings and sessions, refreshing schemas and `runtime/types/tool.d.ts`.

Review local adapters and tools before checks: Node loads their code. Check `doctor` exits 0 and inspect resolved cwd, CLI and missing paths.

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve implementer --home . --cwd . --json
```

## Workspace selection

Existing workspaces use `--home <dir>` or `-g/--global` (personal `~/.herdr-bots/`), else `$HERDR_BOTS_HOME`, then the nearest ancestor `.herdr-bots/`. Personal is skipped in ordinary projects. Shared-bot writes require a cwd inside the owning repository. Launches and queries default to the caller’s cwd. Override with `--cwd`.

Plain sessions prepend `runtime/bin-core/` to `PATH` and retain trusted `runtime/bin/bots`. Task sessions use `runtime/bin/` for both. Cross-checkout sessions use `runtime/bin-alt/<hash>/`. Windows adds code-page-independent `bots.cmd`, task `board.cmd` and `herdr-bots-launcher.ps1`.

## Configure `config.local.jsonc`

The caller reads `.herdr-bots/config.local.jsonc`; fresh setup writes:

```jsonc
{
  "$schema": "./runtime/schemas/config.schema.json",
  "defaults": { "launch": { "cli": "pi" } }
}
```

Use `bots config`, `bots config reviewer --json`, `bots config --role delivery/auditor`, or `bots config --edit` in a terminal. Saving an inherited definition creates a local replacement; named `launches.<name>` changes affect all references next launch. Launch fields: `cli`, `command` (no shell parsing), `args`, `provider`/`model`/`thinking`, `env` (strings hidden in previews and kept out of settings/arguments), `fallback` (inline or named after inheritance; unknown names/cycles fail). Relative commands/env resolve from the declaring file. Runtime passthrough after `--` allows continuation and ordinary args while rejecting managed trust/permission/sandbox/tool/model/context/session-isolation flags (`-c` is `--continue` on Pi/AGY, `--config` on Codex), NUL bytes and `--ephemeral` with continuation; static `launch.args` stays strict. Example bot environment:

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "bots": {
    "reviewer": { "launch": { "cli": "agy", "env": { "HTTP_PROXY": "http://127.0.0.1:7890", "HTTPS_PROXY": "http://127.0.0.1:7890", "NO_PROXY": "localhost,127.0.0.1,::1" }, "args": ["--no-server"] } }
  }
}
```

`extends` accepts one file or an ordered list (paths start at the declaring file, parents first, later definitions replace whole launches/bindings). Selection order: `--launch <name>` > `roles["team/role"].launch` > `bots["exact-ref"].launch` > `defaults.launch`; names match `^[a-z0-9][a-z0-9_-]*$`. `--launch` is exclusive with `--cli` and combines with `--fallback`/`--provider`/`--model`/`--thinking`; inspect `launch.name`, `launch.matchedBy`, `launch.sourceFile` and `cliCommand`.

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "launches": { "backup": { "cli": "codex" }, "deep": { "cli": "pi", "thinking": "high", "fallback": ["backup", { "cli": "pi" }] } },
  "bots": { "implementer": { "launch": "deep" }, "coordinator": { "launch": "deep" } }
}
```

`board web` and `board tui` start or reuse one [Board](board.md#start-configure-and-lifecycle). Set `board: { host, port, publicUrl, defaultWorkspace }`. Clients require `protocolMajor: 2` with `scoped-assets`; older servers prompt an upgrade and restart. Only `bots` installs globally. Check `board task handlers --json` and select `--handler` even for `router`.

Filter `skills` or `tools` under `defaults`, `bots[ref]` or `roles[team/role]`. Example `tools: { bot: true, repo: false }`. Inspect with `bots tools ls/show/run`. See [authoring](authoring-bots.md#skills-and-tools) for file locations and precedence. Top-level `peers` overrides `.herdr-bots/peers.jsonc`.

## Project trust

Review directories; caller local config sets `trustedRoots` and per-target `trust`:

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "trustedRoots": ["~/projects/example"],
  "bots": { "external:reader": { "trust": "never" } }
}
```

`inherit` requests trust inside trusted roots and keeps native behavior outside; `always` requests trust everywhere; `never` skips trust-gated resources and unsupported denials stop launch. Later root lists replace earlier (`[]` clears), matching symlinks and worktree location independent of `--repo`. Set `defaults.trust`, override by exact bot or [team role](teams.md#context-permissions-and-role-bindings) and inspect `cliCommand.trust`. Pi uses `--approve`/`--no-approve`; AGY grants one session for canonical cwd via `--settings.trustedWorkspaces` and rejects `never`; Codex marks cwd per launch without touching `~/.codex/config.toml`.

## Global command

Skip global install by default. The private, unpublished npm package exposes only `bin.bots` with no dependencies or install hooks. Check `npm prefix -g` before install or update; inspect `bin/bots*` and `lib/node_modules/herdr-bots` under that prefix (Windows: `bots*` and `node_modules/herdr-bots`) and PATH matches. npm may reject foreign launchers with `EEXIST` or replace a package directory or modified launcher. Back up conflicts outside the prefix with approval, resolve ownership first, and never use `--force`.

```sh
npm install -g --install-links ./.agents/skills/herdr-bots
bots --version
```

`--install-links` copies the package so moving the source is safe. npm `-g` leaves workspace selection unchanged. Offline, use `npm pack` in the Skill and install that archive globally. Remove with `npm uninstall -g herdr-bots`.

## Upgrades

1. Finish active sessions. For a JSON Board, [stop writers and the old service and back up first](board.md#sqlite-upgrade-and-recovery). With approval, replace the entire `.agents/skills/herdr-bots/` including both chunk directories and assets. Repeat the [global install](#global-command) if used.
2. Keep `.herdr-bots/`. Review changes to existing templates manually. For legacy memory migration, `setup --migrate` backs up and renames eligible files. Back up legacy `.herdr-bots/bin/bots` before retiring it.
3. Upgrade Board storage explicitly before resuming work: ordinary opens reject older databases, damaged files and unmigrated legacy JSON without writing. Stop writers and the old Board, back up `.herdr-bots/`, run `board migrate --dry-run --json`, check `sourceFingerprint`, `conflicts`, `orphans`, `skipped` and `estimatedChanges`, then run `board migrate --json` (optionally `--fingerprint <hash>`). A v3 rerun verifies and resumes archival. Keep the Node commands and leave live launchers alone. Restart the approved Board with the same settings, check `board status --json` and `protocolMajor: 2` with `scoped-assets`, reload the browser and start fresh sessions for new rules.
