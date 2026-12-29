# Set up herdr-bots

Need Node.js 22.19+, herdr-core (`hc`) and an authenticated coding CLI (Pi default). Review `.herdr-bots/adapters/` before diagnostics/previews: Node executes adapter code with your permissions.

## Zero project install and workspace

Copy the complete Skill to `.agents/skills/herdr-bots/` and run from the project root:

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-coordinator --with-implementer
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-supervisor --with-router --with-inspector
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve implementer --home . --cwd . --json
node .agents/skills/herdr-bots/scripts/bots.mjs run implementer --home . --cwd .
```

Check `doctor` exits 0 and preview shows intended `home`, `cwd`, `launch.matchedBy=defaults`, mode and trust. Template flags: `--with-router` (ro `spawn=false` routing Handler), `--with-supervisor` (resident Handler, `spawn="self"`, `software-dev`/`code-review`/`release`), `--with-coordinator` (`spawn="self"`), `--with-implementer` (`spawn=false`), `--with-inspector` (ro `spawn=false`). Development checkout uses `node skills/herdr-bots/scripts/bots.mjs`; after build `npm run bots -- run implementer --cwd .`.

Setup options: template flags add independently; `--extends <path>` sets the initial parent; `--ignore-repos` ignores `repos/`; `--migrate` backs up/renames legacy memory. Reruns refresh schemas and `runtime/types/tool.d.ts`, preserve bots/settings/sessions and write only inside `.herdr-bots/` (host manifests, lockfiles, `node_modules`, root `.gitignore`, persistent `PATH` untouched). For manual migration back up legacy `.herdr-bots/bin/bots` and old launchers before retiring.

**Workspace selection:** `--home <dir>` or `-g/--global` (mutually exclusive; personal workspace `~/.herdr-bots/`), else `$HERDR_BOTS_HOME`, else nearest ancestor `.herdr-bots/`; ordinary projects skip the personal workspace (skipped). Shared-bot writes require a cwd inside the owning repository; npm `-g` scope never selects a workspace. **Execution directory:** `--cwd` selects work; single-bot launches, non-session `skills`/`tools`, teams/child roles and `-g` default to the caller’s cwd, and explicit `--cwd <dir>` overrides it. Launches prepend `.herdr-bots/runtime/bin/bots` to `PATH` and set `HERDR_BOTS_HOME`; linked worktrees with another checkout use `runtime/bin-alt/<hash>/`. Windows provides `bots`, code-page-independent `bots.cmd` and `herdr-bots-launcher.ps1`. Previews leave the shim untouched.

## Configure `config.local.jsonc`

The caller reads `.herdr-bots/config.local.jsonc`; fresh setup writes:

```jsonc
{
  "$schema": "./runtime/schemas/config.schema.json",
  "defaults": { "launch": { "cli": "pi" } }
}
```

Use `bots config`, `bots config reviewer --json`, `bots config --role delivery/auditor`, or `bots config --edit` in a terminal. Saving an inherited definition creates a local replacement; named `launches.<name>` changes affect all references next launch. Launch fields: `cli`, `command` (no shell parsing), `args`, `provider`/`model`/`thinking`, `env` (string values, hidden in previews, kept out of settings/arguments), `fallback` (inline or named, resolved after inheritance; unknown names/cycles fail). Relative commands/env resolve from the declaring file. Runtime passthrough after `--` allows continuation and ordinary args while rejecting managed trust/permission/sandbox/tool/model/context/session-isolation flags (`-c` is `--continue` on Pi/AGY, `--config` on Codex), NUL bytes and `--ephemeral` with continuation; static `launch.args` stays strict. Example bot environment:

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "bots": {
    "reviewer": { "launch": { "cli": "agy", "env": { "HTTP_PROXY": "http://127.0.0.1:7890", "HTTPS_PROXY": "http://127.0.0.1:7890", "NO_PROXY": "localhost,127.0.0.1,::1" }, "args": ["--no-server"] } }
  }
}
```

