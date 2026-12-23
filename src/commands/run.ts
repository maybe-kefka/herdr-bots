import type { Command } from "commander";
import pc from "picocolors";
import type { BotMode, LaunchPlan } from "../types.js";
import { buildLaunchPlan, executeLaunchPlan, formatCommand, launchSummary } from "../core/runner.js";
import { resolveBotsPaths } from "../core/paths.js";
import { initTeam, loadTeam, teamNames } from "../core/teams.js";
import { parseFallbackOption, workspaceHomeOpts } from "./shared.js";

function addCommonLaunchOptions(cmd: Command, defaultCwdDesc: string): Command {
  return cmd
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/; run and resolve default to the caller cwd")
    .option("--cwd <dir>", defaultCwdDesc)
    .option("--repo <path>", "Explicit target repository path for repo memory injection")
    .option("--no-repo", "Disable repo memory/skills injection")
    .option("--bg", "Launch managed in background via hc run --bg", false)
    .option("--async", "Deliver [TASK] via a background watcher (requires --bg and --brief or --task)")
    .option("--blocked-timeout <seconds>", "Async startup grace period after a blocked prompt (default: 300)", Number)
    .option("--watch <file>", "Notify on the first new handoff file (repeatable, requires --async)",
      (file: string, files: string[]) => [...files, file], [] as string[])
    .option("--name <name>", "Exact hc name with --bg (1-32 [a-z0-9._-], alphanumeric start, avoid IDs like t7)")
    .option("--scope <slug>", "Task scope label (with --bg)")
    .option("--brief <file>", "Brief file path; waits until idle and sends [TASK] (with --bg)")
    .option("--task <text>", "Task summary text for [TASK] envelope (with --bg)")
    .option("--mode <mode>", "Override bot mode (ro|rw)")
    .option("--cli <name>", "Explicit adapter name (see bots adapters)")
    .option("--provider <name>", "Explicit provider override")
    .option("--model <id>", "Explicit model override")
    .option("--thinking <level>", "Explicit thinking / effort override")
    .option("--fallback [index]", "Use fallback launch entry (default index: 0)")
    .option("--ephemeral", "Request a temporary session where supported", false);
}

