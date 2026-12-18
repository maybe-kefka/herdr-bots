<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

[![skills.sh · herdr-bots](https://img.shields.io/badge/skills.sh-herdr--bots-111111)](https://skills.sh/maybe-kefka/herdr-bots/herdr-bots)
![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178C6?logo=typescript&logoColor=white)
![Agents](https://img.shields.io/badge/agents-pi%20%7C%20agy%20%7C%20codex%20%7C%20claude%20%7C%20custom-6E56CF)
![Zero Global State](https://img.shields.io/badge/state-zero%20global%20config-0EA5E9)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

[简体中文](README.md) · **English**

[Quick Start](#quick-start) · [How it works](#how-it-works) · [Teams and async handoff](#teams-and-async-handoff) · [More docs](#more-docs)

</div>

---

When you ask an agent to implement a feature, you want it to edit files and run tests. For a second opinion, you might prefer another model that follows your review checklist and leaves the code alone.

With `herdr-bots`, you can save each setup as a bot with its own instructions, skills and tool permissions. Once you’ve set up a reviewer, run `bots run reviewer` whenever you need another review.

## Quick Start

The example uses [Pi](https://pi.dev/) with its default model already configured. Install Node.js 20 or later and [herdr-core](https://github.com/herdrdev/herdr-core) (`hc`). Background tasks use `hc`, and `bots doctor` checks for it. You can also use Codex, Claude Code, AGY or a [custom adapter](skills/herdr-bots/references/how-to-adapt-new-cli.md).

From your project root, install the Skill with the [skills.sh CLI](https://skills.sh/docs/cli), choosing your coding agent and project scope if prompted. For an offline install, copy the whole [Skill directory](skills/herdr-bots/) to `.agents/skills/herdr-bots/`.

```bash
npx skills add maybe-kefka/herdr-bots --skill herdr-bots
```

Once the Skill is loaded, ask your agent to “Use herdr-bots to set up Console and Coordinator in this project and check the configuration.” Or run the commands below yourself, replacing the `install.sh` path if the Skill lives elsewhere.

```bash
bash .agents/skills/herdr-bots/scripts/install.sh
./.herdr-bots/bin/bots setup --with-console --with-coordinator
```

A new `.herdr-bots/config.local.jsonc` inherits an example configuration with placeholder model names. For a fresh Pi setup, replace the contents of that local file with the following configuration. If you already have settings there, keep them and check the two routes.

```jsonc
{
  "$schema": "./runtime/schemas/config.schema.json",
  "routes": {
    "architecture": { "cli": "pi" },
    "work": { "cli": "pi" }
  }
}
```

Save the file and check your environment. Both `--resolve` commands preview the launch without starting a session.

```bash
./.herdr-bots/bin/bots doctor
./.herdr-bots/bin/bots console --resolve
./.herdr-bots/bin/bots coord --resolve
```

Run `./.herdr-bots/bin/bots console` to start a conversation. With your permission, Console can delegate a task and take your next request as soon as the task is queued. To work directly with the Coordinator on one project, run `./.herdr-bots/bin/bots coord`. Both use the `architecture` route by default. Pi keeps their sessions separate.

You can use either `--with-*` flag on its own. Running `bots setup` alone initializes the workspace and preserves existing bots, settings and sessions. Below, `bots` is shorthand for `./.herdr-bots/bin/bots`.

## How it works

### Global entry, personal workspace and project workspace

The official installer stays offline and dependency-free. In a project, `bash .agents/skills/herdr-bots/scripts/install.sh` maintains `./.herdr-bots/bin/bots`; on Windows run `node .agents\skills\herdr-bots\scripts\install.mjs`. A user-level Skill location or `--global` / `-g` copies the CLI into a dedicated user directory and creates `bots` in `${HERDR_BOTS_BIN_DIR:-$HOME/.local/bin}` (plus `bots.cmd` in the same directory on Windows; both target the same CLI). The copied global entry keeps working after the temporary source Skill is deleted, and rerunning the installer from an updated Skill updates it. Project launchers keep a `.herdr-bots-install.json` manifest in their launcher directory; global launchers and copied assets keep `manifest.json` in the dedicated install directory. `bots uninstall -g` (`--global`) and `install.sh --uninstall --global` remove only manifest-verified unmodified launchers and dedicated assets, with one compatibility exception for known legacy global official symlinks pointing to `herdr-bots/.../scripts/bots.mjs` (the Skill target itself is left untouched), while protecting foreign same-name files, modified targets, workspaces, memory, the Skill source and `PATH`. On a conflict, back up or move the reported path before retrying. Launchers pin the Node executable used at install time; rerun the installer after switching or removing that Node version. In the same directory on Windows, `bots` is the POSIX shell shim for Git Bash, `bots.cmd` serves cmd/PowerShell and an internal helper `herdr-bots-launcher.ps1` accompanies them; all target the same CLI. `bots.cmd` is code-page independent, preserves console code page/environment/cwd, forwards arguments and real exit codes, and exits cleanly after self-deleting `bots uninstall -g`. The Windows installer prints separate Update/Uninstall hints for interactive cmd, batch `.cmd` files (use `%%` only inside `.cmd` files) and PowerShell; save `.cmd` files containing non-ASCII paths in cmd's active code page. Use only supported official entry points; do not hand-write launchers on unsupported platforms.

The personal workspace lives at `~/.herdr-bots/` and is selected explicitly with `-g` / `--global` on `setup`, `ls`, `peers`, `adapters`, `doctor`, `init`, `repo`, `memory`, `doc`, `resolve`, `run`, `console`, `coord` and `team` subcommands. It is mutually exclusive with `--home` and takes precedence over `$HERDR_BOTS_HOME`. `bots run <bot> -g` and `bots resolve <bot> -g` default to the caller's cwd; `--cwd` overrides it. Existing `~/.herdr-bots/` is never inherited implicitly by ordinary projects under home, and the personal workspace does not grant shared-bot write access to the entire home directory; edit shared bots from inside `~/.herdr-bots/`.

### Create a reviewer

Create a bot named `reviewer` for your own use. The second command appends a rule to `.herdr-bots/bots.local/reviewer/AGENTS.md`. You can also edit the file directly.

```bash
./.herdr-bots/bin/bots init reviewer --local --mode ro --spawn forbidden
./.herdr-bots/bin/bots doc write reviewer --append --content 'Compare the changes with the tests. Flag changes in behavior that lack test coverage. Cite the file, line number and steps to reproduce each issue. Only read files and query Git. Leave the working tree untouched.'
```

How `--mode ro` works depends on the adapter. Pi disables its edit and write tools, for example, but can still run shell commands. Use an OS sandbox if you need to enforce filesystem restrictions.

Omit `--local` when creating a bot to put it in `.herdr-bots/bots/` and share it through Git. Set `bots.reviewer.route` in your local configuration to choose a CLI and model while keeping the same review rules as your teammates.

Preview the instructions and skills the bot will load, then start your review.

```bash
./.herdr-bots/bin/bots resolve reviewer --cwd .
./.herdr-bots/bin/bots run reviewer --cwd .
```

### What the reviewer loads

The reviewer follows the target project’s `AGENTS.md` alongside its own review instructions, skills and local notes. It can also reuse project notes saved with `bots repo`. You can [select instructions and skills by source](skills/herdr-bots/references/authoring-bots.md#local-context-and-skill-filters).

The CLI checks explicit `--home` or `-g/--global` first, then the `HERDR_BOTS_HOME` environment variable. Otherwise, it looks for the nearest `.herdr-bots/` starting in the current directory and working up, skipping the personal workspace at `~/.herdr-bots/` for ordinary projects. A project installation keeps its files inside `.herdr-bots/` and leaves the repository’s root `.gitignore` alone.

For bots in another repository, put peer aliases in the caller's `peers(.local).jsonc` or use `<path>:<bot>`. Sessions stay in the caller's `runtime/sessions/`.

Each launch also injects bundled session rules that tell the bot to run slow commands in the background, resume on notifications and stay available for messages. The rules are prompt instructions and remain in place when context or skill filters are disabled.

## Teams and async handoff

Console and Coordinator default to read/write access and can delegate work with your permission. A bot created with plain `bots init` has read/write access and cannot delegate by default.

A [team](skills/herdr-bots/references/teams.md) assigns existing bots to roles. Each role can delegate only to its designated roles and can only narrow the bot’s permissions. In this repository’s [iteration team](.herdr-bots/teams/iteration/README.md), the Coordinator assigns the work to one developer. The developer asks two reviewers to check the requirements and engineering standards separately. Each assignee reports back to whoever assigned the task.

Use `--bg --async` with `--task` or `--brief` to send work to a background session. The `target` and `watcher` IDs confirm the task is queued. Check the result when the assignee reports back. With `--bg` alone, the command waits for the session to become ready and delivers the task before returning.

If you see `delivery=blocked`, answer the prompt in the target terminal. The watcher waits up to 300 seconds by default and delivers the task once the session is idle. Adjust that limit with `--blocked-timeout`. Use `--watch` only when the assignee cannot report back directly. Choose a new file in an existing directory. See [asynchronous handoff](skills/herdr-bots/references/teams.md#asynchronous-handoff).

Project resources and adapters can execute code. To trust a directory tree, add it to `trustedRoots` in the caller's `config.local.jsonc` after reviewing its contents. Pi's `--approve` applies to one launch only and leaves global settings and tool permissions alone. Other adapters keep native trust behavior and warn when a grant is unsupported. Run `bots doctor` to check directories, routes and adapters, and see [project trust](skills/herdr-bots/references/install-and-setup.md#project-trust).

## More docs

- Paradigm and design principles: [`docs/PARADIGM.md`](docs/PARADIGM.md)
- Self-contained Agent Skill: [`skills/herdr-bots/`](skills/herdr-bots/SKILL.md) ships `SKILL.md`, `scripts/bots.mjs`, standalone adapters, assets and the installer. Run `bots --skill` for the agent manual or `bots <cmd> --help` for full flags.
- Detailed settings: [installation](skills/herdr-bots/references/install-and-setup.md), [teams and roles](skills/herdr-bots/references/teams.md), [authoring bots](skills/herdr-bots/references/authoring-bots.md), [adapting a new CLI](skills/herdr-bots/references/how-to-adapt-new-cli.md).

## Development

Run `npm ci`, `npm run typecheck` and `npm test` in the development checkout. Installing dependencies and running tests both rebuild the bundle. `npm run hooks:install` enables the repository's `.githooks/pre-commit`, and `npm run check:bundle` checks staged content against the distribution. If it fails, run `npm run build` and stage the matching artifacts. Commit scope, hook behavior and verification steps are in [AGENTS.md](AGENTS.md). GitHub Actions checks the original index on pushes and pull requests.

## License

MIT
