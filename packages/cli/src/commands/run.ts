import type { Command } from "commander";
import pc from "picocolors";
import type { BotMode, LaunchPlan } from "@herdr-bots/bots/types";
import { buildLaunchPlan, executeLaunchPlan, formatCommand, launchSummary, type LaunchPlanOptions } from "@herdr-bots/bots/runner";
import { resolveBotsPaths, initTeam, loadTeam, teamNames } from "@herdr-bots/bots/workspace";
import { parseFallbackOption, workspaceHomeOpts } from "../cli-helpers.js";

export interface LaunchCommands<Plan extends LaunchPlan> {
  afterMessage?(command: Command): void;
  afterOptions?(command: Command): void;
  build(ref: string, options: LaunchPlanOptions, flags: Record<string, unknown>): Promise<Plan>;
  execute(plan: Plan, json: boolean): number;
  print?(plan: Plan): void;
  summary?(plan: Plan): { fields: object; text: string };
}

export function registerRunCommands(program: Command, passthrough: string[] = []): void {
  registerLaunchCommands(program, passthrough, { build: buildLaunchPlan, execute: executeLaunchPlan });
}

export function registerLaunchCommands<Plan extends LaunchPlan>(
  program: Command, passthrough: string[], runtime: LaunchCommands<Plan>,
): void {
  function addCommonLaunchOptions(cmd: Command, defaultCwdDesc: string): Command {
    cmd
      .option("--home <dir>", "Explicit workspace directory")
      .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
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
      .option("--reply-to <target>", "Default reply target recorded as reply_to label (with --bg)")
      .option("--brief <file>", "Brief file path; waits until idle and sends [TASK] (with --bg)")
      .option("--task <text>", "Task summary text for [TASK] envelope (with --bg)");
    runtime.afterMessage?.(cmd);
    cmd
      .option("--mode <mode>", "Override bot mode (ro|rw)")
      .option("--launch <name>", "Use launches.<name> instead of role, bot or default bindings (exclusive with --cli)")
      .option("--cli <name>", "Explicit adapter name (see bots adapters)")
      .option("--provider <name>", "Explicit provider override")
      .option("--model <id>", "Explicit model override")
      .option("--thinking <level>", "Explicit thinking / effort override")
      .option("--fallback [index]", "Use fallback launch entry (default index: 0)")
      .option("--ephemeral", "Request a temporary session where supported", false);
    runtime.afterOptions?.(cmd);
    return cmd;
  }

  function buildPlanFromOpts(
    botRef: string | undefined,
    opts: Record<string, unknown>,
    team?: string,
  ) {
    if (!botRef && !team && !opts.role) throw new Error("Expected <bot-ref> or --role <role>.");
    const homeOpts = workspaceHomeOpts({ home: opts.home as string | undefined, global: Boolean(opts.global) });
    const effectiveFallback = opts.global || team ? process.cwd() : undefined;
    return runtime.build(botRef ?? "", {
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
      replyTo: opts.replyTo as string | undefined,
      brief: opts.brief as string | undefined,
      task: opts.task as string | undefined,
      mode: opts.mode as BotMode | undefined,
      launch: opts.launch as string | undefined,
      cli: opts.cli as string | undefined,
      provider: opts.provider as string | undefined,
      model: opts.model as string | undefined,
      thinking: opts.thinking as string | undefined,
      fallbackIndex: parseFallbackOption(opts.fallback as boolean | string | undefined),
      ephemeral: Boolean(opts.ephemeral),
      passthrough,
    }, opts);
  }

  function printLaunchPlan(plan: Plan, asJson: boolean): void {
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
    console.log(`${pc.dim("mode:")}     ${plan.mode} | spawn=${plan.spawnLabel}`);
    console.log(`${pc.dim("sessionProfile:")} ${JSON.stringify(plan.sessionProfile)}`);
    console.log(`${pc.dim("sessionRulesPath:")} ${plan.sessionRulesPath}`);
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
    if (plan.skills?.length) {
      console.log(`${pc.dim("skill list:")} ${plan.skills.map(s => `${s.name} [${s.source}]`).join(", ")}`);
    }
    if (plan.tools) {
      const available = plan.tools.available.map(t => `${t.name} (${t.mode}, ${t.source})`).join(", ") || "(none)";
      console.log(`${pc.dim("tools:")}    ${available}`);
      if (plan.tools.blocked.length > 0) {
        console.log(`${pc.dim("blocked:")}  ${plan.tools.blocked.map(t => `${t.name} (${t.reason ?? "blocked"})`).join(", ")}`);
      }
      if (plan.tools.filtered.length > 0) {
        console.log(`${pc.dim("filtered:")} ${plan.tools.filtered.map(t => `${t.name} (${t.reason ?? "filtered"})`).join(", ")}`);
      }
      if (plan.tools.missingToolPaths.length > 0) {
        console.log(`${pc.dim("missing tools:")} ${plan.tools.missingToolPaths.join(", ")}`);
      }
    }
    runtime.print?.(plan);
    console.log(`${pc.dim("command:")}  ${formatCommand(plan.cliCommand.cmd, plan.cliCommand.args)}`);
    if (plan.hcCommand) {
      console.log(`${pc.dim("hc:")}       ${formatCommand(plan.hcCommand.cmd, plan.hcCommand.args)}`);
    }
    if (plan.watcher) {
      const lifecycle = plan.watcher.files.length === 0 ? "auto-remove (--rm)" : "retained (--watch)";
      console.log(`${pc.dim("watcher:")}  ${plan.watcher.name} | async delivery | ${lifecycle} | blocked timeout=${plan.watcher.blockedTimeout}s | ${plan.watcher.files.join(" or ") || (plan.watcher.notifyOnFailure ? "delivery errors only" : "delivery only")}`);
    }
    if (plan.replyTo) {
      console.log(`${pc.dim("reply-to:")} ${plan.replyTo}`);
    }
    if (plan.taskEnvelope) {
      console.log(`${pc.dim("envelope:")} ${plan.taskEnvelope}`);
    }
    for (const note of plan.cliCommand.notes) {
      console.log(`${pc.yellow("note:")}     ${note}`);
    }
  }

  function registerTeamCommands() {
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
          console.log(`${role} -> ${member.bot} (${member.mode}) spawn=[${member.spawn.join(", ")}] skills=[${member.skills.join(", ")}] role-skills=[${member.roleSkills.join(", ")}]`);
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
          const summaries = [];
          for (const role of Object.keys(t.roles)) {
            const plan = await buildPlanFromOpts(undefined, { ...opts, role }, name);
            const extra = runtime.summary?.(plan);
            const fields = {
              ...launchSummary(plan),
              ...extra?.fields,
              sessionProfile: plan.sessionProfile,
              sessionRulesPath: plan.sessionRulesPath,
              spawn: t.roles[role].spawn,
              skills: (plan.skills ?? []).map(({ name: skillName, source }) => ({ name: skillName, source })),
            };
            summaries.push({ fields, text: extra?.text ?? "" });
          }
          if (opts.json) {
            const roles = summaries.map(summary => summary.fields);
            return console.log(JSON.stringify({ team: name, leader: t.leader, roles }, null, 2));
          }
          console.log(`${name} leader=${t.leader} cwd=${summaries[0].fields.cwd}`);
          for (const { fields, text } of summaries) {
            const { role, bot, mode, spawn, launch, trust, sessionProfile, sessionRulesPath } = fields;
            console.log(`${role} -> ${bot} (${mode}) spawn=[${spawn.join(", ")}] ${launch.cli}/${launch.provider ?? "default"}/${launch.model ?? "default"} (${launch.thinking ?? "-"}) trust=${trust}${text}`);
            console.log(`  sessionProfile: ${JSON.stringify(sessionProfile)}\n  sessionRulesPath: ${sessionRulesPath}`);
          }
          return;
        }
        printLaunchPlan(await buildPlanFromOpts(undefined, opts, name), !!opts.json);
      });
    addCommonLaunchOptions(team.command("run <team>").description("Start a new team run at the leader")
      .option("--json", "Emit JSON launch receipt: interactive target with --bg, or target and watcher with --bg --async --task/--brief"),
      "Target cwd (default: current directory)")
      .action(async (name, opts) => {
        process.exitCode = runtime.execute(await buildPlanFromOpts(undefined, opts, name), !!opts.json);
      });
  }

  registerTeamCommands();
  addCommonLaunchOptions(
    program
      .command("resolve [bot-ref]")
      .option("--role <role>", "Preview an allowed child role in the current team")
      .description("Dry-run: show composed cwd+bot+repo context, launch, and exact command; forward native CLI args after --")
      .option("--json", "Output JSON", false),
    "Working directory for the launched agent (default: current directory)"
  ).action(async (botRef: string, opts: Record<string, unknown>) => {
    const plan = await buildPlanFromOpts(botRef, opts);
    printLaunchPlan(plan, Boolean(opts.json));
  });

  addCommonLaunchOptions(
    program
      .command("run [bot-ref]")
      .option("--role <role>", "Launch an allowed child role in the current team")
      .description("Launch a bot interactively or managed in background via hc (--bg); forward native CLI args after --")
      .option("--json", "Emit JSON launch receipt: interactive target with --bg, or target and watcher with --bg --async --task/--brief"),
    "Working directory for the launched agent (default: current directory)"
  ).action(async (botRef: string, opts: Record<string, unknown>) => {
    const plan = await buildPlanFromOpts(botRef, opts);
    process.exitCode = runtime.execute(plan, Boolean(opts.json));
  });
}