function buildPlanFromOpts(botRef: string | undefined, opts: Record<string, unknown>, fallbackCwd?: string, team?: string) {
  if (!botRef && !team && !opts.role) throw new Error("Expected <bot-ref> or --role <role>.");
  const homeOpts = workspaceHomeOpts({ home: opts.home as string | undefined, global: Boolean(opts.global) });
  const effectiveFallback = opts.global ? process.cwd() : fallbackCwd;
  return buildLaunchPlan(botRef ?? "", {
    team,
    role: opts.role as string | undefined,
    homeOpts,
    callerCwd: process.cwd(),
    cwd: (opts.cwd as string | undefined) ?? effectiveFallback,
    repo: (opts.repo as string | boolean | undefined) === false ? null : (opts.repo as string | undefined),
    noRepo: opts.repo === false,
    bg: Boolean(opts.bg),
    asyncDelivery: Boolean(opts.async),
    blockedTimeout: opts.blockedTimeout as number | undefined,
    watch: opts.watch as string[] | undefined,
    name: opts.name as string | undefined,
    scope: opts.scope as string | undefined,
    brief: opts.brief as string | undefined,
    task: opts.task as string | undefined,
    mode: opts.mode as BotMode | undefined,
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
  if (plan.team) {
    const { team, role, runId, spawn } = plan.team;
    console.log(`${pc.dim("team:")}     ${team} / ${role} | run=${runId} | spawn=[${spawn.join(", ")}]`);
  }
  if (plan.isExternalPeer) {
    console.log(`${pc.dim("peer:")}     ${plan.peerLabel} -> ${plan.botHome}`);
  }
  console.log(`${pc.dim("bot:")}      ${plan.bot.name} (${plan.bot.source}) -> ${plan.bot.dir}`);
  console.log(
    `${pc.dim("launch:")}    ${plan.launch.matchedBy}${plan.launch.name ? " -> launches." + plan.launch.name : ""} -> ${plan.launch.cli} / ${plan.launch.provider ?? "default"} / ${plan.launch.model ?? "(default)"} (${plan.launch.thinking ?? "-"})`
  );
  if (plan.launch.envKeys?.length) console.log(`${pc.dim("env keys:")}  ${plan.launch.envKeys.join(", ")}`);
  if (plan.launch.sourceFile) console.log(`${pc.dim("source:")}   ${plan.launch.sourceFile}`);
  console.log(`${pc.dim("mode:")}     ${plan.mode} | spawn=${plan.bot.spawn}`);
  console.log(`${pc.dim("cwd:")}      ${plan.cwd}`);
  const { requested, effective, matchedRoot, supported } = plan.cliCommand.trust;
  const origin = plan.config.sources.trust;
  console.log(`${pc.dim("trust:")}    ${requested} -> ${effective} (${supported ? "per-launch" : "native only"})` +
    (matchedRoot ? ` root=${matchedRoot}` : "") + (origin ? ` via ${origin.key} in ${origin.file}` : ""));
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
  if (plan.watcher) {
    console.log(`${pc.dim("watcher:")}  ${plan.watcher.name} | async delivery | blocked timeout=${plan.watcher.blockedTimeout}s | ${plan.watcher.files.join(" or ") || (plan.watcher.notifyOnFailure ? "delivery errors only" : "delivery only")}`);
  }
  if (plan.taskEnvelope) {
    console.log(`${pc.dim("envelope:")} ${plan.taskEnvelope}`);
  }
  for (const note of plan.cliCommand.notes) {
    console.log(`${pc.yellow("note:")}     ${note}`);
  }
}

function registerTeamCommands(program: Command) {
  const team = program.command("team").description("Compose bots as a team with role-specific instructions and dispatch rules");
  team.command("init <team>").description("Create a team with one leader")
    .option("--home <dir>", "Workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--bot <bot-ref>", "Existing leader bot", "coordinator")
    .option("--local", "Create a private team in teams.local/")
    .action((name, opts) => {
      const dir = initTeam(resolveBotsPaths(workspaceHomeOpts(opts)), name, opts.bot, !!opts.local);
      console.log(`Created team ${name} at ${dir}`);
    });
  team.command("ls").description("List teams and leaders")
    .option("--home <dir>", "Workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--json", "Output JSON")
    .action(opts => {
      const paths = resolveBotsPaths(workspaceHomeOpts(opts));
      const teams = teamNames(paths).map(name => loadTeam(paths, name));
      if (opts.json) console.log(JSON.stringify(teams, null, 2));
      else if (!teams.length) console.log("No teams found. Create one with bots team init <name>.");
      else for (const t of teams) console.log(`${t.name} (${t.source}) leader=${t.leader}  ${t.description}`);
    });
  team.command("show <team>").description("Show effective role bindings and dispatch rules")
    .option("--home <dir>", "Workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--json", "Output JSON")
    .action((name, opts) => {
      const t = loadTeam(resolveBotsPaths(workspaceHomeOpts(opts)), name);
      if (opts.json) return console.log(JSON.stringify(t, null, 2));
      console.log(`${name} (${t.source}) leader=${t.leader}  ${t.dir}`);
      for (const [role, member] of Object.entries(t.roles)) {
        console.log(`${role} -> ${member.bot} (${member.mode}) spawn=[${member.spawn.join(", ")}] skills=[${member.skills.join(", ")}]`);
      }
    });
  addCommonLaunchOptions(team.command("resolve <team>").description("Preview the leader or a specific role")
    .option("--role <role>", "Preview this role")
    .option("--all", "Summarize all effective roles for this cwd")
    .option("--json", "Output JSON"), "Target cwd (default: current directory)")
    .action(async (name, opts) => {
      if (opts.all) {
        if (opts.role !== undefined) throw new Error("Choose either --all or --role.");
        const t = loadTeam(resolveBotsPaths(workspaceHomeOpts(opts)), name);
        const roles = [];
        for (const role of Object.keys(t.roles)) {
          const plan = await buildPlanFromOpts(undefined, { ...opts, role }, process.cwd(), name);
          roles.push({ ...launchSummary(plan), spawn: t.roles[role].spawn });
        }
        if (opts.json) return console.log(JSON.stringify({ team: name, leader: t.leader, roles }, null, 2));
        console.log(`${name} leader=${t.leader} cwd=${roles[0].cwd}`);
        for (const { role, bot, mode, spawn, launch, trust } of roles) {
          console.log(`${role} -> ${bot} (${mode}) spawn=[${spawn.join(", ")}] ${launch.cli}/${launch.provider ?? "default"}/${launch.model ?? "default"} (${launch.thinking ?? "-"}) trust=${trust}`);
        }
        return;
      }
      printLaunchPlan(await buildPlanFromOpts(undefined, opts, process.cwd(), name), !!opts.json);
    });
  addCommonLaunchOptions(team.command("run <team>").description("Start a new team run at the leader")
    .option("--json", "Include launch metadata in the --bg --async receipt"),
    "Target cwd (default: current directory)")
    .action(async (name, opts) => {
      process.exitCode = executeLaunchPlan(await buildPlanFromOpts(undefined, opts, process.cwd(), name), !!opts.json);
    });
}

export function registerRunCommands(program: Command): void {
  registerTeamCommands(program);
  addCommonLaunchOptions(
    program
      .command("resolve [bot-ref]")
      .option("--role <role>", "Preview an allowed child role in the current team")
      .description("Dry-run: show composed cwd+bot+repo context, launch, and exact command")
      .option("--json", "Output JSON", false),
    "Working directory for the launched agent (defaults to bot dir)"
  ).action(async (botRef: string, opts: Record<string, unknown>) => {
    const plan = await buildPlanFromOpts(botRef, opts);
    printLaunchPlan(plan, Boolean(opts.json));
  });

  addCommonLaunchOptions(
    program
      .command("run [bot-ref]")
      .option("--role <role>", "Launch an allowed child role in the current team")
      .description("Launch a bot interactively or managed in background via hc (--bg)")
      .option("--json", "Include launch metadata in the --bg --async receipt"),
    "Working directory for the launched agent (defaults to bot dir)"
  ).action(async (botRef: string, opts: Record<string, unknown>) => {
    const plan = await buildPlanFromOpts(botRef, opts);
    process.exitCode = executeLaunchPlan(plan, Boolean(opts.json));
  });

  registerShortcut(program.command("console").description("Start the user-facing Console in the current directory"), "console");
  registerShortcut(program.command("coord").alias("coordinator")
    .description("Start the project Coordinator in the current directory"), "coordinator");
}

function registerShortcut(command: Command, name: "console" | "coordinator"): void {
  addCommonLaunchOptions(
    command
      .option("--bot <bot-ref>", `Bot reference (e.g. ${name} or std:${name})`, name)
      .option("--resolve", "Preview launch plan without executing", false)
      .option("--json", "Output JSON with --resolve or include launch metadata with --bg --async", false),
    "Working directory for the launched agent (defaults to current cwd)"
  ).action(async (opts: Record<string, unknown>) => {
    const botRef = (opts.bot as string) || name;
    let plan: LaunchPlan;
    try {
      plan = await buildPlanFromOpts(botRef, opts, process.cwd());
    } catch (err) {
      if (botRef === name && err instanceof Error && err.message.includes(`Unknown bot "${name}"`)) {
        throw new Error(
          `${name === "console" ? "Console" : "Coordinator"} bot not found in this workspace.\n` +
          `Run bots setup --with-${name} or bots init ${name} --template ${name}.`
        );
      }
      throw err;
    }
    if (opts.resolve) return printLaunchPlan(plan, Boolean(opts.json));
    process.exitCode = executeLaunchPlan(plan, Boolean(opts.json && opts.async));
  });
}
