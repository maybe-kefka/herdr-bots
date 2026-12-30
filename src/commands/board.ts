import { Command, Option } from "commander";
import { resolve } from "node:path";
import pc from "picocolors";
import {
  boardStatus, runBoardTuiClient, runBoardWebClient, startBoardBackground, startBoardForeground,
  stopBoard, type BoardStatusReport,
} from "../board/lifecycle/index.js";
import { runBoardLinkMode } from "../board/lifecycle/board-link.js";
import { readBoardHost, readBoardPort, readBoardPublicUrl } from "../config/board-address.js";
import { resolveBoardSettings } from "../config/board-config.js";
import { createSessionProvider } from "../runner/session-provider.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { workspaceHomeOpts } from "../workspace/cli-helpers.js";

function printBoardReport(report: BoardStatusReport, asJson: boolean, title?: string): void {
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (title) console.log(pc.bold(title));
  console.log(`board:      ${report.running ? pc.green("running") : pc.dim("stopped")}`);
  if (report.running) {
    console.log(`web:        ${report.url ?? "-"}`);
    if (report.openUrl) console.log(`open:       ${report.openUrl}`);
    console.log(`pid:        ${report.pid}`);
    console.log(`hcTerminal: ${report.hcTerminal ?? "-"}`);
    console.log(`hostHome:   ${report.hostHome}`);
    console.log(`default:    ${report.defaultWorkspace ?? report.hostHome ?? "-"}`);
    if (report.defaultWorkspaceError) console.log(`defaultErr: ${report.defaultWorkspaceError}`);
    console.log(`mode:       ${report.autoShutdown ? "auto" : "persistent"}`);
    console.log(`sessions:   ${report.activeSessions}`);
    if (report.staleBuild === true) console.log("update:     available (restart board: bots board stop && bots board --bg)");
    console.log(`workspaces: ${report.workspaces.length} registered`);
    for (const workspace of report.workspaces) console.log(`  - ${workspace}`);
  } else {
    console.log(`home:       ${report.home}`);
  }
  if (report.staleServerFile) console.log(`stale:      ${report.staleServerFile}`);
  console.log("commands:   bots board web | bots board tui | bots board status | bots board stop");
}

