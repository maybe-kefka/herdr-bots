# Create a bot and call it across repositories

Use a bot for work that needs its own instructions, skills or permissions. Keep the bot useful on its own. Put collaboration rules in a [team](teams.md) and machine preferences in [local configuration](install-and-setup.md#4-configure-configlocaljsonc).

The commands below use `bots` as shorthand for `node .agents/skills/herdr-bots/scripts/bots.mjs` in a [configured workspace](install-and-setup.md).

## Create a reviewer

From the owning project root, create a read-only reviewer and inspect its launch plan.

```sh
bots init reviewer --mode ro --spawn forbidden
bots doc read reviewer
bots resolve reviewer --cwd . --json
```

Expect `mode` to be `ro`, `bot.spawn` to be `forbidden` and `cwd` to be the project root. On a fresh workspace the launch comes from `defaults`. After checking the plan, use `bots run reviewer --cwd .`. Local bots default to their own directories, including bots created from templates.

Edit `.herdr-bots/bots/reviewer/AGENTS.md` to define review behavior. A useful instruction names the inputs, check, evidence and stopping point.

> Review the requested diff against the acceptance criteria. For each regression, cite the changed line and a reproducer. If you find none, list the checks you ran and gaps in coverage. Leave the worktree unchanged.

Use `--local` on `init` to create a private bot. A matching `bots.local/<name>/` takes precedence over the shared directory. Inspect `bots ls` before editing. Shared `init` and `doc write` require a cwd inside the owning repository. For a personal workspace that means inside `~/.herdr-bots/`.

## Decide what belongs in a bot

| When the requirement changes | Where it belongs |
| --- | --- |
| Every contributor must follow a build or safety rule | Target repository `AGENTS.md` and `.agents/skills/` |
| A reviewer needs different tools or independent instructions | Bot `bot.jsonc`, `AGENTS.md` and `skills/<name>/SKILL.md` |
| Only the model, CLI or local filters change | Caller `config.local.jsonc` |
| One machine has a different workflow | [Bot or repository memory](#save-memory) |
| Two roles exchange work and share acceptance rules | Team `AGENTS.md`, role instructions and project checks |

**Console** keeps the conversation, clarifies authority and checks the result. It can send a bounded task to one executor, a project to Coordinator or an agreed workflow to a team leader. **Coordinator** owns one project's execution, reads the repository rules and chooses checks based on risk. Both default to `rw` and `spawn=allowed`. Delegation still requires authorization.

For example, after confirming the revision, destination and authority to push, Console can send this request.

> Merge the accepted revision `<sha>` into `<branch>` in `<repo>` and push to `<remote>`. Preserve unrelated changes. Stop on unexpected divergence. Report the verified remote SHA. Leave deployment untouched.

Use `bots setup --with-console --with-coordinator` to add missing templates. To create one bot, use `bots init console --template console` or `bots init coordinator --template coordinator`. Preview with `bots resolve coordinator --cwd .` and start with `bots run coordinator --cwd .`. Existing bots keep their instructions. Compare them with `scripts/assets/templates/<name>/AGENTS.md` before adopting changes.

The templates draw on Lauren Tan's [in-your-own-words](https://github.com/cursor/plugins/tree/main/pstack/skills/in-your-own-words), [reframe](https://github.com/cursor/plugins/tree/main/pstack/skills/reframe) and [sharpen](https://github.com/cursor/plugins/tree/main/pstack/skills/sharpen). They work offline.

## Design what a role sees and delivers

Start from what the role owes the receiver: the deliverable, the permissions it holds and the receiver's format. Work back to the facts that can change the result, then to the sources that establish them.

Give the role a light starting view: a catalog index or role-relevant facts with `sourceId`, `version` and `scope` trace identifiers. Preload only short material that every path needs and that stays reusable at the same version. Keep old versions, background and branch-only sources discoverable, and fetch the smallest authoritative source when a stated trigger fires. A pointer locates evidence; only a fetched version supports a claim.

State the receiver's structured contract explicitly: fields, types, enums, patterns and whether extra fields are allowed. Deliver only that contract. Keep verification notes, evidence mappings, source versions and hold reasons in a separate internal field for the caller or reviewer.

State the completion and handoff conditions. Stop once the required checks pass and the role can deliver in the receiver's format. When equally authoritative current sources conflict, a required source is missing or the role lacks access, hold only the affected action, name the gap and the source versions involved, and route one answerable question to the named decision owner. After a version or scope change, fetch the same identifier again, cite the current version and scope, and recompute the result.

## Bot manifest

A reviewer needs only two overrides in `bot.jsonc`. All fields are optional.

```jsonc
{
  "$schema": "../../runtime/schemas/bot.schema.json",
  "mode": "ro",
  "spawn": "forbidden"
}
```

| Field | Default and use |
| --- | --- |
| `description`, `role` | Description for `bots ls` and hc label. The label defaults to the directory name. A team supplies its own role. |
| `mode`, `spawn` | `rw` and `forbidden`. Use `ro` for review. Enable `allowed` only for bots that need to delegate. |
| `inheritCwdContext` | `true`. Controls native project instructions and default discovery of external project skills. |
| `includeBotsSkill` | `true`. Loads the bundled `bots-cli` pointer independently of `skills.bot`. |
| `skills` | Extra skill directories, collections or `SKILL.md` paths. Relative paths start in the bot directory. |
| `tools`, `excludeTools` | `tools` entries that are bare identifiers form Pi's native tool allowlist; path entries (with `/`, `\`, a leading `.`, or `.ts`/`.mts`/`.mjs`/`.js`) add herdr-bots tool files or directories relative to the bot directory. A missing, null or empty allowlist uses Pi's default tools. Pi also excludes `edit` and `write` in `ro`. |

Adapters implement tool restrictions differently. A shell can still change files. Use an OS sandbox when you need enforced isolation.

## Local context and skill filters

In the **caller** workspace, merge filters into `.herdr-bots/config.local.jsonc`. This example skips saved repository instructions, disables project skill injection by default and enables one project skill for the local reviewer.

```jsonc
{
  "defaults": {
    "launch": { "cli": "pi" },
    "context": { "repo": false },
    "skills": { "cwd": false }
  },
  "bots": {
    "reviewer": { "skills": { "cwd": ["code-review"] } }
  }
}
```

| Scope | `context` selects instructions | `skills` selects skills | `tools` selects tools |
| --- | --- | --- | --- |
| `cwd` | Native project instructions such as `AGENTS.md` | `<cwd>/.agents/skills/` | — |
| `bot` | Bot `AGENTS.md` and `AGENTS.local.md` | Bot `skills/` plus extra manifest paths | Bot `tools/` plus extra manifest paths |
| `repo` | Saved repository `AGENTS.md` | Saved repository `skills/` | Saved repository `tools/` |

Each `context` value is a boolean. Each `skills` value can be `true` for all, `false` or `[]` for none, or a list of immediate directory names containing `SKILL.md`. Each `tools` value applies to `bot` and `repo`: `true` for all, `false` or `[]` for none, or a list of tool names. Paths and globs are invalid here. Lists replace earlier lists. An unmatched list loads nothing from that scope.

Settings apply by scope from defaults to the **exact bot reference** to the [team role](teams.md#local-role-bindings). To filter `tools:reviewer`, use that full key. Omitted fields keep their prior values. Project skills default to discovery outside the bot's home workspace when `inheritCwdContext` is enabled. An explicit `skills.cwd` also works inside it.

Run `bots resolve reviewer --cwd . --json`. Check `config.sources`, `cliCommand.context.promptFiles`, `skillPaths`, `skillEntries` and `missingSkillPaths`. The session rules always load first. `--no-repo` skips both saved repository sources. Pi uses `--no-skills` plus explicit paths. Codex receives a tagged composed prompt whose `<available_skills>` index lists each selected skill's name, description and `SKILL.md` path, and directs progressive reading through `bots skills read <name>`. AGY composes a tagged prompt without `<available_skills>`, mirrors every visible Skill as physical files under normalized `<bundleDir>/.agents/skills/<folder>/` directories for native discovery, writes session hooks and a non-sensitive context snapshot under `<bundleDir>/.agents/`, and splits prompts over 20,000 bytes into `layers/layer-N/AGENTS.md` added through `--add-dir`. Check `cliCommand.notes` for capability degradation messages.

## Skills and tools

A bot can carry both Skills and Tools. Skills come from the Bot's `skills/`, extra `bot.jsonc` `skills` paths, saved repository `skills/`, `<cwd>/.agents/skills/` and selected team skills. `bots skills ls [--json]` lists the same visible set that `bots resolve` composes, with `name`, `source`, `description`, `location` and relative `files`. Use `bots skills read <name> [subpath] [--json]` to read `SKILL.md` or a relative file inside a visible Skill. Reads reject filtered Skills, `..` segments, absolute paths and symlink escapes.

Tools come from controlled `.herdr-bots/` layers only:

| Layer | Discovery | Selection |
| --- | --- | --- |
| role | `<teamDir>/tools/` entries referenced by a path in `team.jsonc` `roles.<role>.tools`, plus matching names | Assigned by the current role |
| team | `<teamDir>/tools/*.{ts,mts,mjs,js}` and `*.local.*` | `team.jsonc` `roles.<role>.tools` names; omitted means no team tools |
| bot | `<botDir>/tools/*.{ts,mts,mjs,js}` and `*.local.*`, plus `bot.jsonc` `tools` path entries | `config.local.jsonc` `tools.bot` |
| repo | `<repoMemoryDir>/tools/*.{ts,mts,mjs,js}` and `*.local.*` | `config.local.jsonc` `tools.repo` |

Priority runs `role/team > bot > repo`; `*.local.*` overrides the same tool name within a layer, and same-layer duplicates fail closed. Each tool module default-exports a plain object or a zero-import factory `(s) => ({ ... })` using the schema builder `s` (`s.object`, `s.string`, `s.number`, `s.integer`, `s.boolean`, `s.enum`, `s.array`, `.describe`, `.optional(default?)`). `name` matches `^[a-z0-9][a-z0-9_-]*$` and defaults to the normalized file name; `description` is a single-line summary; `mode` is `ro` or `rw` (omitted means the conservative `rw`); `inputSchema` is a standard JSON Schema object (`type: "object"`); `run(input, ctx)` returns a JSON-serializable value or string. Tool files load with native Node `import()` for `.ts`, `.mts`, `.mjs` and `.js`. Extra `bot.jsonc` `tools` paths and team role `tools` paths must be relative to the bot or team directory and stay inside that controlled directory; absolute paths, `..` segments and symlink escapes are rejected. Keep module top-level code and the factory `(s) => ...` side-effect free: `bots resolve`, `bots tools ls/show` and `bots doctor` import modules to read metadata, while tool execution happens only through `bots tools run`.

```ts
export default (s) => ({
  name: "list_notes",
  description: "List note files in the working directory",
  mode: "ro",
  inputSchema: s.object({ limit: s.integer().optional(20) }),
  async run(input, ctx) {
    return { cwd: ctx.cwd, limit: input.limit, home: ctx.home };
  },
});
```

```sh
bots skills ls --json
bots skills read code-review references/checklist.md
bots tools ls --json
bots tools ls --all --json
bots tools show list_notes --json
bots tools run list_notes --arg limit=5 --json
bots tools run list_notes --input - --json < input.json
bots resolve worker --cwd . --json
```

`ctx` contains `{ home, cwd, bot, team, role, runId, mode, boardUrl, hcTerminalId }`. `--arg key=value` converts values using the property schema (string, number, integer, boolean, array, JSON object/value); `--input <json|->` accepts an object literal or stdin and is exclusive with `--arg`. `--json` prints `{ ok: true, tool, mode, data }` on success and `{ ok: false, tool, error }` with exit code 1 on failure. A `ro` session hides and blocks every `rw` tool; `bots tools ls --all` and `bots resolve --json` mark them with reasons. Outside a session pass `--bot <ref>` or `--team <team> --role <role>` plus `--cwd`, `--home`/`-g` and optional `--mode`.

`bots resolve --json` lists `tools.available`, `tools.blocked`, `tools.filtered`, `tools.missingToolPaths` and `skills` without writing runtime files. Launched sessions receive a compact `<available_tools>` index (name, mode, description); AGY and Codex render it into the composed prompt and Pi appends a materialized prompt slice at launch. Inspect full schemas on demand through `bots tools show <name>`. `bots setup` refreshes offline authoring types at `.herdr-bots/runtime/types/tool.d.ts`, and `bots doctor` validates configured tool modules alongside other checks.

## Call a peer bot

Suppose the neighboring project `../tools` owns the reviewer. From the caller project root, preview `bots resolve ../tools:reviewer --cwd . --json`. A direct relative path starts at the invoking directory. For a stable alias, add this to the caller's `.herdr-bots/peers.jsonc`.

```jsonc
{
  "$schema": "./runtime/schemas/peers.schema.json",
  "peers": { "tools": "../tools" }
}
```

Shared alias paths start at the workspace root. In `.herdr-bots/config.local.jsonc`, set top-level `peers` to override individual aliases locally; relative paths in workspace configuration files resolve from the workspace root, while those in external `extends` files resolve from that file's directory. Later `extends` layers override earlier ones by alias without replacing the whole table. Confirm the target with `bots peers` and `bots resolve tools:reviewer --cwd . --json`. Launch with `bots run tools:reviewer --cwd .`.

- The peer supplies the bot manifest, instructions, memory and skills. Inspect `bot.dir`.
- The caller supplies filters, trust, launch settings and adapters. Use the exact reference `tools:reviewer` for a peer override. Check it with `bots config tools:reviewer`.
- The target cwd supplies project rules. The caller holds managed sessions under `.herdr-bots/runtime/sessions/`.

## Save memory

Use durable notes that will help a later session. Keep credentials, personal information and one-off task notes out of memory.

| Scope | Inspect first | Destination |
| --- | --- | --- |
| Target repository across bots and worktrees | `bots repo path --repo .` | Caller `.herdr-bots/repos/<repo-path>/AGENTS.md`, keyed by the main checkout |
| One bot across projects | `bots memory path reviewer` | Selected bot's `AGENTS.local.md` |
| Shared role instructions | `bots doc read reviewer` | Bot `AGENTS.md` in its owning workspace |

Automatic repository memory lookup skips targets inside the caller's workspace. To use saved notes for the current project, specify `--repo .` on both memory commands and the launch. Preview with `bots resolve reviewer --cwd . --repo . --json` and check `repoContext.dir`. For external targets, a peer's existing repository memory can supply the context when the caller has none.

Read existing content before writing. `write` replaces it by default. Supply `--content` or stdin and use `--append` for additions. For example, `bots memory write reviewer --append --content "Include a reproducer for each regression."` adds a bot note. Verify with `bots memory read reviewer`. Custom filenames passed to `bots memory write --file` must match `*.local.*`.

If only `memory.local.md` exists, it remains active. `bots setup --migrate` backs it up under `runtime/` and renames it in shared and private bot directories. If both files exist, `AGENTS.local.md` wins and both stay in place. Restart affected sessions.

### What to commit

Share portable bot and team definitions, `.herdr-bots/.gitignore` and optional portable aliases or adapters. The workspace ignores `runtime/`, `bots.local/`, `teams.local/` and `*.local.*`. Check `repos/` before committing. Use `bots setup --ignore-repos` for private notes and verify any previously tracked files separately.

## IDE completion

Rerun `bots setup` after updating the Skill to refresh offline schemas. Paths are relative to the file that declares `$schema`.

| File under `.herdr-bots/` | `$schema` |
| --- | --- |
| `config.local.jsonc` | `./runtime/schemas/config.schema.json` |
| `bots/<name>/bot.jsonc` and private equivalents | `../../runtime/schemas/bot.schema.json` |
| `teams/<name>/team.jsonc` and private equivalents | `../../runtime/schemas/team.schema.json` |
| `peers.jsonc` | `./runtime/schemas/peers.schema.json` |

## Board integration

Top-level `bots run` / `bots team run` auto-enable the single-instance board when local `hc` is available and pass `BOTS_BOARD_URL` (child derivations keep their original parent). Set `"board": false` in `bot.jsonc` (or under `defaults`, `bots[ref]` or `roles[team/role]` in `config.local.jsonc`) or pass `--no-board` to opt out; `"board": true` and `--board` force it. `bots resolve` stays read-only and previews the planned mount and link metadata. See [Kanban and ask board](board.md).
