# Adapt a new coding CLI

An adapter is an ESM module that translates a resolved bot, route and context into arguments for one executable. The runner handles working directories, prompt materialization, environment variables and `hc` sessions. You can add a module without rebuilding `bots.mjs`.

## Check the target CLI

- **Interactive session.** Start a long-lived TUI or REPL in the foreground of the `hc` PTY. A human must be able to attach and continue the conversation. Verify that `hc wait` sees idle and that `hc send` submits a new turn. Print-only commands exit too early. Disable detached daemons, as the Codex adapter does with `--no-daemon`.
- **Working directory.** Respect the process working directory. The `--cwd` option on `bots run` or `bots resolve` selects the target repo or worktree, defaulting to the bot directory. If the CLI requires its own directory flag, pass `input.cwd`.
- **Routing.** Use per-invocation flags or configuration for model, provider and thinking effort. Preserve global authentication and defaults. Omit unset options and document unsupported ones.
- **Persona and memory.** Pass ordered instruction files through native system-prompt flags, a single config file, or first-turn pointers. Preserve the target repo's own instructions and honor `bot.inheritCwdContext` where possible.
- **Local filtering.** Use the supplied `context.promptFiles` and `context.skillPaths` after caller-side filtering. Honor `bot.inheritCwdContext` for native project instructions independently of skill paths. Disable native skill discovery when the CLI supports explicit loading and explain any limitations in adapter notes.
- **Skills.** Mount `context.skillPaths` with native flags or tell the operator which paths to reference in the first turn. `notes` appear in `bots resolve`. They do not inject instructions into a live session.
- **Read-only mode.** Honor the effective `mode`, including `--mode ro`. Use a sandbox, plan mode or tool restrictions and document the protection provided. Fail the build for unsupported `ro` requests. Test whether the child can reply via `hc send` under these restrictions. If the sandbox blocks replies, keep the guardrail and collect the result from the parent with `hc wait <terminal>` followed by `hc read <terminal>`.

## Choose the module location

**Review adapter code before use.** Node loads modules with the caller's permissions, including during dry runs. `bots resolve` and `bots run` import the selected adapter. `bots adapters` and `bots doctor` import every winning module. Keep imports and builds free of side effects and stdout output so JSON stays parseable.

The `cli` string is a lookup key. For `"cli": "acme"`, the first matching file wins in this order.

1. `<home>/.herdr-bots/adapters/acme.local.mjs` or `acme.local.js`
2. `<home>/.herdr-bots/adapters/acme.mjs` or `acme.js`
3. `<skill>/scripts/adapters/acme.mjs` for the standalone skill, or `<pkg>/dist/adapters/acme.js` for the compiled package

The caller's home supplies workspace adapters even when a route uses `extends` or the bot belongs to a peer. A broken override produces an error. Remove it to restore the next candidate. Shared workspace modules can be tracked. The existing `*.local.*` rule in `.herdr-bots/.gitignore` keeps machine-specific overrides private. The adapter name stays `acme` in both cases.

Prefer `.mjs` for portable ESM. For `.js`, set `"type": "module"` in the nearest `package.json`. Keep helper modules in a subdirectory because discovery scans the top level. A module installed under `scripts/adapters/` is available to every workspace using that skill. Keep it self-contained for offline copies and preserve custom files when replacing the skill.

## Module contract

Default-export one object matching these interfaces from `src/types.ts`. JavaScript adapters need no runtime import from `herdr-bots`.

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
  bot: BotDefinition;
  route: ResolvedRoute;
  mode: BotMode;
  cwd: string;
  repoContext: RepoContext | null;
  sessionsDir: string;
  ephemeral: boolean;
  context: ComposedContext;
  planSinglePromptFile(): { path: string | null; composed: ComposedPromptPlan | null };
}

interface AdapterCommand {
  args: string[];
  sessionsDir?: string;
  composedPrompt?: ComposedPromptPlan | null;
  inlinePromptFiles?: PromptFileEntry[];
  notes?: string[];
}

