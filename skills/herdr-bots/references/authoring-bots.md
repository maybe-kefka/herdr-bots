# Authoring Bots, Harness Boundaries & Cross-Repo Peers

Reference for designing isolated bot harnesses, `.herdr-bots/` layout, Git tracking boundaries, `bot.jsonc` schema, and calling bots across repositories.

## Designing Bot Boundaries (Harness Isolation)

An agent is defined by its **harness**—its discoverable context, rules, and abilities as a whole. Treat each Bot as an **isolated harness unit** (analogous to a DDD Bounded Context or FSD Slice), not an anthropomorphic persona.

Split a new bot when tasks diverge along at least one boundary:
1. **Permission boundary**: writable implementation (`mode: "rw"`) vs read-only review, diagnostics, or blind evaluation (`mode: "ro"`).
2. **Rule tension**: exploration/planning vs implementation, or blind evaluation vs development context (`inheritCwdContext: false`).
3. **Ability / skill scope**: keeping each bot's `skills/` tight and task-specific rather than loading every repository skill into every session.
4. **Capability tier**: tasks requiring distinct `taskType` routes (e.g., `architecture` vs `design` vs `work` vs `research`).

Place each piece of knowledge in its matching layer:
- **Shared domain truth** (codebase rules, ADRs, build commands) → target repository's `AGENTS.md` / `.agents/skills/`.
- **Conversation and acceptance** → `.herdr-bots/bots/console/` (`bots init console --template console`, `bots console`).
- **Project delivery** → `.herdr-bots/bots/coordinator/` (`bots init coordinator --template coordinator`, `bots coord`).
- **Task-specific craft** (role workflow, checklists, specialized skills) → `.herdr-bots/bots/<name>/`.
- **Machine-local repo knowledge** (bastion access, dual remotes, local helper skills) → `.herdr-bots/repos/<repo-path>/`.

### Console and Coordinator defaults

Console resolves shorthand and identifies the goal, authority, evidence and stop conditions. With permission it can send a bounded request directly to an executor, a project to Coordinator or an agreed workflow to a team leader. It yields after queueing, verifies the report and sends follow-ups to the same owner.

Coordinator reads the target repository rules and chooses the lightest sufficient workflow. L0 checks a fact, L1 uses a single writer with targeted verification, L2 adds regression coverage and authorized independent review, and L3 covers integration and recovery with an authorized team where available. Coordinator can work directly at any level within the agreed scope. The levels grant no permissions. Both built-ins default to `mode=rw` and `spawn=allowed`.

For example, given an approved revision and destination, “merge and push” can become a single task.

> Merge the accepted revision <sha> into <branch> in <repo> and push <remote>/<branch>. Follow the repository rules, preserve unrelated changes and stop on unexpected divergence. Report the verified remote SHA and any remaining work. Leave deployment untouched.

