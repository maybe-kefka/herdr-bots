import type { Command } from "commander";
import pc from "picocolors";
import type { BotMode, LaunchPlan } from "../types.js";
import { baseUrlFor } from "../board/store/index.js";
import { buildLaunchPlan, executeLaunchPlan, formatCommand, launchSummary } from "../runner/index.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { initTeam, loadTeam, teamNames } from "../workspace/teams.js";
import { parseFallbackOption, workspaceHomeOpts } from "../workspace/cli-helpers.js";

function addCommonLaunchOptions(cmd: Command, defaultCwdDesc: string): Command {
  return cmd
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
    .option("--task <text>", "Task summary text for [TASK] envelope (with --bg)")
    .option("--task-id <id>", "Bind this launch to a board task (defaults to bots task use) and expose BOTS_TASK_ID/BOTS_TASK_DIR")
    .option("--mode <mode>", "Override bot mode (ro|rw)")
    .option("--launch <name>", "Use launches.<name> instead of role, bot or default bindings (exclusive with --cli)")
    .option("--cli <name>", "Explicit adapter name (see bots adapters)")
    .option("--provider <name>", "Explicit provider override")
    .option("--model <id>", "Explicit model override")
    .option("--thinking <level>", "Explicit thinking / effort override")
    .option("--fallback [index]", "Use fallback launch entry (default index: 0)")
    .option("--ephemeral", "Request a temporary session where supported", false)
    .option("--board", "Force the single-instance board on and expose BOTS_BOARD_URL (top-level launches mount under it)")
    .option("--no-board", "Disable the board for this launch even when enabled by default or config");
}

function buildPlanFromOpts(
  botRef: string | undefined,
  opts: Record<string, unknown>,
  passthrough: string[] = [],
  fallbackCwd?: string,
  team?: string,
) {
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
    replyTo: opts.replyTo as string | undefined,
    brief: opts.brief as string | undefined,
    task: opts.task as string | undefined,
    taskId: opts.taskId as string | undefined,
    mode: opts.mode as BotMode | undefined,
    launch: opts.launch as string | undefined,
    cli: opts.cli as string | undefined,
    provider: opts.provider as string | undefined,
    model: opts.model as string | undefined,
    thinking: opts.thinking as string | undefined,
    fallbackIndex: parseFallbackOption(opts.fallback as boolean | string | undefined),
    ephemeral: Boolean(opts.ephemeral),
    board: opts.board as boolean | undefined,
    passthrough,
  });
}

function boardReasonLabel(reason: string | undefined): string {
  if (reason === "--no-board") return "--no-board";
  if (reason === "--board") return "--board";
  if (reason === "config") return "config board=false";
  if (reason === "hc-unavailable") return "hc unavailable";
  return reason ?? "disabled";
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
  if (plan.board.enabled) {
    const board = plan.board;
    const parent = board.mount === "board"
      ? `parent=${board.parent ?? "bots-board"} (outlive-parent, no-notify)`
      : board.mount === "agent"
        ? `parent=${board.parent ?? "-"} (preserved)`
        : "parent=-";
    const attach = board.attach ? `attach=${board.attachCommand ?? "hc attach --history 200 <id>"}` : "attach=off";
    const boardParent = `board-parent=${board.boardParent ?? "-"}`;
    const link = `link=${board.link?.name ?? "-"}`;
    const mount = `mount=${board.mount ?? "-"}`;
    const state = board.action === "reuse"
      ? `reuse ${board.url}${board.hostHome ? ` (hostHome=${board.hostHome})` : ""}`
      : `will-start ${baseUrlFor(board.host, board.port, board.publicUrl)} on run`;
    console.log(`${pc.dim("board:")}    ${state} [${parent}; ${attach}; ${mount}; ${boardParent}; ${link}]`);
  } else {
    const why = boardReasonLabel(plan.board.reason);
    console.log(`${pc.dim("board:")}    disabled (${why})`);
  }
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

function registerTeamCommands(program: Command, passthrough: string[]) {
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
        const roles = [];
        for (const role of Object.keys(t.roles)) {
          const plan = await buildPlanFromOpts(undefined, { ...opts, role }, passthrough, process.cwd(), name);
          roles.push({
            ...launchSummary(plan),
            sessionProfile: plan.sessionProfile,
            sessionRulesPath: plan.sessionRulesPath,
            spawn: t.roles[role].spawn,
            skills: (plan.skills ?? []).map(({ name: skillName, source }) => ({ name: skillName, source })),
          });
        }
        if (opts.json) return console.log(JSON.stringify({ team: name, leader: t.leader, roles }, null, 2));
        console.log(`${name} leader=${t.leader} cwd=${roles[0].cwd}`);
        for (const { role, bot, mode, spawn, launch, trust, board, sessionProfile, sessionRulesPath } of roles) {
          const boardAttach = board.attach ? (board.attachCommand ?? "hc attach --history 200 <id>") : "off";
          const boardText = board.enabled
            ? ` board=${board.action}${board.url ? ` ${board.url}` : ""}[parent=${board.parent ?? "-"};attach=${boardAttach};mount=${board.mount ?? "-"};board-parent=${board.boardParent ?? "-"};link=${board.link?.name ?? "-"}]`
            : ` board=disabled(${boardReasonLabel(board.reason)})`;
          console.log(`${role} -> ${bot} (${mode}) spawn=[${spawn.join(", ")}] ${launch.cli}/${launch.provider ?? "default"}/${launch.model ?? "default"} (${launch.thinking ?? "-"}) trust=${trust}${boardText}`);
          console.log(`  sessionProfile: ${JSON.stringify(sessionProfile)}\n  sessionRulesPath: ${sessionRulesPath}`);
        }
        return;
      }
      printLaunchPlan(await buildPlanFromOpts(undefined, opts, passthrough, process.cwd(), name), !!opts.json);
    });
  addCommonLaunchOptions(team.command("run <team>").description("Start a new team run at the leader")
    .option("--json", "Emit JSON launch receipt: interactive target with --bg, or target and watcher with --bg --async --task/--brief"),
    "Target cwd (default: current directory)")
    .action(async (name, opts) => {
      process.exitCode = executeLaunchPlan(await buildPlanFromOpts(undefined, opts, passthrough, process.cwd(), name), !!opts.json);
    });
}

export function registerRunCommands(program: Command, passthrough: string[] = []): void {
  registerTeamCommands(program, passthrough);
  addCommonLaunchOptions(
    program
      .command("resolve [bot-ref]")
      .option("--role <role>", "Preview an allowed child role in the current team")
      .description("Dry-run: show composed cwd+bot+repo context, launch, and exact command; forward native CLI args after --")
      .option("--json", "Output JSON", false),
    "Working directory for the launched agent (default: current directory)"
  ).action(async (botRef: string, opts: Record<string, unknown>) => {
    const plan = await buildPlanFromOpts(botRef, opts, passthrough);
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
    const plan = await buildPlanFromOpts(botRef, opts, passthrough);
    process.exitCode = executeLaunchPlan(plan, Boolean(opts.json));
  });
}
