import type { Command } from "commander";
import { addArtifact, artifactToView, listArtifacts, removeArtifact } from "@herdr-bots/collab/artifacts";
import { boardBridge, type BoardBridge } from "../client/board-client.js";
import { tokenUrlFor } from "../client/discovery.js";
import { isArtifactView } from "@herdr-bots/protocol/responses";
import type { BoardArtifactView } from "@herdr-bots/protocol";
import { commandRequest, connectCommandBoard } from "../client/command-board.js";
import { resolveBotsPaths } from "@herdr-bots/bots/workspace";
import { addWorkspaceOption, workspaceHomeOpts } from "./workspace.js";

function workspaceFor(opts: Record<string, unknown>): string {
  const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
  return paths.home;
}

export function registerArtifactCommand(program: Command, bridge: BoardBridge = boardBridge): void {
  const artifact = program
    .command("artifact")
    .option("--no-board", "Skip board discovery and connection")
    .description("Register local files, directories or external URLs as board artifacts and preview them in an opaque-origin sandbox");

  function connect(home: string) {
    return connectCommandBoard({ home, boardEnabled: artifact.opts().board, bridge });
  }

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
      const input = {
        home,
        target,
        name: typeof opts.name === "string" ? opts.name : undefined,
        title: typeof opts.title === "string" ? opts.title : undefined,
        scope: typeof opts.scope === "string" ? opts.scope : undefined,
        entry: typeof opts.entry === "string" ? opts.entry : undefined,
        cwd,
      };
      const { enabled, info } = await connect(home);
      let view: BoardArtifactView;
      let created: boolean;
      if (info) {
        const data = await commandRequest(bridge, info, {
          method: "POST", path: "/api/artifacts", body: input, label: "artifact add",
        });
        if (!isArtifactView(data.artifact) || typeof data.created !== "boolean") {
          throw new Error("Invalid Board response. Verify the artifact before retrying.");
        }
        view = data.artifact;
        created = data.created;
      } else {
        const result = addArtifact(input);
        view = artifactToView(result.artifact);
        created = result.created;
      }
      const boardRunning = Boolean(info);
      const url = info ? `${tokenUrlFor(info)}#artifact=${encodeURIComponent(view.id)}` : null;
      const payload = {
        id: view.id, title: view.title, kind: view.kind, sourceType: view.sourceType,
        scope: view.scope, name: view.name, source: view.source, exists: view.exists,
        sandboxPath: view.sandboxPath, sandboxUrl: view.sandboxPath ?? view.source,
        boardRunning, url, created, updated: !created,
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
      console.log(`url: ${payload.url ?? (enabled ? "(board not running; start it with: board)" : "(board disabled)")}`);
      console.log(`home: ${home}`);
    });

  addWorkspaceOption(artifact.command("ls")
    .description("List workspace artifacts ordered by updatedAt descending")
    .option("--scope <slug>", "Filter by scope")
    .option("--json", "Output JSON", false))
    .action(async (opts: Record<string, unknown>) => {
      const home = workspaceFor(opts);
      const scope = typeof opts.scope === "string" && opts.scope.trim() ? opts.scope.trim() : null;
      const { info } = await connect(home);
      let artifacts: BoardArtifactView[];
      if (info) {
        const data = await commandRequest(bridge, info, {
          method: "GET", path: `/api/artifacts?home=${encodeURIComponent(home)}`, label: "artifact ls",
        });
        if (!Array.isArray(data.artifacts) || !data.artifacts.every(isArtifactView)) {
          throw new Error("Invalid Board artifacts response");
        }
        artifacts = data.artifacts;
      } else {
        artifacts = listArtifacts(home).map(artifactToView);
      }
      const views = artifacts.filter(item => !scope || item.scope === scope);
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
      const { info } = await connect(home);
      const removed = info
        ? await commandRequest(bridge, info, {
          method: "POST", path: "/api/artifacts/remove", body: { home, id }, label: "artifact rm",
        })
        : removeArtifact(home, id);
      if (removed.id !== id || typeof removed.source !== "string") throw new Error("Verify artifact removal before retrying.");
      const payload = { id, home, removed: true, source: removed.source, boardRunning: Boolean(info) };
      if (opts.json) {
        console.log(JSON.stringify(payload, null, 2));
        return;
      }
      console.log(`Removed artifact metadata: ${removed.id} (source kept: ${removed.source})`);
    });
}
