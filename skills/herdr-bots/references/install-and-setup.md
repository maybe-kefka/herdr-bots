# Set up herdr-bots

Start here for a new project. For an existing workspace, jump to [workspace selection](#choose-a-workspace), [launch settings](#4-configure-configlocaljsonc), [project trust](#project-trust) or [diagnostics](#5-verify-the-launch). A [global command](#optional-global-command) is optional.

## 1. Check prerequisites

Use Node.js 22.19 or later, herdr-core (`hc`) for background sessions, and an authenticated coding CLI. The default launch uses Pi's configured default model. For a different CLI, [set the default launch](#4-configure-configlocaljsonc) before running `doctor`.

```sh
node --version
hc --version
```

Review existing `.herdr-bots/adapters/` before diagnostics or previews. Node imports workspace modules with your permissions. [Adapter discovery](how-to-adapt-new-cli.md#choose-the-module-location) explains which files win.

## 2. Copy the Skill

For zero project install, copy the entire Skill directory to `.agents/skills/herdr-bots/`. Keep `SKILL.md`, `references/`, `package.json` and `scripts/` together. From the project root, check the entry point.

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs --version
```

The same command works in PowerShell and cmd. Quote paths with spaces. In the herdr-bots development checkout use `node skills/herdr-bots/scripts/bots.mjs`. After a build, `npm run bots -- <command>` and local `npx --offline --no --ignore-scripts bots <command>` use that checkout's packaged entry.

## 3. Initialize the project

```sh
node .agents/skills/herdr-bots/scripts/bots.mjs setup --home . --with-console --with-coordinator
node .agents/skills/herdr-bots/scripts/bots.mjs doctor --home .
node .agents/skills/herdr-bots/scripts/bots.mjs resolve console --home . --cwd . --json
```

Expect `doctor` to exit 0. Confirm that `home` and `cwd` name this project and that `launch.matchedBy` is `defaults` on a fresh setup. Start an ongoing conversation with `node .agents/skills/herdr-bots/scripts/bots.mjs run console --home . --cwd .`. Substitute `coordinator` for `console` to work on one project.

In the remaining examples, `bots` means the Node command above. Launched agents can use `bots` directly. Keep `--home .` on commands targeting this project if your shell inherited another workspace.

| Setup option | Effect |
| --- | --- |
| No template flags | Initialize the workspace. Use `--with-console` and `--with-coordinator` independently or together to add missing bots. |
| `--extends <configPath>` | Set the parent when creating `config.local.jsonc`. Use an absolute path or a path relative to the new config file. |
| `--ignore-repos` | Add `repos/` to `.herdr-bots/.gitignore`. Useful when repository memory is private. |
| `--migrate` | Back up and rename eligible [bot memory files](authoring-bots.md#save-memory). |

Rerunning setup refreshes [offline schemas](authoring-bots.md#ide-completion) and tool authoring types at `runtime/types/tool.d.ts`, and adds missing ignore rules. Existing bot directories, settings and sessions stay in place. Compare template changes in `scripts/assets/templates/<name>/AGENTS.md` and merge the parts you need. Restart sessions to load updated instructions. Pi keeps Console and Coordinator history separately under `runtime/sessions/`.

Setup writes only under `.herdr-bots/`. It leaves host manifests, lockfiles, `node_modules`, the root `.gitignore` and persistent `PATH` alone. For manual migration from an older project launcher, inspect and back up `.herdr-bots/bin/bots` and any old manifest before retiring them. Verify the direct Node command first.

### Choose a workspace

**`--home` selects the workspace that supplies bots and configuration. `--cwd` selects where the agent works.** For example, from a project root, `bots resolve coordinator -g --cwd .` previews the personal Coordinator working in this project.

`setup` initializes the current directory unless you specify `--home <dir>` or `-g/--global`. For existing workspaces, selection proceeds in this order.

1. `--home <dir>` or `-g/--global`. Choose one. The former accepts a project root or its `.herdr-bots/` directory. The latter selects the personal workspace at `~/.herdr-bots/`.
2. Process environment variable `$HERDR_BOTS_HOME`.
3. Nearest ancestor containing `.herdr-bots/`. The personal workspace is skipped unless the caller is already inside `~/.herdr-bots/`.

Initialize the personal workspace with `bots setup -g --with-coordinator` and inspect it with `bots ls -g`. Shared-bot writes there require a cwd inside `~/.herdr-bots/`. Use `bots init <name> --local -g` for a private bot from another directory.

| Command | Default execution directory |
| --- | --- |
| `bots resolve <bot>` or `bots run <bot>`, including peers and the Console and Coordinator templates | Bot directory |
| Team launches, child roles or calls with `-g` | Caller’s cwd |

Pass `--cwd .` when a local bot should work in the current project.

A launch prepends the directory containing `.herdr-bots/runtime/bin/bots` to the child's `PATH` and sets `HERDR_BOTS_HOME`. When the CLI entry lives inside a linked Git worktree whose checkout differs from `callerHome`, the caller `runtime/bin` stays untouched and the shim materializes under `.herdr-bots/runtime/bin-alt/<hash>/`, which is prepended instead. The shim keeps the same Node and CLI in worktrees and `hc run --bg` terminals. Windows uses `bots` for Git Bash and code-page-independent `bots.cmd` with `herdr-bots-launcher.ps1` for cmd and PowerShell. Previews leave the shim untouched.

## 4. Configure `config.local.jsonc`

The caller reads `.herdr-bots/config.local.jsonc`. A fresh setup writes one default. All bots use Pi's configured model until you choose another launch.

```jsonc
{
  "$schema": "./runtime/schemas/config.schema.json",
  "defaults": { "launch": { "cli": "pi" } }
}
```

### Inspect or edit one launch

```sh
bots config
bots config reviewer --json
bots config --role delivery/auditor
bots config --edit
```

The first three commands are read-only. Substitute your own bot and team names. Run `bots config --edit` in a terminal and choose **Create named launch** or an existing `launches.<name>`. Selecting an inherited definition creates a local replacement when you save. For a workspace default, bot or role, choose an adapter for inline settings or select an existing named launch. To go straight to a bot, use `bots config reviewer --edit`. Use `bots config --role delivery/auditor --edit` for one role.

- **Board integration.** Configure the single-instance board address with top-level `"board": { "host": "iface:tailscale0", "port": 4317, "publicUrl": "..." }` (`host` accepts an IP/hostname or `iface:<name>`). Top-level `bots run` / `bots team run` auto-enable the board when `hc` is available (`--no-board` or `"board": false` under `defaults`, `bots[ref]`, `roles[team/role]` or `bot.jsonc` disables it; `--board` / `"board": true` forces it). `resolve` stays read-only and previews the planned mount and link behavior. See [Kanban and ask board](board.md).
- **Skills and tools.** Filter skills per scope in `defaults.skills`, `bots[ref].skills` and `roles[team/role].skills`. Filter bot and saved-repository tools with `tools: { bot?: boolean | string[]; repo?: boolean | string[] }` on the same targets. Add extra tool files or directories to `bot.jsonc` `tools` using path entries, and assign team tools through `team.jsonc` `roles.<role>.tools`. Inspect the effective view with `bots resolve <bot> --cwd . --json` (`tools`, `skills`, `missingToolPaths`) or the direct commands `bots skills ls/read` and `bots tools ls/show/run`; `bots doctor` validates configured tool modules. See [Skills and tools](authoring-bots.md#skills-and-tools).
- **Local peer aliases.** Set top-level `peers` in `.herdr-bots/config.local.jsonc` to map aliases to neighboring workspaces. Entries merge by alias over `.herdr-bots/peers.jsonc` and each `extends` layer from parent to child. Relative paths in files under `.herdr-bots/` resolve from that workspace root; relative paths in external `extends` files resolve from the declaring file's directory. `~/` and absolute paths are also supported. Inspect the merged table with `bots peers`.

Review the summary and confirm to save the selected entry. Editing a named launch affects every reference to it on the next launch. If the file changes during editing, reopen it and review those changes. Use a text editor for fallback lists, trust and context filters.

### Give a bot its own environment

Keep machine-specific settings in the caller's local config. For example, to send only AGY's HTTP traffic through a local proxy, replace the sample address with the actual listener. The optional `--no-server` flag asks AGY to run its own embedded server.

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "bots": {
    "reviewer": {
      "launch": {
        "cli": "agy",
        "env": {
          "HTTP_PROXY": "http://127.0.0.1:7890",
          "HTTPS_PROXY": "http://127.0.0.1:7890",
          "NO_PROXY": "localhost,127.0.0.1,::1"
        },
        "args": ["--no-server"]
      }
    }
  }
}
```

- `cli` chooses the adapter. `command` can replace its executable with a compatible name or path. Relative paths resolve from the declaring config. No shell parses the command.
- `args` appends individual strings after adapter arguments. For example, Pi accepts `["--name", "Code review"]`. Use dedicated fields for the model, provider and thinking. The runner rejects conflicting managed flags for trust, permissions, model selection, context injection and directory/session isolation. Static `launch.args` keeps session resume flags disallowed; pass one-off native CLI arguments at runtime with `-- <cli-args...>` after `bots run`, `bots resolve`, `bots team run` or `bots team resolve` (including `npm run bots -- run console --cwd . -- --continue`). Runtime passthrough allows session continuation (for example Pi/AGY `--continue`/`-c`/`--resume`/`-r`/`--conversation`/`--session`/`--session-id`/`--fork`, and Codex `resume --last`/`resume <id>`/`fork`) plus ordinary non-managed arguments, while rejecting managed trust, permission, sandbox, tool, model, context and session-isolation flags (`-c` is `--continue` on Pi/AGY and `--config` on Codex), NUL bytes and `--ephemeral` combined with continuation. Arguments are visible in the process list.
- `env` takes string values. Previews show variable names. The target reads the values at startup, including under hc. A nested Bot launch drops the parent's configured variables. Other subprocesses of the agent can inherit them. Keep secrets out of configuration and arguments. Masked entry still stores plain text on disk.
- Review files you inherit and any command or adapter they reference. A custom executable runs with your permissions and must honor the adapter's restrictions. The config cannot replace the runner's identity, PATH, HOME or agent config directories.

### Reuse and trace settings

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "launches": {
    "backup": { "cli": "codex" },
    "deep": { "cli": "pi", "thinking": "high", "fallback": ["backup", { "cli": "pi" }] }
  },
  "bots": {
    "console": { "launch": "deep" },
    "coordinator": { "launch": "deep" }
  }
}
```

1. `extends` accepts one file or an ordered list. Each path starts at its declaring file. Parents load first, local settings last. Later definitions replace each named launch or target binding as a whole. [Context and skills](authoring-bots.md#local-context-and-skill-filters) merge by scope.
2. Choose the first defined launch in this order — explicit `--launch <name>`, `roles["team/role"].launch`, `bots["exact-ref"].launch`, `defaults.launch`. Each binding accepts an inline object or a name from `launches`. Names must match `^[a-z0-9][a-z0-9_-]*$`. Only the selected launch supplies its command, arguments, environment and alternatives. `--launch <name>` selects one complete named launch, rejects unknown names and is exclusive with `--cli`; combine it with `--fallback`, `--provider`, `--model` and `--thinking` as needed.
3. Each `fallback` list can mix names and inline objects. References resolve after inheritance. Unknown names and reference cycles fail validation, including in unused definitions. Relative commands and environment values come from the file defining each entry. Select a fallback explicitly with `bots resolve console --cwd . --fallback 0`. Model overrides apply to that selection. Switching CLI with `--cli` starts with that adapter's own defaults and drops the previous CLI's launch settings.
4. Check `bots config console --json` for the chosen launch and its config chain. In `resolve --json`, `launch.name` identifies a named launch, `launch.matchedBy` identifies the binding (`explicit` for `--launch` or `--cli`) and `launch.sourceFile` gives the file defining the launch. Check `cliCommand` for the final arguments and trust decision.

Use the same version of the Skill, adapters and tools that read previews or receipts across all participating workspaces.

### Project trust

Trust can enable executable extensions, package installation and project MCP servers. Review a directory and its descendants before granting trust. Add only reviewed paths to the caller's local config.

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "trustedRoots": ["~/projects/example"],
  "bots": { "external:reader": { "trust": "never" } }
}
```

| Policy | Effect on one launch |
| --- | --- |
| `inherit` (default) | Request trust for a cwd inside a trusted root, including the root itself. Else keep the CLI's native decision. |
| `always` | Request trust in every cwd, including directories outside the roots. |
| `never` | Skip trust-gated project resources. An unsupported denial stops the launch. |

Roots may be absolute, home-relative or relative to the declaring file. A later list replaces the whole list. Use `[]` to clear it. Missing directories grant nothing. Matching follows symlinks and uses the worktree's actual location, independent of `--repo` or the main checkout.

Set `defaults.trust`, then override by exact bot reference or [team role](teams.md#local-role-bindings). Inspect `cliCommand.trust` in a preview for the requested policy, matched root, adapter support and effective flag. Pi uses `--approve` or `--no-approve` for this process. For a grant, AGY receives only the real working directory in `--settings` under `trustedWorkspaces`. The setting lasts for this session. AGY cannot enforce `never`, so that policy stops the launch. Codex marks the real working directory `trusted` or `untrusted` with a per-launch config override and leaves `~/.codex/config.toml` untouched. Custom adapters without per-launch trust keep native behavior and warn on unsupported grants. Effective `inherit` means the CLI may still prompt. Tool approvals, sandbox controls and explicit skill paths are separate.

## 5. Verify the launch

Run `bots doctor` and preview the command you intend to run. Check the selected directory, mode, context, trust and launch settings before launching. A preview can succeed even when the binary is missing.

| Symptom | First check |
| --- | --- |
| Wrong workspace or bot | Inspect `home`, `$HERDR_BOTS_HOME`, `bots ls` and any `bots.local/` override. |
| Missing launch | Check `defaults.launch`, the exact bot reference and the role's launch name. |
| Failed `cli:<name>` check | Check every configured executable on `PATH`, including fallbacks. Authenticate separately. |
| Missing skills | Inspect `cliCommand.context.missingSkillPaths` and the caller's [filters](authoring-bots.md#local-context-and-skill-filters). |
| Startup prompt | [Inspect the original target](teams.md#asynchronous-handoff) before retrying. |

## Optional repository scripts

During guided setup, inspect the target workspace root, including when selected with `--home`. The CLI never runs scripts or edits the host manifest.

1. Read repository instructions, `package.json` scripts, pre/post hooks, `packageManager` and lockfiles as text. Follow established project practice if signals conflict. Skip projects without a suitable script mechanism.
2. Reuse an equivalent entry under any name. A forwarding script named `agents` takes `npm run agents -- run console --cwd .`. A script named `chat` already running Console takes `npm run chat` or `npm run chat -- --launch <name>`.
3. If needed, propose an unused name and show the exact file, addition and commands. For example, add `"bots": "node .agents/skills/herdr-bots/scripts/bots.mjs"` under root `package.json` → `scripts`. Check for conflicting names and hooks.
4. Get explicit consent for that edit. Recheck conflicts, preserve formatting and verify the diff. Leave the file untouched without approval. Run user scripts only when requested.

| Package manager | Preview | Launch |
| --- | --- | --- |
| npm | `npm run bots -- resolve console --cwd .` | `npm run bots -- run console --cwd .` |
| pnpm | `pnpm run bots resolve console --cwd .` | `pnpm run bots run console --cwd .` |
| Yarn | `yarn run bots resolve console --cwd .` | `yarn run bots run console --cwd .` |
| Bun | `bun run bots resolve console --cwd .` | `bun run bots run console --cwd .` |

## Optional global command

Use this only to make `bots` available outside a project. npm's `-g` selects the installation prefix. The CLI's `-g/--global` selects your personal workspace. The local Skill is a private package with no dependencies or install hooks. Keep it offline and unpublished.

### Inspect the prefix before every install or update

```sh
prefix="$(npm prefix -g)"
ls -ld "$prefix/bin/bots"* "$prefix/lib/node_modules/herdr-bots"
npm ls -g herdr-bots --depth=0
```

In PowerShell use these checks.

```powershell
$prefix = npm prefix -g
Get-Item "$prefix\bots","$prefix\bots.cmd","$prefix\bots.ps1","$prefix\node_modules\herdr-bots" -ErrorAction SilentlyContinue
npm ls -g herdr-bots --depth=0
```

Missing entries are normal on a fresh machine. Inspect symlinks, including dangling ones. Back up or move conflicts before continuing. Never use `--force`.

| What exists | Observed npm 11 behavior |
| --- | --- |
| Hand-written launcher or foreign link on a fresh install | `EEXIST` protects the conflicting launcher and a foreign package alongside it. Check every Windows shim. |
| Foreign `node_modules/herdr-bots` directory alone | npm can replace the directory and delete its contents. |
| Modified launcher on an npm-owned installation | An update can overwrite it without warning. |

After a partial failure, compare with your backup and restore affected files before retrying. Retire older hand-written launchers manually after checking which executable wins on `PATH`.

### Install, update or remove

From a project containing the complete Skill, install a copy and check its version.

```sh
npm install -g --install-links ./.agents/skills/herdr-bots
bots --version
```

Rerun the install from an updated Skill to refresh the copy, even at the same version. A plain directory install may symlink the source. Moving the source can break the command and leave a dangling launcher after uninstall. If `--install-links` is unavailable, run `npm pack` inside the Skill and install the resulting local archive with `npm install -g ./herdr-bots-<version>.tgz`.

Remove the npm-owned command and copy with `npm uninstall -g herdr-bots`. Workspaces, memory, source files and persistent `PATH` stay in place.
