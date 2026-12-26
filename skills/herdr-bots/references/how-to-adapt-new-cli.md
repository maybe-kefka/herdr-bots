# Adapt a coding CLI

An adapter translates a resolved launch plan into arguments for one executable. The runner sets the working directory, prepares files and starts the process. Add one ESM module in the caller's workspace to test a CLI without rebuilding the Skill.

Use `bots` for the [packaged Node entry](install-and-setup.md). **Review adapter code before discovery or preview.** Node imports modules with the caller's permissions. `resolve` and `run` import the selected adapter. `adapters` and `doctor` import every winning module. Keep module imports and `build` free of side effects and stdout output.

## Check the target CLI

Verify the actual CLI flags in a disposable directory before writing the adapter.

| Test | Required behavior |
| --- | --- |
| Send two turns in an hc terminal | A foreground TUI or REPL stays attached, reaches idle and accepts a second `hc send`. Disable detached daemons where needed. |
| Change directories | The CLI uses the runner's cwd. Pass `input.cwd` if the CLI requires its own flag. |
| Select a model | Apply provider, model and effort per invocation. Omit unset values. Preserve the user's authentication, `HOME` and global config. |
| Filter context | Honor the supplied prompt and skill paths. Handle native project instructions separately through `bot.inheritCwdContext`. Explain native discovery limits in `notes`. |
| Request `ro` | Apply verified tool restrictions or a sandbox. Reject unsupported read-only requests in `build`. Test whether replies still work. If restricted, keep the guard and inspect output from the parent. |

## Choose the module location

For `"cli": "acme"`, the first matching file wins.

1. Caller `.herdr-bots/adapters/acme.local.mjs` or `acme.local.js`.
2. Caller `.herdr-bots/adapters/acme.mjs` or `acme.js`.
3. Bundled `scripts/adapters/acme.mjs` or compiled `dist/adapters/acme.js`.

Peer bots and inherited launch settings still use the caller's adapters. A broken override fails discovery of that adapter. Remove the override to restore the next candidate. Use an ignored `*.local.*` module for a private override and a shared workspace module for portable code.

Prefer `.mjs`. For `.js` use a package with `"type": "module"`. Put helpers in a subdirectory because discovery scans the top level. Bundled modules affect every workspace using that Skill. Keep them self-contained for offline copies.

## Add a workspace adapter

Run `bots setup` if needed. Create `.herdr-bots/adapters/` and save this example as `acme.mjs`. The executable `acme-agent` and flags are hypothetical. Replace each with verified behavior before any live launch.

```js
export default {
  name: "acme",
  binary: "acme-agent",
  capabilities: ["model", "provider", "thinking", "prompt-file", "skills", "cwd-context-control", "read-only-sandbox", "sessions", "ephemeral"],
  build({ bot, launch, mode, context, sessionsDir, ephemeral, planSinglePromptFile }) {
    const args = ["chat"];
    if (launch.model) args.push("--model", launch.model);
    if (launch.provider) args.push("--provider", launch.provider);
    if (launch.thinking) args.push("--effort", launch.thinking);
    if (mode === "ro") args.push("--read-only");
    const { path, composed } = planSinglePromptFile();
    if (path) args.push("--instructions-file", path);
    for (const dir of context.skillPaths) args.push("--skill-dir", dir);
    if (ephemeral) args.push("--no-session");
    else args.push("--session-dir", sessionsDir);
    if (!bot.inheritCwdContext) args.push("--no-context-files");
    return { args, sessionsDir, composedPrompt: composed };
  },
};
```

Test the adapter on a private bot. Merge this entry into the caller's `config.local.jsonc` to limit the change to `acme-check`.

```jsonc
{
  "defaults": { "launch": { "cli": "pi" } },
  "bots": {
    "acme-check": {
      "launch": { "cli": "acme", "provider": "example", "model": "example-model", "thinking": "high" }
    }
  }
}
```

## Verify discovery and launch

```sh
bots init acme-check --local --mode ro
bots adapters --json
bots resolve acme-check --cwd . --ephemeral --json
bots resolve acme-check --cwd . --bg --async --scope acme-test --task "Describe the working directory" --json
bots doctor --json
```

Look for one `acme` row with source `workspace`. Inspect `cliCommand.args` for the actual read-only flag, instructions, skills and session settings. The second preview should include the correct `hcCommand` and task. Neither preview should create a session or prompt cache.

