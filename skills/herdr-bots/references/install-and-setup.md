# Installing & Setting Up `herdr-bots`

Step-by-step setup for a fresh machine or any number of independent repositories on the same host. `herdr-bots` keeps **zero global state** and puts everything inside each workspace's own `.herdr-bots/` directory (including a self-contained `.herdr-bots/.gitignore`).

## 1. Prerequisites

```sh
node -v        # >= 20.0.0 required
hc --version   # required for --bg managed subagent launches
```

Verify at least one coding CLI is installed and authenticated. Use `bots adapters` to list built-ins and workspace modules, or [add a new CLI](how-to-adapt-new-cli.md).

## 2. Use the Bundled `bots` CLI (Zero Project Install)

Copy the whole Skill directory to `.agents/skills/herdr-bots/` (or any path) so `package.json`, `scripts/adapters/`, `scripts/assets/`, `scripts/bots.mjs`, `references/` and `SKILL.md` stay together. There is **zero project install**: no project installer script, no project bin such as `.herdr-bots/bin/bots`, no project `npm install -D` or `npx` download path, and no Bash installer. From the project root run the packaged CLI directly with Node:

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs --version
node .agents/skills/herdr-bots/scripts/bots.mjs setup --with-console --with-coordinator
```

On Windows the same direct `node <skill-dir>\scripts\bots.mjs` form works in cmd and PowerShell; quote paths containing spaces. This repository's development checkout uses `node skills/herdr-bots/scripts/bots.mjs`; its root package `bin.bots` and `scripts.bots` point to that same built entry, so after a build `npm run bots -- <command>` and local `npx --offline --no --ignore-scripts bots <command>` (resolved from the root package bin on npm 11) run the identical CLI. Ordinary host projects still only copy the Skill and run direct Node — no project bin and no `npx` CLI download.

`setup` is idempotent and only initializes `<project>/.herdr-bots/` (see below). It never writes the host `package.json`, lockfile, `node_modules`, persistent `PATH`, project bin or any global directory, and it preserves existing bots, config, sessions and user files. Old project entries from earlier versions (for example `.herdr-bots/bin/bots` launchers or `.herdr-bots-install.json`) are not scanned or deleted by `setup`; migration is manual: inspect, back up and remove legacy project launchers/manifests when convenient, then use the direct Node command above.

### Optional global `bots` command via local npm package

Only install a global command when you want `bots` available outside a project. The Skill directory is also a private, dependency-free npm package (`skills/herdr-bots/package.json`: `name = herdr-bots`, `private: true`, `bin.bots = ./scripts/bots.mjs`, version synced with the product, no install hooks, no dependencies). Never publish it, never fetch a registry package, and never use `--force`.

Recommended offline local install (copies the Skill into npm's prefix so it survives source movement/deletion and uninstalls cleanly):

```sh
npm install -g --install-links /path/to/herdr-bots
npm uninstall -g herdr-bots
```

A plain `npm install -g /path/to/herdr-bots` without `--install-links` may create a symlink to the source directory: moving or deleting the source breaks the command, and `npm uninstall -g herdr-bots` can leave a dangling `bin/bots` symlink. If `--install-links` is unavailable in your npm, an offline copy is equivalent: run `npm pack` inside the Skill directory, install the resulting `.tgz` with `npm install -g ./herdr-bots-<version>.tgz`, and uninstall with `npm uninstall -g herdr-bots`. Rerunning `--install-links` from an updated Skill refreshes copied files even when the version is unchanged.

Safety preflight and conflict guidance before a global install:

```sh
prefix="$(npm prefix -g)"
ls -ld "$prefix/bin/bots" "$prefix/bin/bots.cmd" "$prefix/bin/bots.ps1" "$prefix/lib/node_modules/herdr-bots" 2>/dev/null || true
npm ls -g herdr-bots --depth=0
```

In PowerShell run `$prefix = npm prefix -g`, inspect `Get-Item "$prefix\bots","$prefix\bots.cmd","$prefix\bots.ps1","$prefix\node_modules\herdr-bots" -ErrorAction SilentlyContinue`, and check `npm ls -g herdr-bots --depth=0`. Then:

- Existing hand-written launchers, foreign symlinks or dangling bin symlinks at the target are protected on a fresh install: npm fails with `EEXIST` and leaves the launcher and any foreign package directory untouched (verified on npm 11 in isolated Unix tests and the Windows QA run, including partial Windows shim sets). Back up or move the reported file yourself before retrying; do not use `--force`.
- A foreign `node_modules/herdr-bots` directory (or `lib/node_modules/herdr-bots` on Unix) with no launcher conflict is replaced or deleted by npm, including its files (verified on npm 11 in Unix and Windows QA runs). Back up or move any non-npm/foreign directory before installing.
- Partial-conflict warning: on a reinstall/update of an existing npm-owned `herdr-bots` package, npm overwrites a launcher you replaced or hand-edited in the prefix bin directory without reporting `EEXIST` (verified on npm 11 in Unix and Windows QA runs). Before rerunning npm install, inspect existing `bots*` entries: if any is a regular file, hand-edited shim, or symlink not pointing into the `herdr-bots` package, back it up or move it first. Do not hand-edit npm-owned shims; if npm overwrites or leaves a partial entry during a failed conflict, restore your backup and remove only the conflicting `bots*`/`node_modules/herdr-bots` paths before retrying.
- Legacy global artifacts from earlier development builds (old self-built launcher/data paths such as `~/.local/bin/bots*`, `~/.local/share/herdr-bots/global`, `~/Library/Application Support/herdr-bots/global`, `~/AppData/Local/herdr-bots/global`) are not managed by this package. Inspect, back up and remove old entries so PATH has only one `bots`; migration is manual and existing workspaces, memory and Skill files are preserved.
- npm global installation scope only makes the command reachable. The `-g/--global` CLI flag selects the personal workspace `~/.herdr-bots/`; it is independent of npm's `-g` install scope.

Update by rerunning `npm install -g --install-links <updated Skill dir>` (or installing a new `.tgz`). Uninstall with `npm uninstall -g herdr-bots`; it removes the npm-owned launcher files and package copy (empty npm prefix directories may remain), leaving workspaces, memory, personal configs, the Skill source and PATH intact.

## 3. Initialize `.herdr-bots/` in Any Workspace (`bots setup`)

Every project repo, coordinator repo, or optional user-level directory (such as `~/.config/.herdr-bots`) uses the exact same `.herdr-bots/` layout:

```sh
# Optional built-in bots for conversation and project delivery
cd ~/projects/my-app
bots setup --with-console --with-coordinator

