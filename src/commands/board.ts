import { Command, Option } from "commander";
import pc from "picocolors";
import {
  boardStatus, startBoardBackground, startBoardForeground, stopBoard, type BoardStatusReport,
} from "../core/board-service.js";
import { resolveBoardSettings } from "../core/board-config.js";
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
    console.log(`mode:       ${report.autoShutdown ? "auto" : "persistent"}`);
    console.log(`sessions:   ${report.activeSessions}`);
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
    .option("--host <addr>", "Bind address (env/config or 127.0.0.1)")
    .option("--port <number>", "Listen port (env/config or 4317)")
    .option("--bg", "Start managed in background via hc run --bg", false)
    .option("--public-url <baseUrl>", "External base URL used to build direct item links")
    .option("--json", "Output JSON", false)
    .addOption(new Option("--internal-serve", "Internal foreground server used by --bg").hideHelp())
    .addOption(new Option("--internal-auto", "Internal auto-managed lifecycle used by bots run").hideHelp())
    .addOption(new Option("--internal-idle-grace-ms <ms>", "Internal auto-shutdown idle grace").hideHelp());

  board.action(async (actionRaw: string | undefined, opts: Record<string, unknown>) => {
    const action = actionRaw ?? "start";
    if (!["start", "status", "stop"].includes(action)) {
      throw new Error(`Unknown board action "${action}". Use start, status or stop.`);
    }
    const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
    const home = paths.home;
    let cliHost: string | undefined;
    if (opts.host !== undefined) {
      const normalized = typeof opts.host === "string" ? opts.host.trim() : "";
      if (!normalized || /[\s\x00-\x1f\x7f]/.test(normalized) || normalized === "iface:") {
        throw new Error(`Invalid --host "${String(opts.host)}".`);
      }
      cliHost = normalized;
    }
    let cliPort: number | undefined;
    if (opts.port !== undefined) {
      cliPort = Number(opts.port);
      if (!Number.isInteger(cliPort) || cliPort < 0 || cliPort > 65535) {
        throw new Error(`Invalid --port "${String(opts.port)}": expected an integer from 0 to 65535.`);
      }
    }
    let cliPublicUrl: string | null | undefined;
    let publicUrlSpecified = false;
    if (opts.publicUrl !== undefined) {
      publicUrlSpecified = true;
      const raw = typeof opts.publicUrl === "string" ? opts.publicUrl.trim() : "";
      if (!raw) {
        cliPublicUrl = null;
      } else {
        let parsed: URL;
        try { parsed = new URL(raw); } catch { throw new Error(`Invalid --public-url "${raw}".`); }
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error(`Invalid --public-url "${raw}": expected http(s) URL.`);
        }
        cliPublicUrl = raw.replace(/\/+$/, "");
      }
    }
    const resolved = resolveBoardSettings({
      home,
      env: process.env,
      host: cliHost,
      port: cliPort,
      publicUrl: cliPublicUrl,
      publicUrlSpecified,
    });
    const { host, port, publicUrl } = resolved;
    let idleGraceMs: number | undefined;
    if (opts.internalIdleGraceMs !== undefined) {
      idleGraceMs = Number(opts.internalIdleGraceMs);
      if (!Number.isInteger(idleGraceMs) || idleGraceMs < 0) {
        throw new Error(`Invalid --internal-idle-grace-ms "${String(opts.internalIdleGraceMs)}".`);
      }
    }

    if (action === "status") {
      const report = await boardStatus({ home, host, port, publicUrl, env: process.env, resolved: true });
      printBoardReport(report, Boolean(opts.json));
      return;
    }
    if (action === "stop") {
      const result = await stopBoard({ home, host, port, publicUrl, env: process.env, resolved: true });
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
      const report = await startBoardBackground({ home, host, port, publicUrl, env: process.env, resolved: true });
      printBoardReport(report, Boolean(opts.json), report.reused ? "Board already running (reused)" : "Board started in background");
      return;
    }

    const result = await startBoardForeground({
      home,
      host,
      port,
      publicUrl,
      env: process.env,
      resolved: true,
      internalServe: Boolean(opts.internalServe),
      internalAuto: Boolean(opts.internalAuto),
      ...(idleGraceMs !== undefined ? { idleGraceMs } : {}),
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
      autoShutdown: result.autoShutdown ?? Boolean(opts.internalAuto),
      activeSessions: result.activeSessions ?? 0,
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
