import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Command } from "commander";
import type { BotMode } from "../types.js";
import {
  buildInputFromArgs,
  exampleValueForSchema,
  executeTool,
  parseJsonInput,
  resolveCapabilityIdentity,
  resolveTools,
  type CapabilityIdentity,
  type ResolvedToolsView,
  type ToolDescriptor,
  type ToolResolution,
} from "../tools/index.js";
import { workspaceHomeOpts } from "../workspace/cli-helpers.js";

function addToolOptions(command: Command): Command {
  return command
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--cwd <dir>", "Target working directory (defaults to the session cwd or bot directory)")
    .option("--repo <path>", "Explicit target repository path for repo memory")
    .option("--no-repo", "Disable repo memory")
    .option("--bot <ref>", "Bot reference instead of an active session")
    .option("--team <team>", "Team name for explicit identity resolution")
    .option("--role <role>", "Team role for explicit identity resolution")
    .option("--mode <mode>", "Override session mode (ro|rw)")
    .option("--json", "Output JSON", false);
}

function identityOptions(opts: Record<string, unknown>) {
  return {
    bot: opts.bot as string | undefined,
    team: opts.team as string | undefined,
    role: opts.role as string | undefined,
    mode: opts.mode as BotMode | undefined,
    cwd: opts.cwd as string | undefined,
    repo: opts.repo === false ? null : (opts.repo as string | undefined),
    noRepo: opts.repo === false,
    homeOpts: workspaceHomeOpts({ home: opts.home as string | undefined, global: Boolean(opts.global) }),
  };
}

async function resolveFor(opts: Record<string, unknown>): Promise<{
  identity: CapabilityIdentity;
  resolution: ToolResolution;
}> {
  const identity = resolveCapabilityIdentity(identityOptions(opts));
  const resolution = await resolveTools({
    bot: identity.bot,
    mode: identity.mode,
    cwd: identity.cwd,
    repoContext: identity.repoContext,
    settings: identity.settings,
    team: identity.team,
    homeOpts: identity.paths.home,
  });
  return { identity, resolution };
}

function unavailableMessage(view: ResolvedToolsView, name: string): string {
  const blocked = view.blocked.find((tool) => tool.name === name);
  if (blocked) return `Tool "${name}" is blocked in ro mode: ${blocked.reason ?? "requires rw"}`;
  const filtered = view.filtered.find((tool) => tool.name === name);
  if (filtered) return `Tool "${name}" is unavailable: ${filtered.reason ?? "filtered"}`;
  const available = view.available.map((tool) => tool.name).join(", ") || "(none)";
  return `Unknown tool "${name}". Available tools: ${available}`;
}

function descriptorJson(tool: ToolDescriptor, includeStatus: boolean) {
  return {
    name: tool.name,
    description: tool.description,
    mode: tool.mode,
    source: tool.source,
    sourcePath: tool.sourcePath,
    ...(includeStatus ? { status: tool.status, ...(tool.reason ? { reason: tool.reason } : {}) } : {}),
  };
}

function parseArgPairs(args: string[]): Array<{ key: string; value: string }> {
  return args.map((entry) => {
    const index = entry.indexOf("=");
    if (index <= 0) throw new Error(`--arg expects key=value, got ${JSON.stringify(entry)}`);
    return { key: entry.slice(0, index), value: entry.slice(index + 1) };
  });
}

function toolContext(identity: CapabilityIdentity) {
  return {
    home: identity.paths.home,
    cwd: identity.cwd,
    bot: identity.bot.name,
    team: identity.team?.team ?? null,
    role: identity.team?.role ?? null,
    runId: identity.team?.runId ?? identity.env.BOTS_TEAM_RUN_ID ?? randomUUID(),
    mode: identity.mode,
    boardUrl: identity.env.BOTS_BOARD_URL ?? null,
    hcTerminalId: identity.env.HC_TERMINAL_ID ?? null,
  };
}