# Optional personal workspace under ~/.herdr-bots/ (explicit -g / --global)
bots setup -g --with-console --with-coordinator
bots ls -g
bots coord -g --resolve

# Optional: extract common routing/bots into ~/.config/.herdr-bots when sharing across repos
bots setup --home ~/.config/.herdr-bots
cd ~/projects/my-app
bots setup --with-coordinator --extends ~/.config/.herdr-bots/config.local.jsonc

# Configure local routes before launching
bots console --resolve --json
bots coord --resolve --json
bots console
```

In a project shell without the optional global command or an agent runtime shim, substitute `node .agents/skills/herdr-bots/scripts/bots.mjs` for `bots` in the examples below. Plain `bots` prints help. Plain `bots setup` installs neither bot. Use `bots setup --with-console` to add Console to a Coordinator workspace, or `bots setup --with-coordinator` to add Coordinator independently. Start one project directly with `bots coord` (alias `bots coordinator`). Both shortcuts use the current directory and accept `--bot <ref>`.

Setup skips existing bot directories. Compare custom instructions against the installed skill's `scripts/assets/templates/<name>/AGENTS.md` and merge selected changes manually. Each bot keeps its own local memory. Pi uses separate `runtime/sessions/console/` and `runtime/sessions/coordinator/` directories. Setup leaves history in place. Start a new session to load updated launch options and instructions.

What `bots setup` creates strictly inside `<home>/.herdr-bots/`:
1. `.herdr-bots/.gitignore` ignoring `routing.jsonc`, `bin/`, `runtime/`, `bots.local/`, `teams.local/`, `*.local.*` (plus `repos/` when `--ignore-repos` is passed)—host repo root `.gitignore` stays untouched.
2. `.herdr-bots/bots/` and `.herdr-bots/runtime/`.
3. A shared `config.example.jsonc` template and a Git-ignored `config.local.jsonc` that extends it on new installs. Use `--extends <configPath>` during initial setup to select a different parent. Existing files are preserved.
4. Offline JSON schemas in `.herdr-bots/runtime/schemas/`, refreshed on each setup. Generated configs, bot manifests and team manifests include relative `$schema` links. See [IDE completion](authoring-bots.md#ide-completion).

### Optional repository scripts

The model guiding setup performs this check in the conversation. `bots setup` stays non-interactive, keeps its JSON output independent of script discovery and never runs package scripts or edits the host manifest.

1. Inspect the target workspace root, including when using `--home`. Read the root `package.json` and its `scripts` object. Respect any other established task runner. If there is no usable script mechanism, skip this step without asking or creating a manifest.
2. Identify the package manager from `packageManager`, repository instructions and lockfiles. Match `package-lock.json` or `npm-shrinkwrap.json` to npm, `pnpm-lock.yaml` to pnpm, `yarn.lock` to Yarn and `bun.lock` or `bun.lockb` to Bun. Resolve contradictory signals from documented repository practice before recommending a command.
3. Inspect existing commands and any pre/post hooks as text. Reuse an equivalent entry under any name, including a wrapper that forwards arguments to the CLI. Give its actual startup and preview commands. For example, a forwarding npm script named `agents` uses `npm run agents -- console`. A script named `chat` already launching Console uses `npm run chat` and `npm run chat -- --resolve`. Leave both unchanged. Never run a script to discover what it does.
4. If the project supports scripts and lacks an equivalent entry, show the target file and exact proposed addition. For example, offer `"bots": "node .agents/skills/herdr-bots/scripts/bots.mjs"` under root `package.json` → `scripts` (direct Node packaged Skill, no project install or `node_modules`). Protect existing names and hooks. If `bots` is taken, propose an unused name such as `herdr-bots` and substitute it in the usage examples.
5. Show the matching launch and preview commands below. Ask “Would you like me to add this script to package.json?” Wait for explicit consent to that change. Setup authorization alone, silence or a decline leaves the file unchanged. After approval recheck for conflicts, edit only that entry, preserve formatting and verify by reading the diff. Leave execution of user scripts to a separate request.

| Forwarding script named `bots` | Start Console | Preview |
| --- | --- | --- |
| npm | `npm run bots -- console` | `npm run bots -- console --resolve` |
| pnpm | `pnpm run bots console` | `pnpm run bots console --resolve` |
| Yarn | `yarn run bots console` | `yarn run bots console --resolve` |
| Bun | `bun run bots console` | `bun run bots console --resolve` |

Use `coord` in place of `console` for a forwarding script targeting Coordinator.

### Workspace Resolution and the Personal Workspace

The executable entry, the personal workspace and project workspaces are separate concepts:

- **Project workspace**: `<project>/.herdr-bots/`, initialized with `bots setup`; discovered from the nearest ancestor of `cwd`.
- **Personal workspace**: `~/.herdr-bots/`, selected explicitly with `-g` / `--global` on every home-capable command (`setup`, `ls`, `peers`, `adapters`, `doctor`, `init`, `repo`, `memory`, `doc`, `resolve`, `run`, `console`, `coord` and `team` subcommands). It owns independent config, bots, teams, memory, sessions and repo memory.
- **Global executable entry**: an optional local private npm package installed with `npm install -g --install-links <local Skill directory>` and removed with `npm uninstall -g herdr-bots`; npm global installation scope does not choose a workspace by itself.

`bots` resolves the active workspace strictly in this order:
1. Explicit `--home <dir>` or `-g/--global` (mutually exclusive; `-g/--global` selects `~/.herdr-bots/`; `--home` also accepts paths ending in `.herdr-bots`, e.g. `--home ~/.config/.herdr-bots`)
2. Process-scoped `$HERDR_BOTS_HOME` environment variable
3. Nearest ancestor of current `cwd` containing `.herdr-bots/` — the personal workspace at `~/.herdr-bots/` is skipped for ordinary projects and selected implicitly only when `cwd` is already inside `~/.herdr-bots/`

Explicit selection overrides `$HERDR_BOTS_HOME`. `bots run <bot> -g` and `bots resolve <bot> -g` default to the caller’s cwd; `--cwd <dir>` overrides it. Projects under the home directory keep their own workspace, cwd skills and repo memory and do not inherit `~/.herdr-bots/` implicitly. Shared-bot writes in the personal workspace are restricted to a `cwd` inside `~/.herdr-bots/` (not the entire home directory); private `--local` bots and `bots memory` remain available from other workspaces. Preview commands stay read-only.

`bots run`, `bots console` and `bots coord` put the caller’s `.herdr-bots/runtime/bin/bots` (the internal `runtime/bin/bots` shim directory) first on the child’s `PATH` and set `HERDR_BOTS_HOME`. The runtime shim uses the same Node executable and CLI entrypoint even in external repositories, worktrees and `hc run --bg` terminals; on Windows it creates `bots` (Git Bash/POSIX), a code-page-independent `bots.cmd` and its internal ASCII helper `herdr-bots-launcher.ps1`, preserving console state, arguments, cwd and exit codes. This works with direct Node invocation too and requires no project or global install. `bots resolve`, `bots console --resolve` and `bots coord --resolve` leave the shim untouched.

## 4. Configure `config.local.jsonc`

Edit `.herdr-bots/config.local.jsonc` in the caller workspace. Both built-ins use `routes.architecture` by default. Set `bots.console.route` and `bots.coordinator.route` independently in this ignored file. A workspace with only a Coordinator override needs a route for Console too. This example keeps shared routes, selects a local model for the work task type, and configures the reviewer's model and skills together.

```jsonc
{
  "$schema": "./runtime/schemas/config.schema.json",
  "extends": "./config.example.jsonc",
  "routes": { "work": { "cli": "pi", "model": "coding-model" } },
  "defaults": { "skills": { "cwd": false } },
  "bots": {
    "reviewer": {
      "route": { "cli": "pi", "thinking": "high", "fallback": [{ "cli": "codex" }] },
      "skills": { "cwd": ["code-review"] }
    }
  }
}
```

- `extends` accepts a path or an ordered list of paths relative to the declaring file. Parents contribute routes, defaults and bot overrides. To share only routes, reference a file containing only routing entries. Later files win, with the local file last.
- Each route replaces the previous binding including its fallback list. The CLI uses an exact bot reference first, then the bot name, then its task type. Explicit launch flags take precedence.
- [Context and skills](authoring-bots.md#local-context-and-skill-filters) merge by scope within defaults and within each bot. A bot override takes precedence over every default. Lists replace earlier lists.
- `bots resolve <bot-ref> --json` shows the caller's file order in `config.chain`, effective selections in `config.context` and `config.skills`, and the origin of file overrides in `config.sources`. `route.matchedBy` and `route.routingFile` identify the selected binding. A fully explicit CLI and model have no route file.

### Project trust

Use the caller's ignored `.herdr-bots/config.local.jsonc` to choose where a launch may load project resources. Trust can enable executable extensions, package installation and project MCP servers. Review a directory and its descendants before adding it.

```jsonc
{
  "extends": "./config.example.jsonc",
  "trustedRoots": ["~/projects/example"],
  "defaults": { "trust": "inherit" },
  "bots": { "external:reader": { "trust": "never" } }
}
```

- `inherit` (default) requests one-launch trust when the real working directory equals or is below a listed root. Else it keeps the CLI's native decision. An empty list clears inherited roots. Paths are absolute, home-relative or relative to the declaring config file. Later lists replace earlier ones. Missing directories grant nothing. Symlinks resolve before comparison. A worktree is evaluated at its actual location, independently of the Git main checkout, `--repo` and peer routing.
- `always` trusts **every** working directory for that launch, including paths outside the roots. `never` skips trust-gated project resources for that launch. The last applicable setting wins in order of defaults, exact bot reference, then team role. Explicitly supplied skill paths and native instructions are separate controls.
- Pi uses `--approve` or `--no-approve`, which override saved Pi decisions for this process. The runner leaves global settings and trust records untouched. Other built-ins preserve native trust and warn on requested grants. Unsupported `never` fails before launch. All modes preserve tool approval and sandbox settings.
- Run `bots doctor` for roots and adapter compatibility. Use `bots resolve <bot-ref> --cwd <dir> --json` to see `config.sources` and `cliCommand.trust` (requested policy, matched root, support, effective flag policy and any warning). `inherit` in the effective field means the runner supplies no trust flag. Native decisions may still prompt. See [asynchronous handoff](teams.md#asynchronous-handoff) for recovery.

### Upgrade an existing workspace

Run `bots doctor` to identify legacy settings. While the local file contains only filters, the runner reads `routing.jsonc` alongside it. Defining `extends`, `routes` or a bot route in the local file selects unified routing and disables automatic loading of the sibling `routing.jsonc`. If both contain routes, check the reported conflict and explicitly include the desired parent or copy the desired routes into the local file.

```sh
bots setup --migrate
bots doctor
bots coord --resolve --json
```

Migration combines the active legacy file and local settings. It retains routing inheritance, moves flat bot bindings under `bots.<name>.route`, and places old root filters under `defaults`. Existing local settings are copied to the reported backup path in `runtime/` before the atomic replacement. Comments remain in the originals. The old routing file stays in place for workspaces that extend it. Repeating migration on an upgraded workspace leaves its configuration intact.

Inspect available local models via `pi --list-models [query]`, `agy models`, or `pi auth check --provider <p>`.

Bot-local instructions use AGENTS.local.md. When only memory.local.md exists, injection and default `bots memory` operations use that file. `bots setup --migrate` backs up each legacy file under runtime/ before moving it in both bots/ and bots.local/. When both exist, the new file takes precedence and migration preserves both. Restart affected sessions after a path change so their launch arguments reference the new file.

## 5. Verify End-to-End

```sh
bots adapters
bots doctor
bots ls
```

**Done when**: `bots doctor` exits `0` and `bots resolve <bot>` outputs the expected `home`, `route`, `prompts`, `skills`, and `command`.
