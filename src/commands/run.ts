import type { Command } from "commander";
import pc from "picocolors";
import type { BotMode, LaunchPlan } from "../types.js";
import { buildLaunchPlan, executeLaunchPlan, formatCommand } from "../core/runner.js";
import { makeHomeOpts, parseFallbackOption } from "./shared.js";

function addCommonLaunchOptions(cmd: Command, defaultCwdDesc: string): Command {
  return cmd
    .option("--home <dir>", "Explicit workspace directory")
    .option("--cwd <dir>", defaultCwdDesc)
    .option("--repo <path>", "Explicit target repository path for repo memory injection")
    .option("--no-repo", "Disable repo memory/skills injection")
    .option("--bg", "Launch managed in background via hc run --bg", false)
    .option("--name <name>", "hc terminal name (with --bg)")
    .option("--scope <slug>", "Task scope label (with --bg)")
    .option("--brief <file>", "Brief file path; waits until idle and sends [TASK] (with --bg)")
    .option("--task <text>", "Task summary text for [TASK] envelope (with --bg)")
    .option("--mode <mode>", "Override bot mode (ro|rw)")
    .option("--task-type <type>", "Override taskType for route lookup")
    .option("--cli <name>", "Explicit adapter name (see bots adapters)")
    .option("--provider <name>", "Explicit provider override")
    .option("--model <id>", "Explicit model override")
    .option("--thinking <level>", "Explicit thinking / effort override")
    .option("--fallback [index]", "Use fallback route entry (default index: 0)")
    .option("--ephemeral", "Request a temporary session where supported", false);
}

function buildPlanFromOpts(botRef: string, opts: Record<string, unknown>, fallbackCwd?: string) {
  return buildLaunchPlan(botRef, {
    homeOpts: makeHomeOpts(opts.home as string | undefined),
    callerCwd: process.cwd(),
    cwd: (opts.cwd as string | undefined) ?? fallbackCwd,
    repo: (opts.repo as string | boolean | undefined) === false ? null : (opts.repo as string | undefined),
    noRepo: opts.repo === false,
    bg: Boolean(opts.bg),
    name: opts.name as string | undefined,
    scope: opts.scope as string | undefined,
    brief: opts.brief as string | undefined,
    task: opts.task as string | undefined,
    mode: opts.mode as BotMode | undefined,
    taskType: opts.taskType as string | undefined,
    cli: opts.cli as string | undefined,
    provider: opts.provider as string | undefined,
    model: opts.model as string | undefined,
    thinking: opts.thinking as string | undefined,
    fallbackIndex: parseFallbackOption(opts.fallback as boolean | string | undefined),
    ephemeral: Boolean(opts.ephemeral),
  });
}

function printLaunchPlan(plan: LaunchPlan, asJson: boolean): void {
  if (asJson) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }

  console.log(`${pc.dim("home:")}     ${plan.home}`);
  if (plan.isExternalPeer) {
    console.log(`${pc.dim("peer:")}     ${plan.peerLabel} -> ${plan.botHome}`);
  }
  console.log(`${pc.dim("bot:")}      ${plan.bot.name} (${plan.bot.source}) -> ${plan.bot.dir}`);
  console.log(
    `${pc.dim("route:")}    ${plan.route.matchedBy} -> ${plan.route.cli} / ${plan.route.provider ?? "default"} / ${plan.route.model ?? "(default)"} (${plan.route.thinking ?? "-"})`
  );
  if (plan.route.routingFile) console.log(`${pc.dim("source:")}   ${plan.route.routingFile}`);
  console.log(`${pc.dim("mode:")}     ${plan.mode} | spawn=${plan.bot.spawn}`);
  console.log(`${pc.dim("cwd:")}      ${plan.cwd}`);
  if (plan.repoContext) {
    console.log(
      `${pc.dim("repo:")}     ${plan.repoContext.repoRoot} -> ${plan.repoContext.dir} (${plan.repoContext.exists ? "found" : "none"})`
    );
  }
  if (plan.cliCommand.context.promptFiles.length > 0) {
    console.log(
      `${pc.dim("prompts:")}  ${plan.cliCommand.context.promptFiles.map((p) => `[${p.layer}] ${p.path}`).join(", ")}`
    );
  }
  if (plan.cliCommand.context.skillPaths.length > 0) {
    console.log(`${pc.dim("skills:")}   ${plan.cliCommand.context.skillPaths.join(", ")}`);
  }
  console.log(`${pc.dim("command:")}  ${formatCommand(plan.cliCommand.cmd, plan.cliCommand.args)}`);
  if (plan.hcCommand) {
    console.log(`${pc.dim("hc:")}       ${formatCommand(plan.hcCommand.cmd, plan.hcCommand.args)}`);
  }
  if (plan.taskEnvelope) {
    console.log(`${pc.dim("envelope:")} ${plan.taskEnvelope}`);
  }
  for (const note of plan.cliCommand.notes) {
    console.log(`${pc.yellow("note:")}     ${note}`);
  }
}

export function registerRunCommands(program: Command): void {
  addCommonLaunchOptions(
    program
      .command("resolve <bot-ref>")
      .description("Dry-run: show composed cwd+bot+repo context, route, and exact command")
      .option("--json", "Output JSON", false),
    "Working directory for the launched agent (defaults to bot dir)"
  ).action(async (botRef: string, opts: Record<string, unknown>) => {
    const plan = await buildPlanFromOpts(botRef, opts);
    printLaunchPlan(plan, Boolean(opts.json));
  });

  addCommonLaunchOptions(
    program
      .command("run <bot-ref>")
      .description("Launch a bot interactively or managed in background via hc (--bg)"),
    "Working directory for the launched agent (defaults to bot dir)"
  ).action(async (botRef: string, opts: Record<string, unknown>) => {
    const plan = await buildPlanFromOpts(botRef, opts);
    const exitCode = executeLaunchPlan(plan);
    process.exitCode = exitCode;
  });

  addCommonLaunchOptions(
    program
      .command("coord")
      .alias("coordinator")
      .description("Quick-launch the root coordinator bot in the current directory (defaults to --cwd .)")
      .option("--bot <bot-ref>", "Coordinator bot reference (e.g. coordinator or std:coordinator)", "coordinator")
      .option("--resolve", "Preview launch plan without executing", false)
      .option("--json", "Output JSON (with --resolve)", false),
    "Working directory for the coordinator (defaults to current cwd)"
  ).action(async (opts: Record<string, unknown>) => {
    const botRef = (opts.bot as string) || "coordinator";
    let plan: LaunchPlan;
    try {
      plan = await buildPlanFromOpts(botRef, opts, process.cwd());
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (botRef === "coordinator" && msg.includes('Unknown bot "coordinator"')) {
        throw new Error(
          `Coordinator bot not found in this workspace.\n` +
            `Create one from the built-in template with: bots init coordinator --template coordinator`
        );
      }
      throw err;
    }

    if (opts.resolve) {
      printLaunchPlan(plan, Boolean(opts.json));
      return;
    }

    const exitCode = executeLaunchPlan(plan);
    process.exitCode = exitCode;
  });
}