`extends` accepts one file or ordered list (paths start at the declaring file, parents first, later definitions replace whole launches/bindings). Selection order: `--launch <name>` > `roles["team/role"].launch` > `bots["exact-ref"].launch` > `defaults.launch`; names match `^[a-z0-9][a-z0-9_-]*$`. `--launch` is exclusive with `--cli` and combines with `--fallback`/`--provider`/`--model`/`--thinking`. Inspect `launch.name`, `launch.matchedBy`, `launch.sourceFile` and `cliCommand`.

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "launches": { "backup": { "cli": "codex" }, "deep": { "cli": "pi", "thinking": "high", "fallback": ["backup", { "cli": "pi" }] } },
  "bots": { "implementer": { "launch": "deep" }, "coordinator": { "launch": "deep" } }
}
```

**Board/tasks/skills/tools/peers:** top-level `board: { host, port, publicUrl, defaultWorkspace }` configures the auto-enabled board (`--no-board`, `"board": false`, `--board`; `bots board web`/`bots board tui` reuse the same service; see [board](board.md)); `defaultWorkspace` starts as the host workspace and lends Handlers to other workspaces. Filter scopes in `defaults.skills`/`bots[ref].skills`/`roles[team/role].skills`; tool filters use `tools: { bot?: boolean | string[]; repo?: boolean | string[] }`; extra bot paths in `bot.jsonc` `tools`, role tools auto-discovered in `roles/<role>/tools/` or legacy relative `team.jsonc` `roles.<role>.tools` paths. Context subjects (`repo`, `bot`, `team`, `role`) share `AGENTS.md`/`AGENTS.local.md`/`skills/`/`tools/`; tools resolve `repo < bot < team < role`, same-layer `*.local.*` overrides and duplicate conflicts fail, final `ro` hides `rw`, and `cwd/tools` is never scanned. Offline types live at `runtime/types/tool.d.ts`; inspect with `bots tools ls/show/run`, `bots skills ls/read`, `bots resolve --json`, `bots doctor` ([details](authoring-bots.md#skills-and-tools)). `bots exec [--wait] -- <cmd...>` manages slow background commands with logs under `runtime/jobs/`, one `[JOB]` notice and `ls`/`log`/`stop`. `bots task handlers --json` lists all registered workspaces, default first. Creation requires `--handler` even for `router`. Top-level `peers` overrides `.herdr-bots/peers.jsonc`.

## Project trust

Review directories first; caller local config sets `trustedRoots` and per-target `trust`:

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "trustedRoots": ["~/projects/example"],
  "bots": { "external:reader": { "trust": "never" } }
}
```

`inherit` requests trust inside trusted roots and keeps native behavior outside; `always` requests trust everywhere; `never` skips trust-gated resources and unsupported denials stop launch. Later root lists replace earlier (`[]` clears); matching follows symlinks and worktree location independent of `--repo`. Set `defaults.trust`, override by exact bot or [team role](teams.md#context-permissions-and-role-bindings), inspect `cliCommand.trust`. Pi uses `--approve`/`--no-approve`; AGY grants one session for canonical cwd via `--settings.trustedWorkspaces` and rejects `never`; Codex marks cwd per launch without touching `~/.codex/config.toml`.

## Verify, scripts and optional global command

Run `bots doctor` and preview the intended command (previews can succeed when a binary is missing); check `cliCommand.context.missingSkillPaths` and `cli:<name>`. **Repository scripts:** guided setup reads `package.json` `scripts`, hooks, `packageManager` and lockfiles as text; the CLI never runs scripts or edits the host manifest. Reuse an equivalent entry or propose an unused name and get **explicit consent** before editing. Add `"bots": "node .agents/skills/herdr-bots/scripts/bots.mjs"` then use `npm run bots -- run implementer --cwd .`; template flags add bots without touching host scripts. Other managers: `pnpm run bots run implementer --cwd .`, `yarn run bots run implementer --cwd .`, `bun run bots run implementer --cwd .`.

**Optional global command.** The Skill is a private unpublished zero-dependency package with no install hooks. Before install/update run `npm prefix -g` and inspect `bin/bots*` plus `node_modules/herdr-bots`; back up conflicts and never use `--force`. npm 11: hand-written launchers or foreign symlinks trigger `EEXIST`; lone foreign package dirs may be replaced/deleted; updates can overwrite edited npm-owned launchers. Restore from backup after partial failure.

```sh
npm install -g --install-links ./.agents/skills/herdr-bots
bots --version
```

`--install-links` copies the package (source can move/delete; uninstall stays clean); plain directory installs may symlink and leave a dangling bin link. Offline: `npm pack` and install the `.tgz`. Remove with `npm uninstall -g herdr-bots`.