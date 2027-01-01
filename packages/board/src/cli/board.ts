import { type Command, Option } from "commander";
import pc from "picocolors";
import {
  boardStatus, runBoardTuiClient, runBoardWebClient, startBoardBackground, startBoardForeground,
  stopBoard, type BoardStatusReport,
} from "../lifecycle/index.js";
import { readBoardHost, readBoardPort, readBoardPublicUrl } from "../config/board-address.js";
import { resolveBoardSettings } from "../config/board-config.js";
import { createSessionProvider } from "../runner/session-provider.js";
import { resolveBotsPaths } from "@herdr-bots/bots/workspace";
import {
  BoardImportBlockedError, executeBoardImport, migrateBoard, previewBoardImport, type BoardImportReport,
} from "@herdr-bots/collab/maintenance";
import {
  addWorkspaceStoreOptions, requireMigratableStoreHome, resolveCliHomes, type StoreHomeFlags,
} from "./store-home.js";
import { workspaceHomeOpts } from "./workspace.js";

function printBoardReport(report: BoardStatusReport, asJson: boolean, title?: string): void {
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (title) console.log(pc.bold(title));
  console.log(`board:      ${report.running ? pc.green("running") : pc.dim("stopped")}`);
  if (report.running) {
    console.log(`${report.openUrl ? "web" : "api"}:        ${report.url ?? "-"}`);
    if (report.openUrl) console.log(`open:       ${report.openUrl}`);
    console.log(`pid:        ${report.pid}`);
    console.log(`hcTerminal: ${report.hcTerminal ?? "-"}`);
    console.log(`hostHome:   ${report.hostHome}`);
    console.log(`default:    ${report.defaultWorkspace ?? report.hostHome ?? "-"}`);
    if (report.defaultWorkspaceError) console.log(`defaultErr: ${report.defaultWorkspaceError}`);
    console.log(`mode:       ${report.openUrl ? "web" : "api-only"}`);
    console.log(`sessions:   ${report.activeSessions}`);
    if (report.staleBuild === true) console.log("update:     available (restart board: board stop && board --bg)");
    console.log(`workspaces: ${report.workspaces.length} registered`);
    for (const workspace of report.workspaces) console.log(`  - ${workspace}`);
  } else {
    console.log(`home:       ${report.home}`);
  }
  if (report.staleServerFile) console.log(`stale:      ${report.staleServerFile}`);
  console.log("commands:   board web | board tui | board status | board stop");
}


function resolveMigrateTarget(options: StoreHomeFlags): string {
  const homes = resolveCliHomes(options, process.env, { allowUnresolvedCaller: true });
  requireMigratableStoreHome(homes.storeHome, homes.explicitStoreHome);
  return homes.storeHome;
}

function printImportReport(report: BoardImportReport): void {
  console.log(`${report.dryRun ? "Dry run" : "Import"}: ${report.database}`);
  console.log(`fingerprint: ${report.fingerprint}`);
  console.log(`blocked:     ${report.blocked ? "yes" : "no"}`);
  console.log(`target:      ${report.target.exists ? `exists (v${report.target.version ?? "?"})` : "will be created"}`);
  for (const source of report.sources) {
    console.log(`source ${source.sourceId}: ${source.home} [${source.status}]`);
    console.log(`  version: ${source.version ?? "-"} fingerprint: ${source.fingerprint}`);
    console.log(`  counts: tasks=${source.counts.tasks ?? 0} asks=${source.counts.asks ?? 0} artifacts=${source.counts.artifacts ?? 0} files=${source.counts.task_files ?? 0}`);
    if (source.activeTerminals.length) console.log(`  activeTerminals: ${source.activeTerminals.length}`);
    if (source.inflightQueue.length) console.log(`  inflightQueue: ${source.inflightQueue.length}`);
    if (source.unknownDeliveries.length) console.log(`  unknownDeliveries: ${source.unknownDeliveries.length}`);
    if (source.taskFiles.missing.length) console.log(`  missingFiles: ${source.taskFiles.missing.length}`);
    if (source.archived) console.log(`  archived: ${source.backupDir}`);
  }
  console.log(`globalInboxScopeImpact: ${report.globalInboxScopeImpact.note}`);
  for (const row of report.globalInboxScopeImpact.workspaces) {
    console.log(`  - ${row.path} (${row.workspaceId}) tasks=${row.tasks} asks=${row.asks} artifacts=${row.artifacts} files=${row.files}`);
  }
  const planned = report.planned;
  console.log(`planned: inserted=${planned.inserted} skipped=${planned.skipped}`);
  for (const [table, counts] of Object.entries(planned.byTable)) {
    if (counts.insert || counts.skipped) console.log(`  ${table}: +${counts.insert} / skipped ${counts.skipped}`);
  }
  for (const conflict of report.conflicts) {
    const extras = [
      conflict.scope ? `scope=${conflict.scope.kind}:${conflict.scope.id}` : "",
      conflict.name ? `name=${conflict.name}` : "",
      conflict.existing ? `existing=${conflict.existing.source}:${conflict.existing.id}` : "",
      conflict.incoming ? `incoming=${conflict.incoming.source}:${conflict.incoming.id}` : "",
      conflict.suggestion ? `suggestion=${conflict.suggestion}` : "",
    ].filter(Boolean).join(" ");
    console.log(`conflict: ${conflict.kind} ${conflict.source}${conflict.id ? ` ${conflict.id}` : ""}: ${conflict.detail}${extras ? ` (${extras})` : ""}`);
  }
  for (const reason of report.blockedReasons) console.log(`blocked: ${reason}`);
  if (report.executed) {
    console.log(`Imported ${report.imported}, skipped ${report.skipped}, archived ${report.archived}, resumed ${report.resumed}`);
    console.log(`attachments: total=${report.attachments.total} prepared=${report.attachments.prepared} reused=${report.attachments.reused}`);
  }
  for (const warning of report.warnings) console.warn(warning);
}

