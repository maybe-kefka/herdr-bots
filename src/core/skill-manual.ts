const references = new URL(
  import.meta.url.endsWith(".mjs") ? "../references/" : "../../skills/herdr-bots/references/",
  import.meta.url
);
const adapterGuide = new URL("how-to-adapt-new-cli.md", references);
const teamGuide = new URL("choosing-a-team.md", references);

export const BOTS_SKILL_MANUAL = `# bots manual (herdr-bots)

\`bots\` manages self-contained \`.herdr-bots/\` workspaces, three-layer context composition (\`cwd + bot + repo\`), cross-repo peer bot calls, and local memory for \`herdr-core\` (\`hc\`).

## Running the CLI

From the project root, add the complete Skill (for example \`.agents/skills/herdr-bots/\`) and run the packaged CLI directly with Node: \`node .agents/skills/herdr-bots/scripts/bots.mjs <command>\`. Project-level installation is zero-install: there is no project installer, no project bin, no project \`npm install -D\` step and no \`npx\` download path; the Skill is self-contained with zero dependencies. On Windows run the same direct \`node <skill-dir>\\scripts\\bots.mjs\` form from cmd or PowerShell and quote paths containing spaces. \`.herdr-bots/\` is still the workspace directory; \`bots setup\` only initializes it and never writes host manifests, lockfiles, node_modules, project bins or global directories. Existing old \`.herdr-bots/bin/bots\` entries are left untouched for manual migration. In the herdr-bots development repository, \`npm run bots -- <command>\` uses \`scripts.bots\` and local \`npx --offline --no --ignore-scripts bots <command>\` uses \`bin.bots\`; both resolve to \`skills/herdr-bots/scripts/bots.mjs\`. Ordinary projects still copy the complete Skill and run its Node entry (\`node <Skill>/scripts/bots.mjs\`).

Inside agents, use \`bots\` directly. \`console\`, \`coord\` and \`run\` prepend the caller’s \`.herdr-bots/runtime/bin/bots\` to the child’s \`PATH\` and set \`HERDR_BOTS_HOME\`. The internal runtime shim uses the same Node and CLI across repositories, worktrees and \`hc run --bg\`; on Windows it creates the POSIX shim \`bots\`, the code-page-independent \`bots.cmd\` and its internal ASCII helper \`herdr-bots-launcher.ps1\`, preserving console state, arguments, cwd and exit codes. Previews leave the shim untouched.

A global \`bots\` command is optional and independent of workspace selection. Only install it when you want the command available outside a project; use the local Skill directory as a private zero-dependency npm package: \`npm install -g --install-links <local Skill directory>\`, update by rerunning that command from the updated Skill, and uninstall with \`npm uninstall -g herdr-bots\`. The package is private with no install hooks. \`--install-links\` copies the package into the npm prefix so the installed entry keeps working after the source Skill is moved or deleted and uninstalls cleanly; a plain local directory install may symlink the source, break after moving it and leave a dangling bin link on uninstall. Offline \`npm pack\` plus installing the local \`.tgz\` is an equivalent copy. npm global scope only controls command availability; workspace selection stays independent through \`--home\`, \`-g/--global\` (personal workspace \`~/.herdr-bots/\`), \`$HERDR_BOTS_HOME\` or ancestor discovery. Before a global npm install, inspect \`npm prefix -g\` for existing launchers (Unix \`bin/bots*\`; Windows \`bots\`/\`bots.cmd\`/\`bots.ps1\` in the prefix root) and package directories (Unix \`lib/node_modules/herdr-bots\`; Windows \`node_modules/herdr-bots\`): a fresh install reports EEXIST and preserves a hand-written launcher (and a foreign package directory alongside it), while a foreign package directory alone or an edited launcher on update may be replaced/overwritten (verified on npm 11), so back up or move conflicts first and never use \`--force\`. Legacy development artifacts or old project entries are not removed automatically; inspect, back up and remove them manually before switching.

## Global Entry, Personal Workspace and Project Workspace

Three separate choices are involved:
- The **global executable entry** is an optional local npm package installed with \`npm install -g --install-links <Skill dir>\` (removed with \`npm uninstall -g herdr-bots\`). It only makes the CLI reachable; npm global installation scope does not select a workspace.
- The **personal workspace** is \`~/.herdr-bots/\`, selected explicitly with \`-g\` or \`--global\` on home-capable commands: \`setup\`, \`ls\`, \`peers\`, \`adapters\`, \`doctor\`, \`init\`, \`repo\`, \`memory\`, \`doc\`, \`resolve\`, \`run\`, \`console\`, \`coord\` and \`team\` subcommands. It holds independent config, bots, teams, memory, sessions and repo docs. This \`-g/--global\` CLI flag is separate from npm's \`-g\` install scope.
- A **project workspace** is \`<project>/.herdr-bots/\`, created with \`bots setup\` (or \`node <skill>/scripts/bots.mjs setup\`); no project bin or installer is required.

## Workspace Layout (\`.herdr-bots/\`)

Every repository initialized with \`bots setup\` is completely self-contained (zero global config, zero edits to host root \`.gitignore\`):

\`\`\`text
<repo>/.herdr-bots/
├── .gitignore              # Self-contained ignore rules: routing.jsonc, bin/, runtime/, bots.local/, teams.local/, *.local.* (+ repos/ if --ignore-repos)
├── adapters/<cli>.mjs      # Shared adapter or ignored <cli>.local.mjs override
├── bots/<name>/            # Tracked shared bots (bot.jsonc, AGENTS.md, skills/, optional AGENTS.local.md)
├── teams/<name>/           # team.jsonc, AGENTS.md, roles/, skills/ and contracts
├── teams.local/<name>/     # Private teams override entire shared teams
├── bots.local/<name>/      # Machine-local private bots (ignored; overrides bots/<name>/)
├── repos/<repo-path>/      # Cross-session memory & local skills for external target repos (AGENTS.md, skills/)
├── peers.jsonc             # Optional tracked peer aliases { "peers": { "coord": "../coordinator-home" } }
├── peers.local.jsonc       # Optional machine-local peer aliases (ignored; overrides peers.jsonc)
├── config.example.jsonc    # Shared configuration template
├── config.local.jsonc      # Ignored routing, defaults and per-bot overrides
└── runtime/                # CLI shim, sessions & composed prompt cache (ignored)
\`\`\`

The personal workspace uses the same layout at \`~/.herdr-bots/\`. Project workspaces need no installed CLI entry; agents inside a session receive the internal runtime shim at \`.herdr-bots/runtime/bin/\` on \`PATH\`. An optional npm global install lives in the user's npm prefix and is independent of every workspace. Old project \`bin/\` entries and legacy global artifacts from earlier development builds are left in place for manual migration.

## Optional repository scripts during setup

The setup agent inspects the workspace root package.json scripts and packageManager or lockfile without executing scripts. Skip projects without a usable script mechanism. Reuse an equivalent entry and give its actual command. For a forwarding script named bots, use npm run bots -- console or pnpm run bots console, yarn run bots console or bun run bots console as appropriate. Append --resolve for a preview. A script already targeting console takes no extra console argument.

Otherwise show the target file, unused name, exact command (for example "bots": "node .agents/skills/herdr-bots/scripts/bots.mjs") and launch syntax. Ask the user and wait for explicit consent before editing. Preserve conflicting names, hooks and unrelated content. No reply means no edit. The setup CLI stays non-interactive and leaves host manifests and scripts alone.

## Console and Coordinator

Bare bots prints help. Run bots setup --with-console or bots setup --with-coordinator independently or combine the flags. \`-g/--global\` initializes or starts them in the personal workspace. Existing bot directories, personal instructions and session history are preserved. Start a fresh session to load changed instructions. Both shortcuts default to the current directory. Preview with --resolve --json. Pi keeps runtime/sessions/console and runtime/sessions/coordinator separate. Set bots.console.route and bots.coordinator.route in config.local.jsonc for machine preferences.

Console clarifies intent, authority and acceptance criteria. With permission, dispatch directly to one executor, Coordinator or a team leader and yield after queueing. Verify the direct report and return gaps to the same owner. Coordinator reads the target repository rules, selects L0–L3 by risk, executes directly or organizes authorized work. Reply to the verified existing owner with hc send. Never relay the same assignment recursively.

## Teams

[Choosing a team](${teamGuide.href}) covers when to split work, a two-role example, contract checks and partial handoffs. Already in a team? Skip setup and use [First assignment](${teamGuide.href}#first-assignment) with an allowed role in the current run.

A team binds bots to roles. Use bots team resolve <team> --all --json for a read-only summary of roles, routes, modes, spawn lists and trust at one cwd. Preview individual assignments with their exact cwd and flags. Start at the leader. In a team session check BOTS_CURRENT_TEAM, BOTS_CURRENT_ROLE, BOTS_TEAM_RUN_ID, BOTS_TEAM_DIR and BOTS_TEAM_SPAWN. Only dispatch allowed roles. Preview with the same flags before launching. The caller's teams.<team>.roles.<role> may override bot, route, context and skills. Role skills in team.jsonc select explicit team skill directories. Team and role AGENTS.md and optional AGENTS.local.md are appended after normal context.
Bot-local instructions prefer AGENTS.local.md. Existing memory.local.md stays active until explicit setup --migrate backs it up and renames it. If both exist, only AGENTS.local.md is loaded.

## Asynchronous handoff

Every Bot receives bundled session rules before optional instructions. Inspect the [session] prompt in a preview. Context and skill filters leave these rules in place.
Use --bg --async with --brief or --task for delegated work. Preview with the same flags. A successful launch prints target and watcher IDs and delivery=pending. Add --json on both calls for a preview followed by a detailed queue receipt with scope, owner, team, actual runId, role, bot, mode, cwd, trust, selected route and queuedAt (UTC). Top-level preview IDs are provisional. Record the launch receipt and yield the user terminal. Finish and verify files before reporting. Keep receipts separate from those files. The watcher waits for readiness and sends once. Startup delivery=blocked keeps the watcher alive for --blocked-timeout seconds (default 300). Resolve the prompt in the original terminal and let the watcher send on idle. Check sent, failed or unknown and the watcher output on notification. Verify original state before resending.
Inside hc, delivery-only watchers stay silent on success and send [DISPATCH] on failure. Accept the direct assignee’s verified result or escalated blocker. Team leaders own internal handoffs. Only when a direct assignee lacks a reply channel, repeat --watch <file> for agreed new handoff files in existing directories. After delivery the file watcher exits on the first nonempty file, blocked/error state or target exit. Without files it ends after delivery. Verify evidence and clean up both owned terminals. Normal --bg retains synchronous task delivery.

## Local configuration

Edit the caller's \`.herdr-bots/config.local.jsonc\`. Use \`extends\` for one or more parent files, \`routes\` for task types, \`defaults\` for context and skills, and \`bots.<name>\` for overrides. The following example enables one project skill for the reviewer.
\`\`\`jsonc
{
  "extends": "./config.example.jsonc",
  "defaults": { "skills": { "cwd": false } },
  "bots": { "reviewer": { "route": { "cli": "pi" }, "skills": { "cwd": ["code-review"] } } }
}
\`\`\`
- Project trust: set trustedRoots in the caller config to directories you trust, relative to the declaring file or absolute. Later lists replace earlier ones. defaults.trust, exact bot trust, then team role trust select inherit (roots, then CLI default), always (all cwd) or never (skip gated resources). Pi uses --approve or --no-approve for this process only. Inspect cliCommand.trust and bots doctor. Native-only adapters warn on grants and reject never. Tool approval, ro mode and sandbox stay separate.
- Later files replace entire route entries and individual context/skills scopes. Inspect \`config.chain\`, \`config.sources\` and \`route.routingFile\` with \`bots resolve <bot-ref> --json\`.
- For legacy routing.jsonc and top-level filters, run \`bots doctor\` and \`bots setup --migrate\`. Existing local settings are backed up under runtime/. The old routing file remains available to other workspaces.
- Scopes: \`cwd\` (working directory), \`bot\` (role), \`repo\` (saved repo memory). Each \`context\` value is boolean. Each \`skills\` value is true, false, or an array of skill directory names ([] disables the source).
- Exact \`bots["<bot-ref>"]\` settings override workspace defaults by scope. Omitted scopes preserve discovery defaults. Check the selected paths with \`bots resolve <bot-ref> --cwd <dir>\`. Native discovery varies by CLI.
- \`bots setup\` refreshes offline JSON schemas in \`runtime/schemas/\` and preserves existing settings.

## Home Resolution Order (Zero Implicit Global State)

1. Explicit \`--home <dir>\` or \`-g/--global\` (mutually exclusive; \`-g/--global\` selects \`~/.herdr-bots/\`). Paths ending with \`.herdr-bots\`, e.g. \`~/.config/.herdr-bots\`, resolve to their parent workspace.
2. Process-scoped \`$HERDR_BOTS_HOME\` (automatically propagated into every bot launched by \`bots run\`, including \`--bg\` over \`hc\`)
3. Nearest ancestor of current \`cwd\` containing \`.herdr-bots/\`; the personal workspace at \`~/.herdr-bots/\` is skipped for ordinary projects and selected implicitly only from inside \`~/.herdr-bots/\`

## Cross-Repo Bot Addressing (\`<bot-ref>\`)

- \`reviewer\` — bot in current workspace
- \`coord:reviewer\` — bot in peer alias \`coord\` from \`.herdr-bots/peers.jsonc\` or \`peers.local.jsonc\`
- \`../coordinator-home:reviewer\` or \`~/.config/.herdr-bots:reviewer\` — bot in an explicit workspace path

## Write Permission Boundary (by caller \`cwd\`)

- **Tracked \`bots/<name>/\` writes** (\`bots doc write\`, \`bots init\` without \`--local\`): permitted **only** when invoked from inside the repository that owns that bot. For the personal workspace, this means inside \`~/.herdr-bots/\`, not anywhere under the home directory.
- **Local memory writes** (\`bots memory write\` -> \`AGENTS.local.md\`, \`bots repo write\` -> \`.herdr-bots/repos/\`): permitted from any workspace.

## CLI adapters

Use \`bots adapters --json\` to inspect names, binaries, sources and capabilities. The caller's workspace adapters override built-ins. Review these modules before discovery or dry runs because Node executes their code. See [How to adapt a new CLI](${adapterGuide.href}) for the contract and examples.

## Commands

\`\`\`sh
bots setup [--home <dir> | -g|--global] [--extends <configPath> | --migrate] [--ignore-repos] [--with-console] [--with-coordinator]
bots team ls [--home <dir> | -g|--global] [--json]
bots team show <team> [--home <dir> | -g|--global] [--json]
bots team init <team> [--home <dir> | -g|--global] [--bot <bot-ref>] [--local]
bots team resolve <team> [--home <dir> | -g|--global] [--role <role> | --all] [--cwd <dir>] [--json]
bots team run <team> [--home <dir> | -g|--global] [--cwd <dir>] [--bg [--async [--json]] ...]
bots resolve --role <role> [--home <dir> | -g|--global] [--cwd <dir>] [--bg ...] [--json]
bots run --role <role> [--home <dir> | -g|--global] [--cwd <dir>] [--bg [--async [--json]] ...]
bots console [--home <dir> | -g|--global] [--cwd <dir>] [--bot <bot-ref>] [--resolve] [--json] [--bg ...]
bots coord [--home <dir> | -g|--global] [--cwd <dir>] [--bot <bot-ref>] [--resolve] [--json] [--bg ...]
bots ls [--home <dir> | -g|--global] [--json]
bots peers [--home <dir> | -g|--global] [--json]
bots adapters [--home <dir> | -g|--global] [--json]
bots doctor [--home <dir> | -g|--global] [--json]

bots resolve <bot-ref> [--home <dir> | -g|--global] [--cwd <dir>] [--repo <path> | --no-repo] [--bg] [--scope <slug>] [--brief <file>] [--fallback [N]] [--json]
bots run <bot-ref> [--home <dir> | -g|--global] [--cwd <dir>] [--repo <path> | --no-repo] [--mode ro|rw] [--cli <c>] [--model <m>] [--fallback [N]]
bots run <bot-ref> --bg [--async [--json] [--blocked-timeout <seconds>] [--watch <file>...]] --cwd <worktree> --scope <slug> --brief <abs-brief-path> [--name <t>] [--task "<summary>"]

bots repo ls [--home <dir> | -g|--global] [--json]
bots repo path [--home <dir> | -g|--global] [--cwd <dir> | --repo <path>] [--json]
bots repo read [--home <dir> | -g|--global] [--cwd <dir> | --repo <path>] [--file AGENTS.md]
bots repo write [--home <dir> | -g|--global] [--cwd <dir> | --repo <path>] [--file AGENTS.md] [--append] [--content "..."]

bots memory path [<bot-ref>] [--home <dir> | -g|--global] [--file AGENTS.local.md]
bots memory read [<bot-ref>] [--home <dir> | -g|--global] [--file AGENTS.local.md]
bots memory write [<bot-ref>] [--home <dir> | -g|--global] [--file AGENTS.local.md] [--append] [--content "..."]

bots init <name> [--home <dir> | -g|--global] [--template console|coordinator] [--local] [--task-type <type>] [--mode ro|rw] [--spawn allowed|forbidden] [--description "<text>"]
bots doc read <bot-ref> [--home <dir> | -g|--global] [--file AGENTS.md]
bots doc write <bot-ref> [--home <dir> | -g|--global] [--file AGENTS.md] [--append] [--content "..."]
\`\`\`
`;
