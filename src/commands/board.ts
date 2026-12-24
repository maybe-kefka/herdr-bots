import { Command, Option } from "commander";
import pc from "picocolors";
import {
  boardStatus, startBoardBackground, startBoardForeground, stopBoard, type BoardStatusReport,
} from "../core/board-service.js";
import { DEFAULT_BOARD_HOST, defaultBoardPort } from "../core/board.js";
import { resolveBotsPaths } from "../core/paths.js";
import { workspaceHomeOpts } from "./shared.js";

function printBoardReport(report: BoardStatusReport, asJson: boolean, title?: string): void {
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (title) console.log(pc.bold(title));
  console.log(`board:      ${report.running ? pc.green("running") : pc.dim("stopped")}`);
  if (report.running) {
    console.log(`url:        ${report.url}`);
    if (report.openUrl) console.log(`open:       ${report.openUrl}`);
    console.log(`pid:        ${report.pid}`);
    console.log(`hcTerminal: ${report.hcTerminal ?? "-"}`);
    console.log(`hostHome:   ${report.hostHome}`);
    console.log(`workspaces: ${report.workspaces.join(", ")}`);
  } else {
    console.log(`home:       ${report.home}`);
  }
  if (report.staleServerFile) console.log(`stale:      ${report.staleServerFile}`);
}

export function registerBoardCommand(program: Command): void {
  const board = program
    .command("board [action]")
    .description("Run, inspect or stop the single-instance Kanban and ask board (default action: start)")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--host <addr>", "Bind address", DEFAULT_BOARD_HOST)
    .option("--port <number>", "Listen port (default: BOTS_BOARD_PORT or 4317)")
    .option("--bg", "Start managed in background via hc run --bg", false)
    .option("--public-url <baseUrl>", "External base URL used to build direct item links")
    .option("--json", "Output JSON", false)
    .addOption(new Option("--internal-serve", "Internal foreground server used by --bg").hideHelp());

  board.action(async (actionRaw: string | undefined, opts: Record<string, unknown>) => {
    const action = actionRaw ?? "start";
    if (!["start", "status", "stop"].includes(action)) {
      throw new Error(`Unknown board action "${action}". Use start, status or stop.`);
    }
    const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
    const home = paths.home;
    const host = String(opts.host ?? DEFAULT_BOARD_HOST).trim();
    if (!host || /\s/.test(host)) throw new Error(`Invalid --host "${String(opts.host)}".`);
    const port = Number(opts.port ?? defaultBoardPort(process.env));
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      throw new Error(`Invalid --port "${String(opts.port)}": expected an integer from 0 to 65535.`);
    }
    const publicUrlRaw = typeof opts.publicUrl === "string" ? opts.publicUrl.trim() : null;
    let publicUrl: string | null = null;
    if (publicUrlRaw) {
      let parsed: URL;
      try { parsed = new URL(publicUrlRaw); } catch { throw new Error(`Invalid --public-url "${publicUrlRaw}".`); }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error(`Invalid --public-url "${publicUrlRaw}": expected http(s) URL.`);
      }
      publicUrl = publicUrlRaw.replace(/\/+$/, "");
    }

    if (action === "status") {
      const report = await boardStatus({ home, host, port, publicUrl, env: process.env });
      printBoardReport(report, Boolean(opts.json));
      return;
    }
    if (action === "stop") {
      const result = await stopBoard({ home, host, port, publicUrl, env: process.env });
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

    if (opts.bg) {
      const report = await startBoardBackground({ home, host, port, publicUrl, env: process.env });
      printBoardReport(report, Boolean(opts.json), report.reused ? "Board already running (reused)" : "Board started in background");
      return;
    }

    const result = await startBoardForeground({
      home,
      host,
      port,
      publicUrl,
      env: process.env,
      internalServe: Boolean(opts.internalServe),
    });
    if (result.mode === "reuse" && result.report) {
      printBoardReport({ ...result.report, reused: true, registered: Boolean(result.registered) }, Boolean(opts.json), "Board already running (reused)");
      return;
    }
    const info = result.info!;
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
      workspaces: [info.home],
      source: "foreground",
      started: true,
    };
    printBoardReport(report, Boolean(opts.json), "Board listening");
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
  });
}