export function registerBoardCommand(program: Command): void {
  addWorkspaceStoreOptions(
    program.command("migrate"),
    "Target host store directory for migration or import",
  )
    .description("Explicitly upgrade legacy Board JSON or older SQLite schemas to v3, or import other workspace Board databases")
    .option("--dry-run", "Preview the full upgrade or import on a private copy without writing anything")
    .option("--json", "Output JSON")
    .option("--fingerprint <hash>", "Require the source fingerprint reported by --dry-run --json")
    .option("--manifest <file>", "JSON import manifest with sources and optional fingerprint")
    .option("--import-from <dir>", "Import a separate workspace Board database (repeatable)",
      (value: string, previous: string[]) => [...previous, value], [] as string[])
    .action((options: {
      home?: string; global?: boolean; storeHome?: string; dryRun?: boolean; json?: boolean;
      fingerprint?: string; manifest?: string; importFrom?: string[];
    }) => {
      const home = resolveMigrateTarget(options);
      const importFrom = Array.isArray(options.importFrom) ? options.importFrom : [];
      const request = {
        importFrom,
        ...(options.manifest !== undefined ? { manifest: options.manifest } : {}),
        ...(options.fingerprint !== undefined ? { fingerprint: options.fingerprint } : {}),
      };
      if (importFrom.length > 0 || options.manifest !== undefined) {
        let report: BoardImportReport;
        if (options.dryRun) report = previewBoardImport(home, request);
        else {
          try { report = executeBoardImport(home, request); }
          catch (error) {
            if (error instanceof BoardImportBlockedError && options.json) {
              console.log(JSON.stringify(error.report, null, 2));
              console.error(`board: ${error.message}`);
              process.exitCode = 1;
              return;
            }
            throw error;
          }
        }
        if (options.json) console.log(JSON.stringify(report, null, 2));
        else printImportReport(report);
        return;
      }
      const report = migrateBoard(home, Boolean(options.dryRun), { fingerprint: options.fingerprint });
      if (options.json) console.log(JSON.stringify(report, null, 2));
      else {
        console.log(`${report.dryRun ? "Dry run" : "Migration"}: ${report.database}`);
        console.log(`version:    ${report.from} -> ${report.to}`);
        console.log(`fingerprint: ${report.sourceFingerprint}`);
        for (const [table, count] of Object.entries(report.counts)) console.log(`${table}: ${count}`);
        if (!report.dryRun) console.log(`Imported ${report.imported}, archived ${report.archived} ${report.backupDir}`);
        for (const conflict of report.conflicts) console.log(`conflict: ${conflict.kind} ${conflict.source}${conflict.id ? ` ${conflict.id}` : ""}: ${conflict.detail}`);
        for (const orphan of report.orphans) console.log(`orphan: ${orphan.kind} ${orphan.source}: ${orphan.detail}`);
        for (const warning of report.warnings) console.warn(warning);
      }
    });

  const board = program
    .argument("[action]")
    .description("Run, inspect or stop the single-instance Kanban and ask board (actions: start, status, stop, web, tui)")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--host <addr>", "Bind address (env/config or 127.0.0.1)")
    .option("--port <number>", "Listen port (env/config or 4317)")
    .option("--api-only", "Serve REST and SSE without the Web UI")
    .option("--allow-origin <origin>", "Allow one HTTP(S) frontend origin to use the API with Bearer authentication")
    .option("--bg", "Start managed in background via hc run --bg", false)
    .option("--public-url <baseUrl>", "External base URL used to build direct item links")
    .option("--json", "Output JSON", false)
    .addOption(new Option("--internal-serve", "Internal foreground server used by --bg").hideHelp())
    .addOption(new Option("--internal-path <path>", "Internal caller PATH forwarded to detached board").hideHelp());

  board.action(async (actionRaw: string | undefined, opts: Record<string, unknown>) => {
    const action = actionRaw ?? "start";
    if (!["start", "status", "stop", "web", "tui"].includes(action)) {
      throw new Error(`Unknown board action "${action}". Use start, status, stop, web or tui.`);
    }
    const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
    const home = paths.home;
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
    if (action !== "start" && (opts.apiOnly || opts.allowOrigin !== undefined)) {
      throw new Error("--api-only and --allow-origin are only available for board start.");
    }
    const serverOptions = {
      apiOnly: Boolean(opts.apiOnly),
      allowOrigin: typeof opts.allowOrigin === "string" ? opts.allowOrigin : undefined,
    };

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
          console.log(`${result.report.openUrl ? "web" : "api"}:        ${result.report.url ?? "-"}`);
          if (result.report.openUrl) console.log(`open:       ${result.report.openUrl}`);
          console.log(`default:    ${result.report.defaultWorkspace ?? result.report.hostHome ?? "-"}`);
          console.log(`workspaces: ${result.report.workspaces.length} registered`);
          console.log(`hint:       ${result.report.openUrl ? "open the Web link above or " : ""}rerun "board tui" in a TTY`);
        }
        return;
      }
      if (result.code !== 0) process.exitCode = result.code;
      return;
    }

    if (opts.bg) {
      const report = await startBoardBackground({ home, settings, env: process.env, ...serverOptions });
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
      ...serverOptions,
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
      openUrl: result.controller?.webEnabled ? `${info.url}/?token=${encodeURIComponent(info.token)}` : null,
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