interface ComposedContext {
  promptFiles: PromptFileEntry[];
  skillPaths: string[];
  missingSkillPaths: string[];
}
interface PromptFileEntry {
  layer: "session" | "bot" | "bot-memory" | "repo" | "team" | "team-local" | "role" | "role-local";
  label: string;
  path: string;
}
interface ComposedPromptPlan {
  outputPath: string;
  sources: PromptFileEntry[];
}
```

- `name` must match the lookup key. `binary` is the executable name or absolute path. Supply each argument as a separate string without shell quoting. `capabilities` are descriptive strings shown by `bots adapters`.
- `doctor` probes the binary on `PATH` by default. A custom `probe(binary)` returns a path or diagnostic string on success, `null` when unavailable. A thrown error fails the check. `resolve` works without an installed binary.
- `bot` includes the bot's name, `dir`, `tools`, `excludeTools` and `inheritCwdContext`. `route` contains `cli` plus nullable `provider`, `model` and `thinking` after overrides and fallback selection. `mode` is `"ro"` or `"rw"`. `repoContext` includes the canonical `repoRoot`, local memory `dir` and `exists` when a repo is identified.
- `context.promptFiles` starts with the caller CLI's mandatory `session` rules, followed by the selected persona, memory, team and role files. Pass all paths in order. For single-file CLIs, `planSinglePromptFile()` returns the original path for one file or a planned cache path for multiple files. Pass `path` to the CLI and return `composed` as `composedPrompt`. Only execution writes the combined file.
- A text-only adapter can pass the exact `sessionRules` text in a native prompt argument. Without a task envelope, the launch plan must carry the rules in its arguments as a file path, a composed prompt path, or the literal text. Supply a path as a separate argument or as the value after `=`. Check that your CLI actually consumes that argument. `bots doctor` checks the bundled file, while `bots resolve` verifies the planned delivery channel. AGY uses `--prompt-interactive` for a startup turn in this case.
- `hasTaskEnvelope` is true only with `--bg` and a task or brief. If the command lacks a prompt channel, the runner inserts the rules directly into that message. Return `inlinePromptFiles: context.promptFiles` for additional persona and memory pointers. Avoid an extra startup turn before asynchronous delivery.
- If the CLI accepts a session directory, use the supplied `sessionsDir` to preserve peer isolation and return it so the runner creates it. For `ephemeral`, disable persistence via CLI flags. The runner skips directory creation. Omitted optional fields default to `null` for paths and plans or `[]` for lists.

Team launches expose optional `input.team` with the run ID, role and directory. Preserve the ordered `context.promptFiles` and selected `context.skillPaths`, including role instructions and team skills. Honor `mode` and caller-owned `sessionsDir` where supported.

## Per-launch project trust

Declare `project-trust` in `capabilities` only if the adapter can implement both grant and deny for one launch. The caller resolves root matches and supplies `trust` to `build`. Use no override for `inherit`. The Pi adapter maps `always` to `--approve` and `never` to `--no-approve`. Keep tool permissions, hook approvals, sandbox settings and user configuration intact. Test the actual CLI in a fresh working directory and keep previews side-effect free.

An adapter without this capability receives `inherit` for a requested grant, with a diagnostic in the preview and at launch. A requested denial fails before build. The selected adapter controls support, including workspace overrides and fallback routes.

## Add a workspace adapter

Run `bots setup` in the workspace if needed, then `mkdir -p .herdr-bots/adapters`. Save the following as `.herdr-bots/adapters/acme.mjs`. This example assumes a hypothetical `acme-agent` with the flags shown. Substitute the target CLI's verified flags and capabilities.

```js
export default {
  name: "acme",
  binary: "acme-agent",
  capabilities: ["model", "provider", "thinking", "prompt-file", "skills", "read-only-sandbox", "sessions", "ephemeral"],
  build({ route, mode, context, sessionsDir, ephemeral, planSinglePromptFile }) {
    const args = ["chat"];
    if (route.model) args.push("--model", route.model);
    if (route.provider) args.push("--provider", route.provider);
    if (route.thinking) args.push("--effort", route.thinking);
    if (mode === "ro") args.push("--read-only");
    const { path, composed } = planSinglePromptFile();
    if (path) args.push("--instructions-file", path);
    for (const dir of context.skillPaths) args.push("--skill-dir", dir);
    if (ephemeral) args.push("--no-session");
    else args.push("--session-dir", sessionsDir);
    return { args, sessionsDir, composedPrompt: composed };
  },
};
```

Set the `work` route in `.herdr-bots/config.local.jsonc`. Preserve any other routes you use.

```jsonc
{
  "routes": {
    "work": { "cli": "acme", "provider": "example", "model": "example-model", "thinking": "high" }
  }
}
```

## Verify discovery and launch

```sh
bots adapters --json
bots doctor --json
bots init acme-check --local --task-type work --mode ro
bots resolve acme-check --cwd . --bg --task "Describe the working directory" --json
bots resolve acme-check --cwd . --ephemeral
```

Expect one `acme` row with source `workspace` and binary `acme-agent`. Check `cli:acme` in the doctor report. Doctor requires binaries for configured routes, bot overrides and fallbacks. An unused adapter with an absent binary is informational. Inspect `cliCommand.args`, `hcCommand`, `cwd`, prompt files and the read-only guard before running a live test.

```sh
bots run acme-check --cwd . --bg --name acme-check --task "Report the working directory and wait"
hc wait acme-check
hc read acme-check
hc send acme-check "List the instruction files you received"
hc wait acme-check
hc read acme-check
```

Check that both turns use the intended repository and that the session remains interactive. Close the test session when finished.
