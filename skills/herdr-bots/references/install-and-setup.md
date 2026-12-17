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
bots setup --with-coordinator --extends ~/.config/.herdr-bots/routing.jsonc

# Quick-launch the root coordinator in the current repository:
bots coord
```

What `bots setup` creates strictly inside `<home>/.herdr-bots/`:
1. `.herdr-bots/.gitignore` ignoring `routing.jsonc`, `bin/`, `runtime/`, `bots.local/`, `*.local.*` (plus `repos/` when `--ignore-repos` is passed)—host repo root `.gitignore` stays untouched.
2. `.herdr-bots/bots/` and `.herdr-bots/runtime/`.
3. `.herdr-bots/routing.example.jsonc` (tracked template) and `.herdr-bots/routing.jsonc` (only if absent—never overwrites existing local config).

### Workspace Resolution (Zero Global State)

`bots` resolves the active workspace strictly in this order:
1. `--home <dir>` CLI flag (accepts paths ending in `.herdr-bots`, e.g. `--home ~/.config/.herdr-bots`)
2. Process-scoped `$HERDR_BOTS_HOME` environment variable
3. Nearest ancestor of current `cwd` containing `.herdr-bots/`

`bots run` and `bots coord` put the caller’s `.herdr-bots/runtime/bin/` first on the child’s `PATH` and set `HERDR_BOTS_HOME`. The `bots` shim uses the same Node executable and CLI entrypoint even in external repositories, worktrees and `hc run --bg` terminals. This works with direct Node invocation too. `bots resolve` and `bots coord --resolve` leave the shim untouched.

## 4. Configure `routing.jsonc`

Edit `.herdr-bots/routing.jsonc` (or point `"extends"` to a shared local `routing.jsonc` and override only specific keys):

```jsonc
{
  "extends": "../../coordinator-home/.herdr-bots/routing.jsonc",
  "routes": {
    // Optional per-repo override
  }
}
```

Inspect available local models via `pi --list-models [query]`, `agy models`, or `pi auth check --provider <p>`.

## 5. Verify End-to-End

```sh
bots adapters
bots doctor
bots ls
```

**Done when**: `bots doctor` exits `0` and `bots resolve <bot>` outputs the expected `home`, `route`, `prompts`, `skills`, and `command`.
