# Installing & Setting Up `herdr-bots`

Step-by-step setup for a fresh machine or any number of independent repositories on the same host. `herdr-bots` keeps **zero global state** and puts everything inside each workspace's own `.herdr-bots/` directory (including a self-contained `.herdr-bots/.gitignore`).

## 1. Prerequisites

```sh
node -v        # >= 20.0.0 required
hc --version   # required for --bg managed subagent launches
```

Verify at least one coding CLI is installed and authenticated. Use `bots adapters` to list built-ins and workspace modules, or [add a new CLI](how-to-adapt-new-cli.md).

## 2. Install the Bundled `bots` CLI (Zero Dependencies, Offline)

Copy the whole skill to `.agents/skills/herdr-bots/` so `scripts/adapters/` and `scripts/assets/` stay beside `scripts/bots.mjs`. From the project root, run

```sh
bash .agents/skills/herdr-bots/scripts/install.sh
./.herdr-bots/bin/bots --version
# Alternatively, skip the installer entirely
node .agents/skills/herdr-bots/scripts/bots.mjs --version
```

For the examples below, replace `bots` with the project link or Node command above. The installer chooses the destination from the skill location.

- A project skill creates `<project>/.herdr-bots/bin/bots` and adds `bin/` to the workspace ignore file. Use `--home <project>` to select a different project.
- A user skill under `~/.agents/skills/`, `~/.claude/skills/`, `~/.gemini/skills/`, `~/.codex/skills/` or `~/.pi/agent/skills/` defaults to `~/.local/bin/bots`. Pass `--global` to opt into this scope from a project. Set `HERDR_BOTS_BIN_DIR` to change the global destination.
- `--bin-dir <dir>` overrides either destination. Use the full path if the directory is outside your shell’s `PATH`.

## 3. Initialize `.herdr-bots/` in Any Workspace (`bots setup`)

Every project repo, coordinator repo, or optional user-level directory (such as `~/.config/.herdr-bots`) uses the exact same `.herdr-bots/` layout:

```sh
# Standard project repository with built-in root coordinator bot (mode=rw, spawn=allowed)
cd ~/projects/my-app
bots setup --with-coordinator

# Optional: extract common routing/bots into ~/.config/.herdr-bots when sharing across repos
bots setup --home ~/.config/.herdr-bots
cd ~/projects/my-app
bots setup --with-coordinator --extends ~/.config/.herdr-bots/config.local.jsonc

# Quick-launch the root coordinator in the current repository:
bots coord
```

What `bots setup` creates strictly inside `<home>/.herdr-bots/`:
1. `.herdr-bots/.gitignore` ignoring `routing.jsonc`, `bin/`, `runtime/`, `bots.local/`, `teams.local/`, `*.local.*` (plus `repos/` when `--ignore-repos` is passed)—host repo root `.gitignore` stays untouched.
2. `.herdr-bots/bots/` and `.herdr-bots/runtime/`.
3. A shared `config.example.jsonc` template and a Git-ignored `config.local.jsonc` that extends it on new installs. Use `--extends <configPath>` during initial setup to select a different parent. Existing files are preserved.
4. Offline JSON schemas in `.herdr-bots/runtime/schemas/`, refreshed on each setup. Generated configs, bot manifests and team manifests include relative `$schema` links. See [IDE completion](authoring-bots.md#ide-completion).

### Workspace Resolution (Zero Global State)

`bots` resolves the active workspace strictly in this order:
1. `--home <dir>` CLI flag (accepts paths ending in `.herdr-bots`, e.g. `--home ~/.config/.herdr-bots`)
2. Process-scoped `$HERDR_BOTS_HOME` environment variable
3. Nearest ancestor of current `cwd` containing `.herdr-bots/`

`bots run` and `bots coord` put the caller’s `.herdr-bots/runtime/bin/` first on the child’s `PATH` and set `HERDR_BOTS_HOME`. The `bots` shim uses the same Node executable and CLI entrypoint even in external repositories, worktrees and `hc run --bg` terminals. This works with direct Node invocation too. `bots resolve` and `bots coord --resolve` leave the shim untouched.

## 4. Configure `config.local.jsonc`

Edit `.herdr-bots/config.local.jsonc` in the caller workspace. This example keeps shared routes, selects a local model for the work task type, and configures the reviewer's model and skills together.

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