The framing questions draw on [in-your-own-words](https://github.com/cursor/plugins/tree/main/pstack/skills/in-your-own-words), [reframe](https://github.com/cursor/plugins/tree/main/pstack/skills/reframe) and [sharpen](https://github.com/cursor/plugins/tree/main/pstack/skills/sharpen) from Lauren Tan’s pstack. The template works offline without installing or invoking these commands.

Keep reusable decision rules in each bot's `AGENTS.md`, individual preferences in `AGENTS.local.md`, mandatory checks in the target repo, and team-specific processes in the team. For an existing bot, compare its instructions with `scripts/assets/templates/<name>/AGENTS.md` in the installed skill and merge the relevant sections. Setup preserves existing bots.

## Self-Contained `.herdr-bots/` Layout

```text
<repo>/.herdr-bots/
├── .gitignore                 # Self-managed ignore rules (never modifies host root .gitignore)
├── adapters/<cli>.mjs         # [Optional] Custom CLI adapter (or ignored <cli>.local.mjs)
├── bots/                      # [Git-tracked] Shared bot assets (project-specific or reusable roles)
│   └── <name>/
│       ├── bot.jsonc          # Structured manifest (model-agnostic)
│       ├── AGENTS.md          # Pure-Markdown role instructions
│       ├── skills/            # Bot-private skills (<skill>/SKILL.md)
│       └── AGENTS.local.md    # [Git-ignored via *.local.*] Durable bot memory (auto-injected)
├── bots.local/                # [Git-ignored] Machine-local private bots (overrides bots/<name>/)
├── repos/                     # [Optional] Cross-session memory for external target repos
│   └── <repo-path>/
│       ├── AGENTS.md          # Auto-injected when running against that repo or its worktrees
│       └── skills/            # Auto-injected repo-local skills
├── peers.jsonc                # [Optional, tracked] Named peer workspace aliases
├── peers.local.jsonc          # [Optional, ignored] Machine-local peer aliases (overrides peers.jsonc)
├── config.example.jsonc       # [Git-tracked] Shared configuration template
├── config.local.jsonc         # [Git-ignored] Routing, defaults and bot overrides
└── runtime/                   # [Git-ignored] runtime/bin/ CLI shim, sessions/<bot>/ and composed/ cache
```

### Git Tracking Boundary (One Rule)

Ask: *"If another person clones this repository on another machine, is this file useful and safe?"*

- **Always tracked**: `bots/<name>/{bot.jsonc, AGENTS.md, skills/}`, `config.example.jsonc`, `.herdr-bots/.gitignore`, optional `peers.jsonc`.
- **Always local (ignored)**: `config.local.jsonc`, `runtime/`, `bots.local/`, `teams.local/`, `*.local.*` (`AGENTS.local.md`, `peers.local.jsonc`); an old legacy `bin/` directory from earlier versions is ignored and left for manual migration if present.
- **Per-repo choice**: `repos/`—ignore it (`bots setup --ignore-repos`) in public generic coordinator repos; optionally track it in private personal coordinator repos if you want cross-machine sync.

## `bot.jsonc` Contract

All fields are optional:

```jsonc
{
  "description": "Independent read-only code reviewer",
  "role": "reviewer",              // hc role label (defaults to directory name)
  "taskType": "work",              // route key looked up in config.local.jsonc (default: "work")
  "mode": "ro",                    // "ro" | "rw" (default: "rw")
  "spawn": "forbidden",            // "allowed" | "forbidden" (default: "forbidden")
  "inheritCwdContext": true,       // keep target repo AGENTS.md & .agents/skills (default: true)
  "includeBotsSkill": true,        // auto-inject bundled bots-cli pointer skill (default: true)
  "skills": [                      // extra shared skill directories (relative to bot dir or absolute)
    "../../../.agents/skills/code-review"
  ],
  "tools": null,                   // optional pi --tools allowlist
  "excludeTools": []               // optional pi --exclude-tools additions (ro adds edit,write automatically)
}
```

## Local context and skill filters

Edit `.herdr-bots/config.local.jsonc` in the **caller workspace**. This applies to `resolve`, `run`, `console` and `coord`, including peer bots, worktrees, explicit model overrides and background launches. See [configuration inheritance and migration](install-and-setup.md#4-configure-configlocaljsonc).

```jsonc
{
  "$schema": "./runtime/schemas/config.schema.json",
  "extends": "./config.example.jsonc",
  "defaults": {
    "context": { "cwd": true, "repo": false },
    "skills": { "cwd": false, "repo": ["helper"] }
  },
  "bots": {
    "reviewer": { "route": { "cli": "pi" }, "skills": { "cwd": ["code-review"] } },
    "team:builder": { "skills": { "cwd": true, "bot": ["tdd"] } }
  }
}
```

Each exact bot reference overrides only the specified scopes. Arrays replace the previous selection. An omitted source keeps its previous default.

| Scope | `context` (boolean) | `skills` (boolean or directory names) |
| --- | --- | --- |
| `cwd` | Native CLI project instructions such as AGENTS.md | `<cwd>/.agents/skills/` |
| `bot` | Role AGENTS.md and AGENTS.local.md | Bot skills/ plus extra paths in bot.jsonc |
| `repo` | Saved repository AGENTS.md | Saved repository skills/ under .herdr-bots/repos/ |

- `true` selects the whole source. `false` and empty skill lists disable it. Use immediate directory names containing `SKILL.md`. Paths and globs are invalid. Missing names appear in `cliCommand.context.missingSkillPaths` and Pi preview notes. An unmatched list loads zero skills from that source.
- By default, `inheritCwdContext` controls project instructions and discovery of skills outside the bot's home workspace. Explicit `defaults.skills.cwd` or `bots.<name>.skills.cwd` also works inside the home project. Each local switch overrides its own default independently.
- The bundled `bots-cli` skill follows `includeBotsSkill`. `--no-repo` skips both saved repo sources. Selective loading governs the injected paths. Pi uses `--no-skills` and explicit paths. Other clients may still discover their own skills or project instructions.
- Run `bots doctor` to check settings and `bots resolve <bot-ref> --cwd <dir> --json` to inspect the actual command and selected files.

For reusable coordination, [bind independent bots to team roles](teams.md). Each bot should remain usable when copied on its own. Keep collaboration contracts and coordination skills inside the team.

## IDE completion

Run `bots setup` after updating the Skill. It refreshes the JSON Schema files under the ignored runtime directory and preserves existing configs. Editors with JSONC support can use these relative `$schema` values even offline.

| File under .herdr-bots/ | `$schema` |
| --- | --- |
| config.local.jsonc, config.example.jsonc | `./runtime/schemas/config.schema.json` |
| bots/<name>/bot.jsonc, bots.local/<name>/bot.jsonc | `../../runtime/schemas/bot.schema.json` |
| teams/<name>/team.jsonc, teams.local/<name>/team.jsonc | `../../runtime/schemas/team.schema.json` |
| peers.jsonc, peers.local.jsonc | `./runtime/schemas/peers.schema.json` |

## Cross-Repo Bot Calls (`<peer>:<bot>` and `<path>:<bot>`)

Any repository's `.herdr-bots/` can invoke bots defined in another repository without global configuration:

1. **Direct path reference**:
   ```sh
   bots run ../coordinator-home:reviewer --cwd .
   bots run ~/projects/coordinator-home:implementer --bg --cwd .worktrees/feat --scope feat --brief /abs/brief.md
   ```
2. **Named peer aliases** in `.herdr-bots/peers.jsonc` (or machine-local `peers.local.jsonc`):
   ```jsonc
   {
     "$schema": "./runtime/schemas/peers.schema.json",
     "peers": {
       "coord": "../coordinator-home",
       "design": "../design-kit"
     }
   }
   ```
   Then invoke by alias:
   ```sh
   bots run coord:reviewer --cwd .
   bots resolve design:ui-auditor --cwd .
   ```

Resolution behavior for cross-repo calls:
- **Bot bundle** (`bot.jsonc`, `AGENTS.md`, `skills/`, `AGENTS.local.md`) loads from the target peer workspace.
- **Model routing** uses the caller's configuration. When the caller has no routing entries the peer supplies the route. Context and skill preferences always come from the caller.
- **Sessions** stay in the caller workspace's `.herdr-bots/runtime/sessions/` so calling a peer bot never pollutes the peer repo.
- **Write governance**: `bots doc write` on any shared `bots/<name>/` succeeds only when invoked from inside the repository that owns that bot.
