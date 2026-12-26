import type { Command } from "commander";
import {
  addArtifact, artifactToView, baseUrlFor, listArtifacts, removeArtifact,
  type BoardServerInfo,
} from "../board/store/index.js";
import { discoverWorkspaceBoard, registerBoardWorkspace } from "../board/lifecycle/index.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { addWorkspaceOption, workspaceHomeOpts } from "../workspace/cli-helpers.js";

function artifactBoardUrl(info: BoardServerInfo, id: string): string {
  const base = info.publicUrl ? info.publicUrl.replace(/\/+$/, "") : baseUrlFor(info.host, info.port);
  return `${base}/?token=${encodeURIComponent(info.token)}#artifact=${encodeURIComponent(id)}`;
}

function workspaceFor(opts: Record<string, unknown>): string {
  const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
  return paths.home;
}

export function registerArtifactCommand(program: Command): void {
  const artifact = program
    .command("artifact")
    .description("Register local files, directories or external URLs as board artifacts and preview them in an opaque-origin sandbox");

  addWorkspaceOption(artifact.command("add <path-or-url>")
    .description("Register or update a workspace artifact (local file/directory or http/https URL)")
    .option("--name <slug>", "Idempotency key and readable id (^[a-z0-9][a-z0-9_-]{0,63}$)")
    .option("--title <text>", "Display title")
    .option("--scope <slug>", "Task or review scope label")
    .option("--entry <relpath>", "Directory entry file relative to the artifact directory")
    .option("--json", "Output JSON", false))
    .action(async (target: string, opts: Record<string, unknown>) => {
      const home = workspaceFor(opts);
      const cwd = process.cwd();
      const result = addArtifact({
        home,
        target,
        name: typeof opts.name === "string" ? opts.name : undefined,
        title: typeof opts.title === "string" ? opts.title : undefined,
        scope: typeof opts.scope === "string" ? opts.scope : undefined,
        entry: typeof opts.entry === "string" ? opts.entry : undefined,
        cwd,
      });
      const view = artifactToView(result.artifact);
      const discovery = await discoverWorkspaceBoard(home);
      const boardRunning = Boolean(discovery.running && discovery.info);
      if (boardRunning && discovery.info) {
        await registerBoardWorkspace(discovery.info, home);
      }
      const url = boardRunning && discovery.info ? artifactBoardUrl(discovery.info, result.artifact.id) : null;
      const sandboxUrl = view.sandboxPath ?? result.artifact.source;
      const payload = {
        id: result.artifact.id,
        title: result.artifact.title,
        kind: result.artifact.kind,
        sourceType: result.artifact.sourceType,
        scope: result.artifact.scope,
        name: result.artifact.name,
        source: result.artifact.source,
        exists: view.exists,
        sandboxPath: view.sandboxPath,
        sandboxUrl,
        boardRunning,
        url,
        created: result.created,
        updated: result.updated,
      };
      if (opts.json) {
        console.log(JSON.stringify(payload, null, 2));
        return;
      }
      console.log(`Recorded artifact: ${payload.id}`);
      console.log(`title: ${payload.title}`);
      console.log(`kind: ${payload.kind} (${payload.sourceType})`);
      console.log(`scope: ${payload.scope ?? "-"}`);
      console.log(`sandboxUrl: ${payload.sandboxUrl}`);
      console.log(`boardRunning: ${payload.boardRunning}`);
      console.log(`url: ${payload.url ?? "(board not running; start it with: bots board)"}`);
      console.log(`home: ${home}`);
    });

  addWorkspaceOption(artifact.command("ls")
    .description("List workspace artifacts ordered by updatedAt descending")
    .option("--scope <slug>", "Filter by scope")
    .option("--json", "Output JSON", false))
    .action((opts: Record<string, unknown>) => {
      const home = workspaceFor(opts);
      const scope = typeof opts.scope === "string" && opts.scope.trim() ? opts.scope.trim() : null;
      const views = listArtifacts(home)
        .filter(item => !scope || item.scope === scope)
        .map(artifactToView);
      if (opts.json) {
        console.log(JSON.stringify(views, null, 2));
        return;
      }
      if (views.length === 0) {
        console.log("No artifacts.");
        return;
      }
      for (const view of views) {
        const state = view.exists ? "ok" : "missing";
        console.log(`${view.id}  ${view.kind}/${view.sourceType}  ${state}  ${view.scope ?? "-"}  ${view.updatedAt}  ${view.title}`);
      }
    });

  addWorkspaceOption(artifact.command("rm <id>")
    .description("Remove artifact metadata only; source files and directories are kept")
    .option("--json", "Output JSON", false))
    .action(async (id: string, opts: Record<string, unknown>) => {
      const home = workspaceFor(opts);
      const removed = removeArtifact(home, id);
      const discovery = await discoverWorkspaceBoard(home);
      const boardRunning = Boolean(discovery.running && discovery.info);
      if (boardRunning && discovery.info) {
        await registerBoardWorkspace(discovery.info, home);
      }
      const payload = { id: removed.id, home, removed: true, source: removed.source, boardRunning };
      if (opts.json) {
        console.log(JSON.stringify(payload, null, 2));
        return;
      }
      console.log(`Removed artifact metadata: ${removed.id} (source kept: ${removed.source})`);
    });
}
