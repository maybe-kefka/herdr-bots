# Adapt a coding CLI

An adapter turns a resolved launch plan into executable arguments. Add one ESM module in the caller workspace; review adapter code before discovery/preview because Node imports it with caller permissions. Keep module imports and `build` side-effect free and silent on stdout.

## Check the CLI and choose a module

Verify in a disposable directory: two turns in an hc terminal (stay attached, accept a second `hc send`), directory control (`input.cwd`), provider/model/thinking without touching auth/`HOME`/global config, prompt/skill filtering (`bot.inheritCwdContext`, limits in `notes`), and `ro` restrictions. For `"cli": "acme"`, first match wins: `.herdr-bots/adapters/acme.local.mjs`/`.js`, `acme.mjs`/`.js`, then bundled `scripts/adapters/acme.mjs` (or `dist/adapters/acme.js`); prefer `.mjs`/`.js` and keep bundled modules self-contained. An adapter default-exports `{ name, binary, capabilities, build }`.

Test on a private bot: `bots init acme-check --local --mode ro`, select `launch: { cli: "acme", provider, model, thinking }`, inspect `bots adapters --json`, `bots resolve acme-check --cwd . --ephemeral --json`, a `--bg --async` preview and `bots doctor --json`. Expect a workspace adapter row, read-only/instruction/skill/session args and `hcCommand`; `resolve` works without the binary while `doctor` fails `cli:acme` until available. Live: run the preview as `bots run`, verify cwd/first reply, send `hc send "$TARGET" "List the instruction files you received"`, and clean up owned targets.

## Module contract

Match `name` to the key. Use an executable name or absolute path for `binary`. Optional `probe(binary)` returns path/diagnostic/`null`. Capabilities include `provider`, `model`, `thinking`, `prompt-files`, `prompt-file`, `skills`, `skill-index`, `sessions`, `ephemeral`, `tool-exclusions`, `cwd-context-control`, `add-dir`, `plan-mode`, `read-only-sandbox`, [`session-observability`](adapters.md) and trust below.

`build(input)` returns `{args,sessionsDir?,composedPrompt?,inlinePromptFiles?,toolIndexFiles?,notes?,env?,rulesDelivered?}`. Report unsupported capabilities and missing Skills in `notes`. Use non-secret `env` defaults and isolated `launch.env`. `command` overrides the executable. Append `launch.args`, then runtime args after `--`. Reject NUL, ephemeral continuation and managed trust, permission, sandbox, tool, model, context and session flags.

Inputs include `launchId`, `continuingSession`, `sessionProfile`, `hasTaskEnvelope` (background task/brief), `trust`, `team?`, `bot`, `launch`, `mode`, `cwd` (caller or `--cwd`), `repoContext`, `sessionsDir`, `ephemeral`, `home`, `assetsDir`, `boardEnabled`, `context` with ordered `promptFiles` (session → bot → repo → team → role, shared first), filtered `skillPaths`, `missingSkillPaths` and resolved tools (name, mode, description).

`resolve` plans `sessionRulesPath` and fails without rules delivery. `run` atomically writes the first file by profile/rules hash. For inline prompts and AGY use in-memory `sessionRules` including `<session_context>` and `<session_rules>`.

- Pass paths in order plus `planToolIndex()` for `<available_tools>` (Pi `--append-system-prompt`). Return `ToolIndexPlan` via `toolIndexFiles`.
- For one file use `planSinglePromptFile()`, pass `path` and return `composed`. Options `{always:true,includeSkills:!capabilities.includes("skills")}` produce `<herdr_bots_context>`, `<available_skills>` with `bots skills read <name>` and `<available_tools>`. `ComposedPromptPlan` includes `outputPath,sources,skills?,tools?: ToolIndexEntry[],resourceCopies?,promptLayers?,generatedFiles?`. Inline via `renderComposedPrompt(plan)`, `inlinePromptFiles` for pointers, `rulesDelivered:true` for encoded prompts.
- `layout:"agy"` filters native `AGENTS.md`, splits over 20,000 bytes and passes `composed/agy-<hash>/` and `layers/layer-N` via `--add-dir`. Mirror `.agents/skills/`. Generate `.agents/{hooks,session-context}.json` via `generatedFiles`. Run `assetsDir/agy-hook.mjs` on `PreToolUse`. Include session context and filtered source digest in `bundleKey`.

## Native tool boundaries

Keep native CLI scheduling and delegation behind `bots`: Codex always passes `--disable multi_agent`; Pi excludes native `*subagent*` tools by default; AGY registers its `PreToolUse` hook (`agy-hook.mjs`) to block `invoke_subagent`/`define_subagent`/`run_workflow`/`swarm` (native subagent/workflow), `ask_question`, `schedule`, `run_command` with `IsDaemon` strictly `true`, `write_file`/`edit_file` carrying `ArtifactMetadata` (native artifact), and bare `hc run` launches of Pi/AGY/Codex, pointing to `bots ask`/`bots exec`/`bots artifact` while ordinary commands and file edits keep their permissions. Session rules state the same boundary.

## Per-launch project trust

Declare `project-trust` (grants/denials) or `project-trust-grant` (grants only). `inherit` maps to no flag; Pi maps `always`/`never` to `--approve`/`--no-approve`; AGY grants one session for canonical cwd via `--settings.trustedWorkspaces`; Codex marks cwd `trusted`/`untrusted` per launch without touching `~/.codex/config.toml`. Unsupported grants warn and become `inherit`; unsupported denials fail before `build`. Verify with [trusted roots](install-and-setup.md#project-trust), fallback and workspace override.