`resolve` works without the executable. Expect `doctor` to fail `cli:acme` until the configured binary is available. It checks every configured launch and fallback. Missing unused binaries are informational.

### Run a live check

With an installed CLI and authorization, repeat the background preview as `bots run` with identical arguments. [Record and check the receipt](teams.md#asynchronous-handoff). Verify the child's cwd and first response. Once idle, send a second turn with `hc send "$TARGET" "List the instruction files you received"` using the receipt's target ID. Inspect the response with `hc read "$TARGET"`. Check both turns against the actual inputs. Clean up the owned target and watcher with `hc kill` and `hc rm` after verification.

## Module contract

Default-export one object. JavaScript adapters need no runtime imports from herdr-bots. These TypeScript signatures summarize `src/types.ts`.

```ts
interface AgentAdapter {
  name: string;
  binary: string;
  capabilities: string[];
  probe?(binary: string): string | null | Promise<string | null>;
  build(input: AdapterBuildInput): AdapterCommand | Promise<AdapterCommand>;
}

interface AdapterBuildInput {
  hasTaskEnvelope: boolean;
  sessionRules: string;
  trust: "inherit" | "always" | "never";
  team?: TeamMember;
  bot: BotDefinition;
  launch: ResolvedLaunch;
  mode: BotMode;
  cwd: string;
  repoContext: RepoContext | null;
  sessionsDir: string;
  ephemeral: boolean;
  home: string;
  assetsDir: string;
  boardEnabled?: boolean;
  context: ComposedContext;
  planSinglePromptFile(options?: ComposedPromptOptions): { path: string | null; composed: ComposedPromptPlan | null };
  renderComposedPrompt(plan: ComposedPromptPlan): string;
}

interface AdapterCommand {
  args: string[];
  sessionsDir?: string;
  composedPrompt?: ComposedPromptPlan | null;
  inlinePromptFiles?: PromptFileEntry[];
  notes?: string[];
  env?: Record<string, string>;
  rulesDelivered?: boolean;
}

interface ComposedContext {
  promptFiles: PromptFileEntry[];
  skillPaths: string[];
  missingSkillPaths: string[];
}
interface ComposedPromptOptions {
  always?: boolean;
  includeSkills?: boolean;
  layout?: "file" | "agy";
  bundleKey?: string;
}
interface SkillIndexEntry {
  name: string;
  description: string;
  location: string;
}
interface PromptFileEntry {
  layer: "session" | "bot" | "bot-memory" | "repo" | "team" | "team-local" | "role" | "role-local";
  label: string;
  path: string;
}
interface ResourceCopy {
  source: string;
  destination: string;
}
interface GeneratedFile {
  path: string;
  content: string;
  mode?: number;
}
interface PromptLayerFile {
  path: string;
  content: string;
}
interface ComposedPromptPlan {
  outputPath: string;
  sources: PromptFileEntry[];
  skills?: SkillIndexEntry[];
  tools?: ToolIndexEntry[];
  resourceCopies?: ResourceCopy[];
  promptLayers?: PromptLayerFile[];
  generatedFiles?: GeneratedFile[];
}
interface ToolIndexPlan {
  outputPath: string;
  tools: ToolIndexEntry[];
}
```

### Build arguments

- `name` must match the lookup key. `binary` is an executable name or absolute path. Supply each argument as a separate string without shell quoting. `capabilities` declare supported features: `provider`, `model`, `thinking`, `prompt-files`, `prompt-file`, `skills`, `skill-index`, `sessions`, `ephemeral`, `tool-exclusions`, `cwd-context-control`, `add-dir`, `plan-mode`, `read-only-sandbox`, `project-trust` or `project-trust-grant`. The runner uses them to emit consistent capability notes instead of silently dropping requested settings.
- Adapter inputs also expose `planToolIndex()` for a small materialized `<available_tools>` prompt slice (Pi uses `--append-system-prompt <path>` at launch) and `context.tools` with `{ name, mode, description }` entries. `planSinglePromptFile()` includes the same `<available_tools>` index in composed prompts automatically, and `renderComposedPrompt(plan)` emits it after `<available_skills>`; omit it when no tools are available. `bots resolve` stays read-only: return a `toolIndexFiles` plan rather than writing files during `build`.
- By default `doctor` looks for the binary on `PATH`. A custom `probe` returns a path or diagnostic string on success and `null` when unavailable. Throwing fails the check.
- The runner applies the launch `command` and appends extra `args` after `build`, then appends one-off runtime arguments passed after `--` on `bots run`/`resolve`/`team run`/`team resolve`. Runtime passthrough allows session continuation and ordinary arguments while rejecting managed trust, permission, sandbox, tool, model, context and session-isolation flags (with CLI-specific `-c` semantics on Pi/AGY vs Codex), NUL bytes and `--ephemeral` combined with continuation; static `launch.args` keeps its strict validation. It reads `env` values in the target process. `launch` holds the selected CLI and nullable provider, model and thinking values after fallback and overrides. `mode` is the effective `ro` or `rw`. `bot` includes the name, directory, tool settings and effective `inheritCwdContext`.
- `env` supplies non-secret default variables for this adapter process (for example disabling auto-update). They are merged into `childEnvVars`; configured `launch.env` values keep their existing isolation.
- `repoContext` supplies the canonical `repoRoot`, memory `dir` and `exists` when identified. In team sessions `team` includes the run ID, role and directory.
- If the CLI supports session directories, use the caller's `sessionsDir` and return it for creation at launch. For `ephemeral`, disable persistence with native flags. The runner skips directory creation.

### Deliver instructions and skills

Preserve `context.promptFiles` order. Mandatory session rules come first, followed by selected bot, memory, team and role instructions. Use the supplied filtered `skillPaths`, including selected team skills. Disable native skill discovery when explicit loading is supported. `notes` appear in previews only.

| CLI accepts | Adapter action |
| --- | --- |
| Multiple prompt files | Pass each path in order as a separate argument or the value after `=`. Call `planToolIndex()` and append its path as one more prompt file when a tool index exists; return `toolIndexFiles: [plan]` so the runner materializes it at launch. |
| One prompt file | Call `planSinglePromptFile()`. Pass `path` and return `composed` as `composedPrompt`. A single source uses its original path. The runner materializes a combined file only at launch. |
| Tagged composed prompt | Call `planSinglePromptFile({ always: true, includeSkills: !capabilities.includes("skills") })`. Composed output contains `<herdr_bots_context>` sections in `context.promptFiles` order with `source` attributes, `<available_skills>` when requested (guiding `bots skills read <name>`), and `<available_tools>` when tools are available. Use `renderComposedPrompt(plan)` when a CLI needs the text itself rather than a path. `layout: "agy"` writes `composed/agy-<hash>/AGENTS.md`. AGY uses `assetsDir` to reference packaged hook scripts, mirrors Skills under `.agents/skills/`, declares hook/context files with `generatedFiles`, and splits prompts over 20,000 bytes into `promptLayers` with extra `layers/layer-N` `--add-dir` entries. Pass a deterministic `bundleKey` covering session-dependent generated content so plans for different modes, teams or spawn policies use separate bundle directories. |
| Text only | Include the exact `sessionRules` text in a native prompt argument for interactive launches. Verify that the executable consumes it. |

`hasTaskEnvelope` is true for `--bg` with a task or brief. If the command lacks a rules channel, the runner includes the rules in that message. Return `inlinePromptFiles: context.promptFiles` for additional instruction pointers. Avoid an extra startup turn before delivery. Without an envelope, a missing rules channel fails the preview. When an adapter injects the composed prompt through an escaped or encoded config value, return `rulesDelivered: true` so the runner recognizes the rules channel. The runner also reports `context.missingSkillPaths` and all unsupported capability requests in `notes`.

## Per-launch project trust

Declare `project-trust` when the adapter supports both grants and denials for one process. Use `project-trust-grant` for grants alone. AGY passes the canonical cwd in `--settings` under `trustedWorkspaces` for that session. Codex uses a per-launch inline `projects` config override to mark the canonical cwd `trusted` or `untrusted` without touching `~/.codex/config.toml`. The caller resolves [trusted roots](install-and-setup.md#project-trust) and supplies effective `trust`. Map `inherit` to no flag. Pi maps `always` to `--approve` and `never` to `--no-approve`. Preserve sandbox, tool approvals and saved settings.

With neither capability, a requested grant becomes `inherit` with a warning. A denial requires `project-trust` and otherwise fails before `build`. Verify all three policies in a fresh directory, including any fallback or workspace override.
