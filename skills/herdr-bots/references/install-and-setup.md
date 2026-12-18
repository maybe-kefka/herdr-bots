# Installing & Setting Up `herdr-bots`

Step-by-step setup for a fresh machine or any number of independent repositories on the same host. `herdr-bots` keeps **zero global state** and puts everything inside each workspace's own `.herdr-bots/` directory (including a self-contained `.herdr-bots/.gitignore`).

## 1. Prerequisites

```sh
node -v        # >= 20.0.0 required
hc --version   # required for --bg managed subagent launches
```

Verify at least one coding CLI is installed and authenticated. Use `bots adapters` to list built-ins and workspace modules, or [add a new CLI](how-to-adapt-new-cli.md).

## 2. Install the Bundled `bots` CLI (Zero Dependencies, Offline)

Copy the whole skill to `.agents/skills/herdr-bots/` so `scripts/adapters/`, `scripts/assets/`, `scripts/install.sh`, `scripts/install.mjs` and `scripts/bots.mjs` stay together. From the project root, run

```sh
bash .agents/skills/herdr-bots/scripts/install.sh
./.herdr-bots/bin/bots --version
# Alternatively, skip the installer entirely
node .agents/skills/herdr-bots/scripts/bots.mjs --version
```

The Bash entry delegates to the same zero-dependency Node installer (`scripts/install.mjs`). On Windows use `node .agents\skills\herdr-bots\scripts\install.mjs`. The installer chooses scope from the Skill location unless you pass options:

- A project skill creates `<project>/.herdr-bots/bin/bots` as a link to the Skill bundle (Unix; Windows creates `bots`, `bots.cmd` and the internal helper `herdr-bots-launcher.ps1` in the same directory pointing to the same CLI) and records managed launchers with hashes in `<bin-dir>/.herdr-bots-install.json`. It adds `bin/` to the workspace ignore file. Use `--home <project>` to select another project. Logical paths are preserved, so a Skill symlinked into `.agents/skills/herdr-bots/` stays project-local. Links to a different Skill copy are protected as foreign; reruns with the same or moved/updated Skill path refresh silently via the project manifest. Older unmanifested project launchers are recognized only when they link to the current Skill bundle or match the current generated launcher content; other launchers are protected as foreign.
- A user skill under `~/.agents/skills/`, `~/.claude/skills/`, `~/.gemini/skills/`, `~/.codex/skills/` or `~/.pi/agent/skills/` defaults to the global executable entry. Pass `-g` / `--global` to opt into it from a project Skill.
- Global installation copies the bundled CLI, adapters, assets and references into a dedicated user directory (`~/.local/share/herdr-bots/global` on Linux, `~/Library/Application Support/herdr-bots/global` on macOS, `~/AppData/Local/herdr-bots/global` on Windows) and writes `manifest.json` with the source Skill path and managed file hashes. It creates one launcher `bots` on Unix, or `bots`, `bots.cmd` and the internal ASCII helper `herdr-bots-launcher.ps1` in the same directory on Windows (the extensionless `bots` is a POSIX shell shim for Git Bash; `bots.cmd` serves cmd/PowerShell), all pointing to the same copied CLI. `bots.cmd` is code-page independent: it calls the ASCII helper via `%~dp0`, which resolves the real Unicode Node/CLI paths out of band and launches Node with the exact raw arguments, cwd, environment and exit code without changing the console code page or persistent shell state. Because the PowerShell call and `exit /b` share the final parsed batch line, a successful self-deleting `bots uninstall -g` exits `0` without a missing-batch-file error; failures return their real nonzero code. The default launcher directory is `${HERDR_BOTS_BIN_DIR:-$HOME/.local/bin}`; `--bin-dir <dir>` overrides it. The installed entry keeps working after the temporary source Skill is removed or moved. Launchers pin the Node executable used at install time; after switching or removing that Node version, rerun the installer to refresh them. Existing launcher and copied-asset directories may be symlinks to real directories; the installer follows them without replacing the links.
- Re-run the installer from an updated Skill to update the copied files. The output prints the source Skill path, installed asset directory and exact executable update/uninstall `node` commands, always including `--bin-dir` (quoted when paths need it) so paths with spaces and custom destinations work directly. On Windows the output prints six labeled lines: `Update (cmd)`, `Uninstall (cmd)`, `Update (.cmd file)`, `Uninstall (.cmd file)`, `Update (PowerShell)` and `Uninstall (PowerShell)`. The interactive cmd form is an ASCII encoded PowerShell command so defined environment variables such as `pair` cannot expand `%pair%` in the path; the PowerShell form single-quotes paths; the `.cmd` form uses `%%` for literal percent signs and double-quoted paths, and that `%%` rule applies only inside `.cmd` files. Save a `.cmd` file containing non-ASCII paths in cmd's active code page. Existing managed entries and copied files are verified before replacement; manifest-owned launchers update across Node or Skill path changes, while foreign or modified targets cause a conflict with no partial changes and a backup-or-move instruction.
- Install, update and uninstall validate ownership before touching files, then apply changes transactionally: if a write, deletion or post-write verification fails, prior launchers, managed files, manifest and source bundle mode are restored so an existing install remains usable and can be retried after the filesystem error is resolved. Filesystem-wide failures that also prevent restoration are reported as rollback errors; resolve the underlying permission/disk issue and retry.
- Uninstall with `bots uninstall -g` (alias `--global`, optional `--bin-dir`) or `install.sh --uninstall --global` (Node: `install.mjs --uninstall --global`). When scope is omitted the installer derives it from the Skill location or an existing manifest record for the selected bin directory. Uninstall removes only manifest-verified unmodified launchers and dedicated CLI assets. It protects foreign same-name files, modified targets, personal/project workspaces, memory, the Skill source and PATH; conflicting or modified files cause a refusal with no deletion, while missing targets still clean up cleanly. As an explicit compatibility exception, known older global official symlinks pointing at `herdr-bots/.../scripts/bots.mjs` are migrated on install and removed safely on uninstall without touching the Skill target; in project scope, links to another Skill copy are protected as foreign. For hand-written `bots` + `bots.cmd` pairs or partial conflicts, inspect the reported paths, back them up or move them, then rerun. Use only the official installer/entry points; do not hand-write launchers on unsupported platforms.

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