export function registerBoardCommand(program: Command): void {
  const board = program
    .command("board [action]")
    .description("Run, inspect or stop the single-instance Kanban and ask board (actions: start, status, stop, web, tui)")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--host <addr>", "Bind address (env/config or 127.0.0.1)")
    .option("--port <number>", "Listen port (env/config or 4317)")
    .option("--bg", "Start managed in background via hc run --bg", false)
    .option("--public-url <baseUrl>", "External base URL used to build direct item links")
    .option("--json", "Output JSON", false)
    .addOption(new Option("--internal-serve", "Internal foreground server used by --bg").hideHelp())
    .addOption(new Option("--internal-auto", "Internal auto-managed lifecycle used by bots run").hideHelp())
    .addOption(new Option("--internal-idle-grace-ms <ms>", "Internal auto-shutdown idle grace").hideHelp())
    .addOption(new Option("--internal-path <path>", "Internal caller PATH forwarded to detached board").hideHelp())
    .addOption(new Option("--internal-link", "Internal lightweight board-link lease holder").hideHelp())
    .addOption(new Option("--internal-board-home <dir>", "Internal host workspace home for the board").hideHelp())
    .addOption(new Option("--internal-session-id <id>", "Internal session lease id").hideHelp())
    .addOption(new Option("--internal-parent-tab <tabId>", "Internal parent Tab terminal id for the Bot tree").hideHelp())
    .addOption(new Option("--internal-bot <name>", "Internal bot name for the lease").hideHelp());

  board.action(async (actionRaw: string | undefined, opts: Record<string, unknown>) => {
    const action = actionRaw ?? "start";
    if (!["start", "status", "stop", "web", "tui"].includes(action)) {
      throw new Error(`Unknown board action "${action}". Use start, status, stop, web or tui.`);
    }
    const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
    const home = paths.home;
    if (opts.internalLink) {
      const sessionId = typeof opts.internalSessionId === "string" && opts.internalSessionId.trim()
        ? opts.internalSessionId.trim()
        : `link-${process.pid}`;
      const hostHome = typeof opts.internalBoardHome === "string" && opts.internalBoardHome.trim()
        ? resolve(opts.internalBoardHome.trim())
        : home;
      const bot = typeof opts.internalBot === "string" && opts.internalBot.trim() ? opts.internalBot.trim() : null;
      const parentTab = typeof opts.internalParentTab === "string" && opts.internalParentTab.trim()
        ? opts.internalParentTab.trim()
        : null;
      const code = await runBoardLinkMode({ home, hostHome, sessionId, bot, parentTab, env: process.env });
      process.exit(code);
    }
    const cliHost = opts.host === undefined ? undefined : readBoardHost(opts.host, "--host");
    const cliPort = opts.port === undefined
      ? undefined
      : readBoardPort(Number(opts.port), "--port", String(opts.port));
    let cliPublicUrl: string | null | undefined;
    let publicUrlSpecified = false;
    if (opts.publicUrl !== undefined) {
      publicUrlSpecified = true;
      cliPublicUrl = typeof opts.publicUrl === "string" && opts.publicUrl.trim() === ""
        ? null
        : readBoardPublicUrl(opts.publicUrl, "--public-url");
    }
    const settings = resolveBoardSettings({
      home,
      env: process.env,
      host: cliHost,
      port: cliPort,
      publicUrl: cliPublicUrl,
      publicUrlSpecified,
    });
    let idleGraceMs: number | undefined;
    if (opts.internalIdleGraceMs !== undefined) {
      idleGraceMs = Number(opts.internalIdleGraceMs);
      if (!Number.isInteger(idleGraceMs) || idleGraceMs < 0) {
        throw new Error(`Invalid --internal-idle-grace-ms "${String(opts.internalIdleGraceMs)}".`);
      }
    }

    if (action === "status") {
      const report = await boardStatus({ home, settings, env: process.env });
      printBoardReport(report, Boolean(opts.json));
      return;
    }
    if (action === "stop") {
      const result = await stopBoard({ home, settings, env: process.env });
      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(result.stopped
          ? `Stopped board instance${result.hostHome ? ` (${result.hostHome})` : ""}.`
          : "Board is not running.");
        if (result.removedServerFile) console.log(`Removed stale server file: ${result.removedServerFile}`);
      }
      return;
    }

    if (action === "web") {
      const result = await runBoardWebClient({
        home, settings, env: process.env, json: Boolean(opts.json),
        stdoutTTY: Boolean(process.stdout.isTTY),
      });
      const title = result.report.reused ? "Board already running (reused)" : "Board started in background";
      printBoardReport(result.report, Boolean(opts.json), title);
      return;
    }
    if (action === "tui") {
      const result = await runBoardTuiClient({
        home, settings, env: process.env, json: Boolean(opts.json),
        stdinTTY: Boolean(process.stdin.isTTY), stdoutTTY: Boolean(process.stdout.isTTY),
        columns: process.stdout.columns ?? 0, rows: process.stdout.rows ?? 0,
      });
      if (result.plain) {
        const title = result.report.reused ? "Board already running (reused)" : "Board started in background";
        if (opts.json) {
          printBoardReport(result.report, true);
        } else {
          console.log(pc.bold(title));
          console.log(pc.yellow("TUI requires an interactive terminal (TTY >= 40x10)."));
          console.log(`web:        ${result.report.url ?? "-"}`);
          if (result.report.openUrl) console.log(`open:       ${result.report.openUrl}`);
          console.log(`default:    ${result.report.defaultWorkspace ?? result.report.hostHome ?? "-"}`);
          console.log(`workspaces: ${result.report.workspaces.length} registered`);
          console.log(`hint:       open the Web link above or rerun "bots board tui" in a TTY`);
        }
        return;
      }
      if (result.code !== 0) process.exitCode = result.code;
      return;
    }

    if (opts.bg) {
      const report = await startBoardBackground({ home, settings, env: process.env });
      printBoardReport(report, Boolean(opts.json), report.reused ? "Board already running (reused)" : "Board started in background");
      return;
    }

    if (opts.internalServe && typeof opts.internalPath === "string" && opts.internalPath.length > 0) {
      process.env.PATH = opts.internalPath;
    }
    const result = await startBoardForeground({
      sessionProvider: createSessionProvider(),
      home,
      settings,
      env: process.env,
      internalServe: Boolean(opts.internalServe),
      internalAuto: Boolean(opts.internalAuto),
      ...(idleGraceMs !== undefined ? { idleGraceMs } : {}),
    });
    if (result.mode === "reuse" && result.report) {
      printBoardReport({ ...result.report, reused: true, registered: Boolean(result.registered) }, Boolean(opts.json), "Board already running (reused)");
      return;
    }
    const info = result.info!;
    const snapshot = result.controller?.workspaceSnapshot();
    const report: BoardStatusReport = {
      running: true,
      url: info.url,
      openUrl: `${info.url}/?token=${encodeURIComponent(info.token)}`,
      pid: info.pid,
      hcTerminal: result.hcTerminal ?? null,
      hostHome: info.home,
      home,
      host: info.host,
      port: info.port,
      publicUrl: info.publicUrl,
      workspaces: snapshot ? [...snapshot.workspaces] : [info.home],
      ...(snapshot ? {
        defaultWorkspace: snapshot.defaultWorkspace,
        defaultWorkspaceSource: snapshot.defaultWorkspaceSource,
        defaultWorkspaceError: snapshot.defaultWorkspaceError,
      } : {}),
      source: "foreground",
      autoShutdown: result.autoShutdown ?? Boolean(opts.internalAuto),
      activeSessions: result.activeSessions ?? 0,
      started: true,
    };
    const controller = result.controller!;
    let closing = false;
    const shutdown = async () => {
      if (closing) return;
      closing = true;
      await controller.stop();
      process.exit(0);
    };
    process.once("SIGINT", () => { void shutdown(); });
    process.once("SIGTERM", () => { void shutdown(); });
    process.once("SIGHUP", () => { void shutdown(); });
    printBoardReport(report, Boolean(opts.json), "Board listening");
  });
}