export function registerToolsCommand(program: Command): void {
  const tools = program.command("tools").description("List, inspect and run Tools visible to the current bot or team role");

  addToolOptions(tools.command("ls").description("List usable tools; --all also shows ro-blocked and filtered entries"))
    .option("--all", "Include blocked and filtered tools with reasons", false)
    .action(async (opts) => {
      const { resolution } = await resolveFor(opts);
      const view = resolution.view;
      if (opts.json) {
        const list = opts.all
          ? [...view.available, ...view.blocked, ...view.filtered]
          : view.available;
        console.log(JSON.stringify(list.map((tool) => descriptorJson(tool, Boolean(opts.all))), null, 2));
        return;
      }
      if (!opts.all) {
        if (view.available.length === 0) {
          console.log("No tools available.");
          return;
        }
        for (const tool of view.available) {
          console.log(`${tool.name} (${tool.mode}) [${tool.source}] ${tool.description}`);
          console.log(`  ${tool.sourcePath}`);
        }
        return;
      }
      for (const tool of [...view.available, ...view.blocked, ...view.filtered]) {
        const suffix = tool.reason ? ` — ${tool.reason}` : "";
        console.log(`${tool.name} (${tool.mode}, ${tool.status}) [${tool.source}] ${tool.description}${suffix}`);
        console.log(`  ${tool.sourcePath}`);
      }
      if (view.missingToolPaths.length > 0) {
        console.log(`Missing tool paths: ${view.missingToolPaths.join(", ")}`);
      }
    });

  addToolOptions(tools.command("show <name>").description("Show a tool description, mode, source, full JSON Schema and example"))
    .action(async (name: string, opts) => {
      const { resolution } = await resolveFor(opts);
      const view = resolution.view;
      const descriptor = view.available.find((tool) => tool.name === name);
      if (!descriptor) throw new Error(unavailableMessage(view, name));
      const definition = resolution.definitions.get(name)!;
      const exampleInput = exampleValueForSchema(definition.inputSchema);
      const example = {
        input: exampleInput,
        command: `bots tools run ${name} --input '${JSON.stringify(exampleInput)}' --json`,
      };
      const output = {
        name: definition.name,
        description: definition.description,
        mode: definition.mode,
        source: descriptor.source,
        sourcePath: descriptor.sourcePath,
        inputSchema: definition.inputSchema,
        example,
      };
      if (opts.json) {
        console.log(JSON.stringify(output, null, 2));
        return;
      }
      console.log(`${output.name} (${output.mode}) [${output.source}] ${output.description}`);
      console.log(`source: ${output.sourcePath}`);
      console.log(`inputSchema:\n${JSON.stringify(output.inputSchema, null, 2)}`);
      console.log(`example: ${output.example.command}`);
    });

  addToolOptions(tools.command("run <name>").description("Validate input, load the tool module and execute run(input, ctx)"))
    .option("--input <json|->", "JSON object input, or - to read JSON from stdin")
    .option("--arg <key=value>", "Repeatable typed argument converted from inputSchema", (value: string, list: string[]) => [...list, value], [] as string[])
    .action(async (name: string, opts) => {
      try {
        if (opts.input !== undefined && opts.arg.length > 0) {
          throw new Error("Choose either --input or --arg.");
        }
        const { identity, resolution } = await resolveFor(opts);
        const view = resolution.view;
        const descriptor = view.available.find((tool) => tool.name === name);
        if (!descriptor) throw new Error(unavailableMessage(view, name));
        const definition = resolution.definitions.get(name)!;
        let input: unknown;
        if (opts.input !== undefined) {
          const raw = opts.input === "-" ? readFileSync(0, "utf8") : String(opts.input);
          input = parseJsonInput(raw, opts.input === "-" ? "stdin" : "--input");
        } else if (opts.arg.length > 0) {
          input = buildInputFromArgs(definition.inputSchema, parseArgPairs(opts.arg));
        } else {
          input = {};
        }
        const data = await executeTool({ definition, input, ctx: toolContext(identity) });
        if (opts.json) {
          console.log(JSON.stringify({ ok: true, tool: name, mode: identity.mode, data }, null, 2));
          return;
        }
        if (typeof data === "string") process.stdout.write(data.endsWith("\n") ? data : `${data}\n`);
        else console.log(JSON.stringify(data, null, 2));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (opts.json) {
          console.log(JSON.stringify({ ok: false, tool: name, error: message }, null, 2));
          process.exitCode = 1;
          return;
        }
        throw error;
      }
    });
}
