import type { IncomingMessage, ServerResponse } from "node:http";
import { runtimeEntries } from "../config/runtime-entries.js";
import { readTask } from "@herdr-bots/collab/storage";
import { readJsonBody, sendJson } from "./http.js";
import { BoardServerCatalogRoutes } from "./routes-catalog.js";
import {
  buildLaunchCliArgs, buildLaunchEnv, defaultLaunchExecutor, launchTimeoutMs, parseLaunchPreview,
  parseLaunchReceipt, parseQuickLaunchBody, resolveQuickLaunchInput, type BoardLaunchCommand,
} from "./launch-service.js";

export const LAUNCH_PREVIEW_PATH = "/api/launch/preview";
export const LAUNCH_PATH = "/api/launch";

// 受控快捷启动路由：预览只 resolve，启动用运行包 CLI 执行并刷新终端快照。
export abstract class BoardServerLaunchRoutes extends BoardServerCatalogRoutes {
  protected async handleLaunchApi(
    req: IncomingMessage, res: ServerResponse, _url: URL, method: string, pathname: string,
  ): Promise<boolean> {
    if (pathname !== LAUNCH_PREVIEW_PATH && pathname !== LAUNCH_PATH) return false;
    if (method !== "POST") {
      sendJson(res, 405, { error: "method not allowed" });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const parsed = parseQuickLaunchBody(body);
      if (!parsed.ok) {
        sendJson(res, parsed.status, { error: parsed.error });
        return true;
      }
      const registered = this.findRegistered(parsed.value.home);
      if (!registered) {
        sendJson(res, 404, { error: "workspace not registered" });
        return true;
      }
      if (parsed.value.taskId !== undefined) {
        try {
          const task = readTask(this.home, parsed.value.taskId);
          if (task.status === "done") {
            sendJson(res, 409, { error: "Task is already done" });
            return true;
          }
        } catch (error) {
          const statusCode = (error as { statusCode?: number }).statusCode ?? 400;
          sendJson(res, statusCode, { error: error instanceof Error ? error.message : "Task not found" });
          return true;
        }
      }
      const context = await resolveQuickLaunchInput(parsed.value, registered, {
        env: this.env,
        allowedWorkspaces: this.workspaces,
        ...(this.options.catalogExecutor ? { catalogExecutor: this.options.catalogExecutor } : {}),
      });
      if (!context.ok) {
        sendJson(res, context.status, { error: context.error });
        return true;
      }
      const phase = pathname === LAUNCH_PREVIEW_PATH ? "preview" : "launch";
      const command: BoardLaunchCommand = {
        entry: runtimeEntries().boardEntry,
        args: buildLaunchCliArgs(context.value, phase),
        home: context.value.home,
        cwd: context.value.cwd,
        env: buildLaunchEnv(this.env, this.serverInfo.url),
        timeoutMs: launchTimeoutMs(phase),
      };
      const executor = this.options.launchExecutor ?? defaultLaunchExecutor;
      const result = await executor(command);
      if (result.status !== 0 || result.error) {
        const suffix = result.status !== null ? `exit ${result.status}` : "spawn error";
        sendJson(res, 502, { error: `${phase} command failed (${suffix})` });
        return true;
      }
      if (phase === "preview") {
        const summary = parseLaunchPreview(result.stdout);
        if (!summary) {
          sendJson(res, 502, { error: "invalid preview output" });
          return true;
        }
        sendJson(res, 200, summary);
        return true;
      }
      const receipt = parseLaunchReceipt(result.stdout);
      if (!receipt) {
        sendJson(res, 502, { error: "invalid launch receipt" });
        return true;
      }
      this.refreshTerminals("launch");
      sendJson(res, 200, receipt);
      return true;
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
      sendJson(res, statusCode, { error: error instanceof Error ? error.message : String(error) });
      return true;
    }
  }
}
