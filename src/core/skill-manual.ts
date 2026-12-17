const adapterGuide = new URL(
  import.meta.url.endsWith(".mjs")
    ? "../references/how-to-adapt-new-cli.md"
    : "../../skills/herdr-bots/references/how-to-adapt-new-cli.md",
  import.meta.url
);

export const BOTS_SKILL_MANUAL = `# bots manual (herdr-bots)

\`bots\` manages self-contained \`.herdr-bots/\` workspaces, three-layer context composition (\`cwd + bot + repo\`), cross-repo peer bot calls, and local memory for \`herdr-core\` (\`hc\`).

## Running the CLI

From the project root, use \`./.herdr-bots/bin/bots\` after running \`bash .agents/skills/herdr-bots/scripts/install.sh\`, or skip installation with \`node .agents/skills/herdr-bots/scripts/bots.mjs\`. User skills and \`install.sh --global\` default to \`~/.local/bin/bots\`.

Inside agents, use \`bots\` directly. Both \`run\` and \`coord\` prepend the caller’s \`.herdr-bots/runtime/bin/\` to the child’s \`PATH\` and set \`HERDR_BOTS_HOME\`. The shim uses the same Node and CLI across repositories, worktrees and \`hc run --bg\`. Previews leave it untouched.

## Workspace Layout (\`.herdr-bots/\`)

Every repository initialized with \`bots setup\` is completely self-contained (zero global config, zero edits to host root \`.gitignore\`):

\`\`\`text
<repo>/.herdr-bots/
├── .gitignore              # Self-contained ignore rules: routing.jsonc, bin/, runtime/, bots.local/, *.local.* (+ repos/ if --ignore-repos)
├── bin/bots                # Optional project CLI link (ignored)
├── adapters/<cli>.mjs      # Shared adapter or ignored <cli>.local.mjs override
├── bots/<name>/            # Tracked shared bots (bot.jsonc, AGENTS.md, skills/, optional memory.local.md)
├── bots.local/<name>/      # Machine-local private bots (ignored; overrides bots/<name>/)
├── repos/<repo-path>/      # Cross-session memory & local skills for external target repos (AGENTS.md, skills/)
├── peers.jsonc             # Optional tracked peer aliases { "peers": { "coord": "../coordinator-home" } }
├── peers.local.jsonc       # Optional machine-local peer aliases (ignored; overrides peers.jsonc)
├── config.example.jsonc    # Shared configuration template
├── config.local.jsonc      # Ignored routing, defaults and per-bot overrides
└── runtime/                # CLI shim, sessions & composed prompt cache (ignored)
\`\`\`

## Local configuration

Edit the caller's \`.herdr-bots/config.local.jsonc\`. Use \`extends\` for one or more parent files, \`routes\` for task types, \`defaults\` for context and skills, and \`bots.<name>\` for overrides. The following example enables one project skill for the reviewer.
\`\`\`jsonc
{
  "extends": "./config.example.jsonc",
  "defaults": { "skills": { "cwd": false } },
  "bots": { "reviewer": { "route": { "cli": "pi" }, "skills": { "cwd": ["code-review"] } } }
}
\`\`\`
- Later files replace entire route entries and individual context/skills scopes. Inspect \`config.chain\`, \`config.sources\` and \`route.routingFile\` with \`bots resolve <bot-ref> --json\`.
- For legacy routing.jsonc and top-level filters, run \`bots doctor\` and \`bots setup --migrate\`. Existing local settings are backed up under runtime/. The old routing file remains available to other workspaces.
- Scopes: \`cwd\` (working directory), \`bot\` (role), \`repo\` (saved repo memory). Each \`context\` value is boolean. Each \`skills\` value is true, false, or an array of skill directory names ([] disables the source).
- Exact \`bots["<bot-ref>"]\` settings override workspace defaults by scope. Omitted scopes preserve discovery defaults. Check the selected paths with \`bots resolve <bot-ref> --cwd <dir>\`. Native discovery varies by CLI.
- \`bots setup\` refreshes offline JSON schemas in \`runtime/schemas/\` and preserves existing settings.

## Home Resolution Order (Zero Global State)

1. \`--home <dir>\` CLI flag (also accepts paths ending with \`.herdr-bots\`, e.g. \`~/.config/.herdr-bots\`)
2. Process-scoped \`$HERDR_BOTS_HOME\` (automatically propagated into every bot launched by \`bots run\`, including \`--bg\` over \`hc\`)
3. Nearest ancestor of current \`cwd\` containing \`.herdr-bots/\`

## Cross-Repo Bot Addressing (\`<bot-ref>\`)

- \`reviewer\` — bot in current workspace
- \`coord:reviewer\` — bot in peer alias \`coord\` from \`.herdr-bots/peers.jsonc\` or \`peers.local.jsonc\`
- \`../coordinator-home:reviewer\` or \`~/.config/.herdr-bots:reviewer\` — bot in an explicit workspace path

## Write Permission Boundary (by caller \`cwd\`)

- **Tracked \`bots/<name>/\` writes** (\`bots doc write\`, \`bots init\` without \`--local\`): permitted **only** when invoked from inside the repository that owns that bot.
- **Local memory writes** (\`bots memory write\` -> \`memory.local.md\`, \`bots repo write\` -> \`.herdr-bots/repos/\`): permitted from any workspace.

## CLI adapters

Use \`bots adapters --json\` to inspect names, binaries, sources and capabilities. The caller's workspace adapters override built-ins. Review these modules before discovery or dry runs because Node executes their code. See [How to adapt a new CLI](${adapterGuide.href}) for the contract and examples.

## Commands

\`\`\`sh
bots setup [--home <dir>] [--extends <configPath> | --migrate] [--ignore-repos] [--with-coordinator]
bots coord [--cwd <dir>] [--bot <bot-ref>] [--resolve] [--bg ...]
bots ls [--home <dir>] [--json]
bots peers [--home <dir>] [--json]
bots adapters [--home <dir>] [--json]
bots doctor [--home <dir>] [--json]

bots resolve <bot-ref> [--cwd <dir>] [--repo <path> | --no-repo] [--bg] [--scope <slug>] [--brief <file>] [--fallback [N]] [--json]
bots run <bot-ref> [--cwd <dir>] [--repo <path> | --no-repo] [--mode ro|rw] [--cli <c>] [--model <m>] [--fallback [N]]
bots run <bot-ref> --bg --cwd <worktree> --scope <slug> --brief <abs-brief-path> [--name <t>] [--task "<summary>"]

bots repo ls [--json]
bots repo path [--cwd <dir> | --repo <path>] [--json]
bots repo read [--cwd <dir> | --repo <path>] [--file AGENTS.md]
bots repo write [--cwd <dir> | --repo <path>] [--file AGENTS.md] [--append] [--content "..."]

bots memory path [<bot-ref>] [--file memory.local.md]
bots memory read [<bot-ref>] [--file memory.local.md]
bots memory write [<bot-ref>] [--file memory.local.md] [--append] [--content "..."]

bots init <name> [--template coordinator] [--local] [--task-type <type>] [--mode ro|rw] [--spawn allowed|forbidden] [--description "<text>"]
bots doc read <bot-ref> [--file AGENTS.md]
bots doc write <bot-ref> [--file AGENTS.md] [--append] [--content "..."]
\`\`\`
`;
