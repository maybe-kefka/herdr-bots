import type { IncomingMessage, ServerResponse } from "node:http";
import { existsSync, statSync } from "node:fs";
import { collectWorkspaceCatalog } from "../runner/catalog.js";
import { scanTaskHandlers } from "@herdr-bots/collab/task-handlers";
import { withResidentInstances } from "@herdr-bots/collab/task-residents";
import { scanTaskHandlerBots } from "../config/handlers.js";
import { TASK_HANDLERS_PATH } from "@herdr-bots/protocol/task-handlers";
import { resolveCatalogHome, WORKSPACE_CATALOG_PATH } from "./catalog.js";
import { sendJson } from "./http.js";
import { BoardServerArtifactRoutes } from "./routes-artifacts.js";

// 工作区能力清单只读路由：按注册工作区返回 bots、teams、launches 与受控工作树。
export abstract class BoardServerCatalogRoutes extends BoardServerArtifactRoutes {
  protected async handleWorkspaceCatalogApi(
    _req: IncomingMessage, res: ServerResponse, url: URL, method: string, pathname: string,
  ): Promise<boolean> {
    if (pathname === TASK_HANDLERS_PATH) {
      if (method !== "GET") {
        sendJson(res, 405, { error: "method not allowed" });
        return true;
      }
      const snapshot = this.registry.snapshot();
      const catalog = scanTaskHandlers(snapshot, scanTaskHandlerBots);
      sendJson(res, 200, withResidentInstances(this.home, catalog, this.terminalSnapshot.terminals));
      return true;
    }
    if (pathname !== WORKSPACE_CATALOG_PATH) return false;
    if (method !== "GET") {
      sendJson(res, 405, { error: "method not allowed" });
      return true;
    }
    const resolved = resolveCatalogHome(url.searchParams.get("home"), candidate => this.findRegistered(candidate));
    if (!resolved.ok) {
      sendJson(res, resolved.status, { error: resolved.error });
      return true;
    }
    const home = resolved.home;
    let isDirectory = false;
    try {
      isDirectory = existsSync(home) && statSync(home).isDirectory();
    } catch {
      isDirectory = false;
    }
    if (!isDirectory) {
      sendJson(res, 404, { error: "workspace directory not found" });
      return true;
    }
    try {
      const catalog = await collectWorkspaceCatalog(home, {
        env: this.env,
        ...(this.options.catalogExecutor ? { executor: this.options.catalogExecutor } : {}),
      });
      sendJson(res, 200, catalog);
    } catch (error) {
      sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
}