Plain `bots` prints help. Plain `bots setup` installs neither bot. Use `bots setup --with-console` to add Console to a Coordinator workspace, or `bots setup --with-coordinator` to add Coordinator independently. Start one project directly with `bots coord` (alias `bots coordinator`). Both shortcuts use the current directory and accept `--bot <ref>`.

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
4. If the project supports scripts and lacks an equivalent entry, show the target file and exact proposed addition. For example, offer `"bots": "./.herdr-bots/bin/bots"` under root `package.json` → `scripts` when the project link exists. For a direct Node install, use the actual repository-relative CLI path. Protect existing names and hooks. If `bots` is taken, propose an unused name such as `herdr-bots` and substitute it in the usage examples.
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
- **Global executable entry**: the optional user command installed by the official installer; it does not choose a workspace by itself.

`bots` resolves the active workspace strictly in this order:
1. Explicit `--home <dir>` or `-g/--global` (mutually exclusive; `-g/--global` selects `~/.herdr-bots/`; `--home` also accepts paths ending in `.herdr-bots`, e.g. `--home ~/.config/.herdr-bots`)
2. Process-scoped `$HERDR_BOTS_HOME` environment variable
3. Nearest ancestor of current `cwd` containing `.herdr-bots/` — the personal workspace at `~/.herdr-bots/` is skipped for ordinary projects and selected implicitly only when `cwd` is already inside `~/.herdr-bots/`

Explicit selection overrides `$HERDR_BOTS_HOME`. `bots run <bot> -g` and `bots resolve <bot> -g` default to the caller’s cwd; `--cwd <dir>` overrides it. Projects under the home directory keep their own workspace, cwd skills and repo memory and do not inherit `~/.herdr-bots/` implicitly. Shared-bot writes in the personal workspace are restricted to a `cwd` inside `~/.herdr-bots/` (not the entire home directory); private `--local` bots and `bots memory` remain available from other workspaces. Preview commands stay read-only.

`bots run`, `bots console` and `bots coord` put the caller’s `.herdr-bots/runtime/bin/` first on the child’s `PATH` and set `HERDR_BOTS_HOME`. The `bots` shim uses the same Node executable and CLI entrypoint even in external repositories, worktrees and `hc run --bg` terminals. On Windows the runtime shim uses the same `bots`, code-page-independent `bots.cmd` and helper trio as the installed launchers. This works with direct Node invocation too. `bots resolve`, `bots console --resolve` and `bots coord --resolve` leave the shim untouched.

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
