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
- **Root coordination & task router** (routing tasks to specialized bots, locking shared boundaries, final verification) → `.herdr-bots/bots/coordinator/` (`mode: "rw"`, `spawn: "allowed"`, scaffolded via `bots init coordinator --template coordinator` and launched via `bots coord`).
- **Task-specific craft** (role workflow, checklists, specialized skills) → `.herdr-bots/bots/<name>/`.
- **Machine-local repo knowledge** (bastion access, dual remotes, local helper skills) → `.herdr-bots/repos/<repo-path>/`.

## Self-Contained `.herdr-bots/` Layout

```text
<repo>/.herdr-bots/
├── .gitignore                 # Self-managed ignore rules (never modifies host root .gitignore)
├── bin/bots                   # [Git-ignored] Optional project CLI link
├── adapters/<cli>.mjs         # [Optional] Custom CLI adapter (or ignored <cli>.local.mjs)
├── bots/                      # [Git-tracked] Shared bot assets (project-specific or reusable roles)
│   └── <name>/
│       ├── bot.jsonc          # Structured manifest (model-agnostic)
│       ├── AGENTS.md          # Pure-Markdown role instructions
│       ├── skills/            # Bot-private skills (<skill>/SKILL.md)
│       └── memory.local.md    # [Git-ignored via *.local.*] Durable bot memory (auto-injected)
├── bots.local/                # [Git-ignored] Machine-local private bots (overrides bots/<name>/)
├── repos/                     # [Optional] Cross-session memory for external target repos
│   └── <repo-path>/
│       ├── AGENTS.md          # Auto-injected when running against that repo or its worktrees
│       └── skills/            # Auto-injected repo-local skills
├── peers.jsonc                # [Optional, tracked] Named peer workspace aliases
├── peers.local.jsonc          # [Optional, ignored] Machine-local peer aliases (overrides peers.jsonc)
├── routing.example.jsonc      # [Git-tracked] Model-routing template
├── routing.jsonc              # [Git-ignored] Machine-local CLI/model bindings (supports "extends")
└── runtime/                   # [Git-ignored] CLI shim in bin/, sessions/<bot>/ and composed/ cache
```

### Git Tracking Boundary (One Rule)

Ask: *"If another person clones this repository on another machine, is this file useful and safe?"*

- **Always tracked**: `bots/<name>/{bot.jsonc, AGENTS.md, skills/}`, `routing.example.jsonc`, `.herdr-bots/.gitignore`, optional `peers.jsonc`.
- **Always local (ignored)**: `routing.jsonc`, `bin/`, `runtime/`, `bots.local/`, `*.local.*` (`memory.local.md`, `peers.local.jsonc`).
- **Per-repo choice**: `repos/`—ignore it (`bots setup --ignore-repos`) in public generic coordinator repos; optionally track it in private personal coordinator repos if you want cross-machine sync.

## `bot.jsonc` Contract

All fields are optional:

```jsonc
{
  "description": "Independent read-only code reviewer",
  "role": "reviewer",              // hc role label (defaults to directory name)
  "taskType": "work",              // route key looked up in routing.jsonc (default: "work")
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
- **Bot bundle** (`bot.jsonc`, `AGENTS.md`, `skills/`, `memory.local.md`) loads from the target peer workspace.
- **Model routing** prefers the caller workspace's `routing.jsonc` (with `extends`), falling back to the peer workspace's `routing.jsonc`.
- **Sessions** stay in the caller workspace's `.herdr-bots/runtime/sessions/` so calling a peer bot never pollutes the peer repo.
- **Write governance**: `bots doc write` on any shared `bots/<name>/` succeeds only when invoked from inside the repository that owns that bot.
