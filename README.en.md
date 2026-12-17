<div align="center">

# herdr-bots

### Simple Harness, Bots Anywhere.

Self-contained `.herdr-bots/` harness runner, 3-layer context composer, and cross-repo bot manager for [`herdr-core`](https://github.com/herdr-ai/herdr-core) (`hc`).

![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178C6?logo=typescript&logoColor=white)
![Agents](https://img.shields.io/badge/agents-pi%20%7C%20agy%20%7C%20codex%20%7C%20claude%20%7C%20custom-6E56CF)
![Zero Global State](https://img.shields.io/badge/state-zero%20global%20config-0EA5E9)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

[简体中文](README.md) · **English**

[Philosophy](#philosophy-harness-engineering) · [Quick Start](#quick-start) · [Workspace](#workspace) · [Commands](#commands) · [Docs](#docs--skill)

</div>

---

## Philosophy: Harness Engineering

> **LLMs don't need bots. Agents need isolated harnesses — the discoverable context, rules, and abilities that define them.**

Skills and `AGENTS.md` naturally live with the repository, yet a flat `.agents/skills/` folder hits two real limits:

1. **Shipped skills vs. Dev skills** — Just as `npm` separates `dependencies` from `devDependencies`, skills a project *delivers* to users should not be mixed with workflow skills (`tdd`, `code-review`, `grilling`, `retro`) used to *develop* the project.
2. **Flat discovery confuses agents** — Exposing every skill and rule at the repo root forces planning, coding, reviewing, and ops onto one bloated harness, causing trigger collisions and leaky permissions.

Traditional engineering solved complexity with **Code Architecture** (DDD, FSD). In the vibe coding era, humans architect one layer higher: **Harness Engineering**—where a **Bot** is an isolated harness unit (`context + rules + abilities`).

| Problem | Software Engineering | Harness Engineering (`herdr-bots`) |
| --- | --- | --- |
| Product vs. Dev tooling mixed | `dependencies` vs. `devDependencies` | Shipped skills stay clean in `skills/` / `.agents/skills/`; dev skills live inside `.herdr-bots/bots/<name>/skills/` |
| Flat scope causes confusion | **DDD** (Bounded Context) / **FSD** (Feature Slices) | **Isolated Bot Harnesses** — task-scoped context, rules, skill allowlist, and tool guardrails |

Read the full rationale in [`docs/PARADIGM.md`](docs/PARADIGM.md).

---

## How It Works

```text
  cwd  (target repo / worktree)   ──▶  AGENTS.md + .agents/skills/         (domain truth)
  bot  (.herdr-bots/bots/<name>)  ──▶  AGENTS.md + AGENTS.local.md + skills/
  repo (.herdr-bots/repos/<id>)   ──▶  AGENTS.md + skills/                 (auto-traced via git common-dir)
                                                │
                                                ▼
                                bots run <bot-ref> [--cwd <dir>] [--bg]
                                                │
                                                ▼
                                  pi · agy · codex · claude · custom
```

Zero global state: active workspace resolves strictly from `--home` → process-scoped `$HERDR_BOTS_HOME` → nearest ancestor `.herdr-bots/`.

---

## Quick Start

Requires **Node.js `>= 20`**, **`hc`** (for `--bg`), and at least one coding CLI.

Copy [the skill](skills/herdr-bots/) to `.agents/skills/herdr-bots/` and run these commands from the project root.

```bash
bash .agents/skills/herdr-bots/scripts/install.sh
./.herdr-bots/bin/bots setup --with-console --with-coordinator
# Configure .herdr-bots/config.local.jsonc for your coding CLI
./.herdr-bots/bin/bots doctor
./.herdr-bots/bin/bots console --resolve
./.herdr-bots/bin/bots console
```

**No global install required.** In your shell, use `./.herdr-bots/bin/bots` or skip installation with `node .agents/skills/herdr-bots/scripts/bots.mjs`. Agents launched by `console`, `coord` or `run` inherit the caller’s CLI on `PATH` and its workspace, even in external worktrees and via `hc run --bg`. For a user-wide link, see [installation scopes](skills/herdr-bots/references/install-and-setup.md) or use `install.sh --global`.

---

Each launch injects bundled session rules that tell every bot to run long commands in the background and resume on notification. Inspect `[session]` in `bots resolve`. Context and skill filters preserve these instructions. The bot schedules its own commands.

During guided setup, the agent checks for existing scripts and gives the command for the project's package manager. It shows the file and proposed command and asks for explicit consent before adding a script. It skips projects without a script mechanism. `bots setup` stays non-interactive and leaves host manifests untouched. See [optional scripts](skills/herdr-bots/references/install-and-setup.md#optional-repository-scripts).

### Choose an entry point

- **`bots console`** starts an ongoing conversation. Console clarifies intent and acceptance criteria. With permission, it dispatches directly to an executor, Coordinator or a team leader, yields as soon as the task is queued and verifies the evidence before reporting to the user.
- **`bots coord`** starts one project. Coordinator reads the target repository rules, chooses L0–L3 by risk and works directly or organizes authorized collaboration. It remains the leader of this repository's iteration team.

Use either setup flag independently. Add Console to an existing workspace with `bots setup --with-console`. Existing bot directories and local memories stay intact. Pi keeps separate histories under `runtime/sessions/console/` and `runtime/sessions/coordinator/`. Both bots use the `architecture` route by default. Set machine preferences in `config.local.jsonc` under `bots.console.route` and `bots.coordinator.route`. Restart the affected entry point to load changes. Bare `bots` prints help.

## Workspace

```text
<repo>/.herdr-bots/
├── .gitignore                 # Self-managed: routing.jsonc, bin/, runtime/, bots.local/, teams.local/, *.local.* (+ repos/)
├── bin/bots                   # [Ignored] Optional project CLI link
├── bots/<name>/               # [Tracked] bot.jsonc, AGENTS.md, skills/, optional AGENTS.local.md [Ignored]
├── teams/<name>/              # Team definition, instructions, roles, skills and contracts
├── teams.local/<name>/        # [Ignored] Private teams override shared teams
├── bots.local/<name>/         # [Ignored] Machine-local private bots (overrides bots/<name>/)
├── adapters/<cli>.mjs         # [Optional] Custom CLI adapters (or ignored <cli>.local.mjs)
├── repos/<repo-path>/         # [Optional] Target-repo local memory (AGENTS.md + skills/)
├── peers(.local).jsonc        # [Optional] Named cross-repo peer aliases
├── config.example.jsonc       # [Tracked] Shared configuration template
├── config.local.jsonc         # [Ignored] Routing, defaults and per-bot overrides
└── runtime/                   # [Ignored] CLI shim, sessions and composed prompts
```

Bots run independently. A [team](skills/herdr-bots/references/teams.md) binds bots to roles and starts with its leader. Each role loads its selected team skills. The [iteration team](.herdr-bots/teams/iteration/README.md) delegates a round to one implementer and uses two independent read-only sessions for standards and spec review. Preview with `./.herdr-bots/bin/bots team resolve iteration --cwd <target>`.

**Cross-repo bots**: call another repo's bot directly (`bots run ../coordinator-home:reviewer --cwd .`) or via an alias in `peers(.local).jsonc` (`bots run coord:reviewer --cwd .`). Sessions stay isolated in the caller's `runtime/sessions/`.

**Local configuration**. Set model routing and context together in `.herdr-bots/config.local.jsonc`. This example inherits shared routes, disables target skills by default and selects the reviewer's reasoning effort and skills.

```jsonc
{
  "$schema": "./runtime/schemas/config.schema.json",
  "extends": "./config.example.jsonc",
  "defaults": { "skills": { "cwd": false } },
  "bots": {
    "reviewer": {
      "route": { "cli": "pi", "thinking": "high" },
      "skills": { "cwd": ["code-review"] }
    }
  }
}
```

Use `routes` for task types. Both `context` and `skills` accept boolean switches for `cwd`, `bot` and `repo`. Skills also accept lists of directory names. Inspect effective values and sources with `bots resolve <bot-ref> --json`.

Bots, teams and roles use `AGENTS.local.md` for local instructions. A bot with only `memory.local.md` keeps using it until `bots setup --migrate` backs it up and migrates it. The new file takes precedence if both exist.

Existing workspaces with `routing.jsonc` keep working. Run `bots doctor`, then `bots setup --migrate` to back up and combine legacy settings. See [migration details](skills/herdr-bots/references/install-and-setup.md#upgrade-an-existing-workspace).

**Project trust**. Add `"trustedRoots": ["~/projects/example"]` in the caller's `config.local.jsonc` to cover repositories and worktrees under a reviewed directory. Project resources can run code. Pi receives `--approve` for one launch, preserving global settings and tool permissions. Check roots and adapters with `bots doctor` and inspect `cliCommand.trust` in `bots resolve --json`. See [per-bot and role policies](skills/herdr-bots/references/install-and-setup.md#project-trust).

**Custom CLIs**: drop an ESM adapter into `.herdr-bots/adapters/<cli>.mjs` and reference `"cli": "<cli>"` in `config.local.jsonc`—no rebuild needed. See [`how-to-adapt-new-cli.md`](skills/herdr-bots/references/how-to-adapt-new-cli.md).

---

## Asynchronous handoff

Keep follow-ups with the same assignee. Children verify the owner with `hc get` and use `hc send` to report results or blockers to the existing terminal. Preview with `bots resolve` and launch with identical flags. Use an existing handoff directory and fresh file paths.

```bash
bots run implementer --bg --async --cwd "$WT" --scope "$ROUND" \
  --brief "$SCRATCH/handoff.md"
```

The target and watcher IDs identify a queued task. A startup prompt sets `delivery=blocked`. Resolve it in the original terminal and the watcher sends once when the target becomes idle. Set `--blocked-timeout <seconds>` to change the 300-second grace period. Inside hc, delivery-only watchers stay silent on success and report dispatch failures to the creator. Team leaders handle internal acceptance and report verified results or escalated blockers. Reserve `--watch <file>` for direct handoffs without a reply channel. After submission the file watcher signals the first nonempty file, target blockage, error or exit. On notification check the delivery label and evidence. See [asynchronous handoff](skills/herdr-bots/references/teams.md#asynchronous-handoff).

## Commands

Run `bots --skill` for the live agent manual, or `bots <cmd> --help` for full options.

| Command | Purpose |
| --- | --- |
| `bots setup` | Initialize `.herdr-bots/` (`--with-console`, `--with-coordinator`, `--extends`, `--migrate`, `--ignore-repos`) |
| `bots team ls / show / init / resolve / run` | Manage teams, preview roles and start the leader. Members use `bots resolve --role <role>` and `bots run --role <role>` for dispatch. |
| `bots console` | Start a conversation in the current directory (`--bot <ref>`, `--resolve`, `--bg`) |
| `bots coord` | Start the project coordinator (preview with `bots coord --resolve`, alias `bots coordinator`) |
| `bots doctor` / `bots adapters` | Verify workspace, `hc`, routing, bots, peers, and CLI adapters |
| `bots ls` / `bots peers` | List bots (with resolved routes) and peer workspace aliases |
| `bots init <name>` | Scaffold a bot (`--template console`, `--template coordinator`, `--local`) |
| `bots resolve` / `bots run <bot-ref>` | Preview or launch a local/peer bot (foreground or `--bg` via `hc`) |
| `bots repo <ls\|path\|read\|write>` | Manage target-repo local memory (`.herdr-bots/repos/<repo-path>/`) |
| `bots memory <path\|read\|write>` | Manage bot local memory (`<bot>/AGENTS.local.md`) |
| `bots doc <read\|write> <bot-ref>` | Read/edit bot docs (writing shared `bots/` requires its owning repo `cwd`) |

---

## Docs & Skill

- **Paradigm**: [`docs/PARADIGM.md`](docs/PARADIGM.md)
- **Self-contained Agent Skill**: [`skills/herdr-bots/`](skills/herdr-bots/SKILL.md) — ships `SKILL.md`, `scripts/bots.mjs`, standalone `scripts/adapters/*.mjs`, `scripts/assets/`, `scripts/install.sh`, and [`references/`](skills/herdr-bots/references/install-and-setup.md)

## Development and bundle checks

Run `npm ci`, `npm run typecheck` and `npm test` in the development checkout. Both the install-time `prepare` script and the tests rebuild the bundle. Run `npm run hooks:install` once to enable `.githooks/pre-commit` for this repository. Repeating the command is safe. It stops if another `core.hooksPath` or custom Git hooks need manual integration. To restore the default, run `git config --local --unset core.hooksPath`.

For commits touching `src/`, `assets/`, the bundler, `tsconfig.json`, version or dependency manifests, lockfiles or `skills/herdr-bots/scripts/`, the hook rebuilds the staged snapshot offline in a temporary directory using installed dependencies. It reports differences and leaves the index and working tree intact. Run `npm run check:bundle` anytime to check the index directly.

If the check fails, confirm the intended inputs, run `npm run build`, then review and stage matching additions, edits and deletions in `bots.mjs`, `adapters/` and `assets/`. For partial commits, use `git diff --cached` to verify that staged sources and outputs match. On pushes and pull requests, GitHub Actions checks the original index and looks for changed and untracked files in the rebuilt distribution.

## License

MIT
