import { readFileSync } from "node:fs";
import { extname } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { BoardArtifact } from "@herdr-bots/collab/records";
import type { BoardArtifactView } from "@herdr-bots/protocol/types";
import { isAssetScope } from "@herdr-bots/protocol/asset-scope";
import { isTaskId } from "@herdr-bots/protocol/tasks";
import { TaskStoreError } from "@herdr-bots/collab/errors";
import { readTask } from "@herdr-bots/collab/storage";
import { readTaskWorkspaceLocation } from "@herdr-bots/collab/assets";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import {
  ARTIFACT_MAX_FILE_BYTES, ArtifactError, artifactIsDirectory, artifactToView, findArtifactByToken as findStoredArtifactByToken,
  isValidArtifactId, listArtifacts, queryArtifacts, readArtifactEntries, readArtifactOrNull, readArtifactText,
  resolveArtifactFile,
} from "@herdr-bots/collab/artifacts";
import { resolveActorFromBody } from "./actor-input.js";
import { optionalStringField, requireLocalCommand, stringField } from "./command-input.js";
import { readJsonBody, sendJson } from "./http.js";
import { BoardServerFsRoutes } from "./routes-fs.js";

interface ArtifactScopeRequest {
  readonly taskId?: string;
  readonly workspaceOnly: boolean;
}
const SANDBOX_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "sandbox allow-scripts allow-forms",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  // 沙箱页处于不透明 null 源，ES module (<script type="module">)、fetch 相对资源与字体需要匿名 CORS 放行（严禁 Allow-Credentials）。
  "Access-Control-Allow-Origin": "*",
  "Cross-Origin-Resource-Policy": "cross-origin",
};

const MIME_BY_EXTENSION: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

function mimeForFile(file: string): string {
  return MIME_BY_EXTENSION[extname(file).toLowerCase()] ?? "application/octet-stream";
}

function sendSandboxText(
  res: ServerResponse,
  status: number,
  message: string,
  extra: Record<string, string> = {},
): void {
  if (res.writableEnded) return;
  const body = Buffer.from(message, "utf8");
  res.writeHead(status, {
    ...SANDBOX_HEADERS,
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": String(body.length),
    ...extra,
  });
  res.end(body);
}

function safeDecodeSegment(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function artifactLimit(raw: string | null): number | undefined {
  if (raw === null) return undefined;
  if (!/^[1-9]\d*$/.test(raw)) {
    throw new ArtifactError("limit must be an integer between 1 and 200", 400, "invalid_limit");
  }
  return Number(raw);
}

// 看板制品 API、单库全局视图与 /a/<artifactToken>/ 不透明源沙箱路由。
export abstract class BoardServerArtifactRoutes extends BoardServerFsRoutes {
  protected artifactSignature = "";

  protected initializeArtifacts(): void {
    this.artifactSignature = JSON.stringify(this.collectArtifactViews());
  }

  protected collectArtifactViews(): BoardArtifactView[] {
    return listArtifacts(this.home).map(artifact => artifactToView(artifact));
  }

  protected refreshArtifacts(force = false, reason: "reset" | "update" = "update"): boolean {
    const artifacts = this.collectArtifactViews();
    const signature = JSON.stringify(artifacts);
    if (!force && signature === this.artifactSignature) return false;
    this.artifactSignature = signature;
    this.broadcast("artifacts", { ...this.registry.snapshot(), artifacts }, reason);
    return true;
  }

  protected pollArtifacts(): void {
    this.refreshArtifacts(false, "update");
  }

  private findArtifactByToken(token: string): BoardArtifact | null {
    return findStoredArtifactByToken(this.home, token);
  }

  private artifactView(artifact: BoardArtifact, workspace = artifact.home): BoardArtifactView {
    return { ...artifactToView(artifact), workspace };
  }

  private findWorkspaceForTask(taskId: string): string | null {
    return readTaskWorkspaceLocation(this.home, taskId)?.canonicalPath ?? null;
  }

  private findArtifact(id: string, homeParam: string | null): { workspace: string; artifact: BoardArtifact } | null {
    if (!isValidArtifactId(id)) throw new ArtifactError("Invalid artifact id", 400);
    if (homeParam) {
      const registered = this.findRegistered(homeParam);
      if (!registered) throw new ArtifactError("Workspace not registered", 400);
      const artifact = readArtifactOrNull(this.home, id);
      if (!artifact || !this.sameWorkspace(artifact.home, registered)) {
        throw new ArtifactError(`Artifact not found: ${id}`, 404);
      }
      return { workspace: registered, artifact };
    }
    const artifact = readArtifactOrNull(this.home, id);
    if (!artifact) return null;
    return { workspace: artifact.home, artifact };
  }

  private parseScopeRequest(body: Record<string, unknown>, home?: string): ArtifactScopeRequest {
    let taskId: string | undefined;
    let workspaceOnly = false;
    const rawScope = body.assetScope;
    if (rawScope !== undefined) {
      if (!isAssetScope(rawScope)) throw new ArtifactError("Invalid assetScope", 400);
      if (rawScope.kind === "task") {
        taskId = rawScope.taskId;
      } else {
        if (home) {
          const defaultId = this.workspaceIdOf(home);
          if (rawScope.workspaceId !== defaultId) {
            throw new ArtifactError("Workspace scope does not match home", 400, "scope_mismatch");
          }
        }
        workspaceOnly = true;
      }
    }
    const rawTaskId = optionalStringField(body, "taskId");
    if (rawTaskId !== undefined) {
      if (!isTaskId(rawTaskId)) throw new ArtifactError("Invalid task id", 400);
      if (taskId !== undefined && taskId !== rawTaskId) throw new ArtifactError("Conflicting artifact scope", 400);
      taskId = rawTaskId;
    }
    if (body.noTask !== undefined && typeof body.noTask !== "boolean") {
      throw new ArtifactError("Invalid noTask", 400);
    }
    if (body.noTask === true) {
      if (taskId !== undefined) throw new ArtifactError("Choose either task scope or --no-task", 400);
      workspaceOnly = true;
    }
    return { ...(taskId !== undefined ? { taskId } : {}), workspaceOnly };
  }

  private removeArtifactByScope(
    body: Record<string, unknown>, id: string, homeRaw: unknown,
  ): { workspace: string; artifact: BoardArtifact } {
    if (!isValidArtifactId(id)) throw new ArtifactError("Invalid artifact id", 400);
    const homeParam = typeof homeRaw === "string" && homeRaw.trim() ? homeRaw.trim() : null;
    const home = homeParam ? this.findRegistered(homeParam) : null;
    if (homeParam && !home) throw new ArtifactError("Workspace not registered", 400);
    const scope = this.parseScopeRequest(body, home ?? undefined);
    const collaboration = createCollaboration({ home: this.home, env: this.env });
    if (scope.taskId) {
      const taskWorkspace = this.findWorkspaceForTask(scope.taskId);
      if (!taskWorkspace || (home && !this.sameWorkspace(home, taskWorkspace))) {
        throw new TaskStoreError(`Task not found: ${scope.taskId}`, 404, "not_found");
      }
      const task = readTask(this.home, scope.taskId);
      const actor = resolveActorFromBody(task, body.actor);
      const artifact = collaboration.task(scope.taskId, actor).artifacts.remove(id);
      return { workspace: home ?? taskWorkspace, artifact };
    }
    if (scope.workspaceOnly) {
      const workspace = home ?? this.home;
      const workspaceId = this.workspaceIdOf(workspace);
      const artifact = readArtifactOrNull(this.home, id);
      if (!artifact || artifact.assetScope.kind !== "workspace" || artifact.assetScope.workspaceId !== workspaceId) {
        throw new ArtifactError(`Artifact not found in workspace scope: ${id}`, 404);
      }
      const removed = collaboration.workspace(workspaceId).artifacts.remove(id);
      return { workspace, artifact: removed };
    }
    const located = this.findArtifact(id, homeParam);
    if (!located) throw new ArtifactError(`Artifact not found: ${id}`, 404);
    if (located.artifact.assetScope.kind === "task") {
      const taskId = located.artifact.assetScope.taskId;
      const task = readTask(this.home, taskId);
      const actor = resolveActorFromBody(task, body.actor);
      const removed = collaboration.task(taskId, actor).artifacts.remove(id);
      return { workspace: located.workspace, artifact: removed };
    }
    const workspaceId = located.artifact.assetScope.workspaceId;
    const removed = collaboration.workspace(workspaceId).artifacts.remove(id);
    return { workspace: located.workspace, artifact: removed };
  }

  protected async handleArtifactApi(
    req: IncomingMessage, res: ServerResponse, url: URL, method: string, pathname: string,
  ): Promise<boolean> {
    if (pathname === "/api/artifacts" && method === "GET") {
      const homeParam = url.searchParams.get("home");
      const workspaceParam = url.searchParams.get("workspaceId");
      const taskParam = url.searchParams.get("taskId");
      const limit = artifactLimit(url.searchParams.get("limit"));
      const cursor = url.searchParams.get("cursor") ?? undefined;
      let workspaceId: string | undefined;
      if (homeParam !== null) {
        const registered = this.findRegistered(homeParam);
        if (!registered) throw new ArtifactError("Workspace not registered", 400);
        workspaceId = this.workspaceIdOf(registered);
      }
      if (workspaceParam !== null) {
        if (!workspaceParam.trim() || workspaceParam.includes("\0")) {
          throw new ArtifactError("workspaceId must be a non-empty string", 400, "invalid_workspaceId");
        }
        if (workspaceId !== undefined && workspaceId !== workspaceParam) {
          throw new ArtifactError("workspaceId does not match home", 400, "invalid_workspaceId");
        }
        workspaceId = workspaceParam;
      }
      let taskId: string | undefined;
      if (taskParam !== null) {
        if (!isTaskId(taskParam)) throw new ArtifactError("Invalid task id", 400);
        if (!this.findWorkspaceForTask(taskParam)) throw new TaskStoreError(`Task not found: ${taskParam}`, 404, "not_found");
        taskId = taskParam;
      }
      const page = queryArtifacts(this.home, {
        ...(workspaceId !== undefined ? { workspaceId } : {}),
        ...(taskId !== undefined ? { taskId } : {}),
        ...(limit !== undefined ? { limit } : {}),
        ...(cursor !== undefined ? { cursor } : {}),
      });
      sendJson(res, 200, {
        ...this.registry.snapshot(), artifacts: page.artifacts.map(artifact => this.artifactView(artifact)),
        nextCursor: page.nextCursor, hasMore: page.hasMore,
      });
      return true;
    }

    if (pathname === "/api/artifacts" && method === "POST") {
      requireLocalCommand(req, this.token);
      const body = await readJsonBody(req);
      const home = typeof body.home === "string" && this.findRegistered(body.home);
      if (!home) throw new ArtifactError("Workspace not registered", 400);
      const scope = this.parseScopeRequest(body, home);
      const collab = createCollaboration({ home: this.home, env: this.env });
      const input = {
        target: stringField(body, "target") ?? "",
        cwd: stringField(body, "cwd") ?? home,
        name: optionalStringField(body, "name"),
        title: optionalStringField(body, "title"),
        scope: optionalStringField(body, "scope"),
        entry: optionalStringField(body, "entry"),
      };
      const result = scope.taskId
        ? collab.task(scope.taskId, resolveActorFromBody(readTask(this.home, scope.taskId), body.actor)).artifacts.add(input)
        : collab.workspace(this.workspaceIdOf(home)).artifacts.add(input);
      this.refreshArtifacts(true, "update");
      sendJson(res, 200, { artifact: this.artifactView(result.artifact), created: result.created, updated: result.updated });
      return true;
    }

    if (pathname === "/api/artifacts/remove" && method === "POST") {
      const body = await readJsonBody(req);
      if (typeof body.id !== "string") throw new ArtifactError("Expected artifact id", 400);
      const removed = this.removeArtifactByScope(body, body.id, body.home);
      this.refreshArtifacts(true, "update");
      sendJson(res, 200, {
        ok: true, id: body.id, home: removed.workspace, removed: true, source: removed.artifact.source,
      });
      return true;
    }

    if (!pathname.startsWith("/api/artifacts/")) return false;
    const rawRest = pathname.slice("/api/artifacts/".length);
    const segments = rawRest.split("/");
    const decodedId = safeDecodeSegment(segments[0] ?? "");
    if (decodedId === null) throw new ArtifactError("Invalid artifact id", 400);
    const homeParam = url.searchParams.get("home");

    if (segments.length === 1 && method === "DELETE") {
      const queryBody: Record<string, unknown> = {};
      const taskQuery = url.searchParams.get("taskId");
      if (taskQuery !== null) queryBody.taskId = taskQuery;
      const noTaskQuery = url.searchParams.get("noTask") ?? url.searchParams.get("no-task");
      if (noTaskQuery === "1" || noTaskQuery === "true") queryBody.noTask = true;
      const removed = this.removeArtifactByScope(queryBody, decodedId, homeParam);
      this.refreshArtifacts(true, "update");
      sendJson(res, 200, {
        ok: true, id: decodedId, home: removed.workspace, removed: true, source: removed.artifact.source,
      });
      return true;
    }

    if (segments.length === 2 && segments[1] === "entries" && method === "GET") {
      const located = this.findArtifact(decodedId, homeParam);
      if (!located) throw new ArtifactError(`Artifact not found: ${decodedId}`, 404);
      const entries = readArtifactEntries(located.artifact);
      sendJson(res, 200, { id: located.artifact.id, home: located.workspace, entries });
      return true;
    }

    if (segments.length === 2 && segments[1] === "text" && method === "GET") {
      const located = this.findArtifact(decodedId, homeParam);
      if (!located) throw new ArtifactError(`Artifact not found: ${decodedId}`, 404);
      const text = readArtifactText(located.artifact);
      sendJson(res, 200, { id: located.artifact.id, home: located.workspace, ...text });
      return true;
    }
    return false;
  }

  protected async handleArtifactSandboxRequest(
    res: ServerResponse, url: URL, method: string,
  ): Promise<void> {
    if (method !== "GET" && method !== "HEAD") {
      sendSandboxText(res, 405, "Method not allowed\n", { Allow: "GET, HEAD" });
      return;
    }
    try {
      const pathname = url.pathname;
      if (!pathname.startsWith("/a/")) {
        sendSandboxText(res, 404, "Not found\n");
        return;
      }
      const raw = pathname.slice(3);
      const slash = raw.indexOf("/");
      const rawToken = slash < 0 ? raw : raw.slice(0, slash);
      const token = safeDecodeSegment(rawToken);
      const artifact = token === null ? null : this.findArtifactByToken(token);
      if (!artifact || !artifact.readToken) {
        sendSandboxText(res, 404, "Not found\n");
        return;
      }
      const isDirectory = artifactIsDirectory(artifact);
      if (isDirectory && slash < 0) {
        res.writeHead(302, {
          ...SANDBOX_HEADERS,
          Location: `/a/${encodeURIComponent(artifact.readToken)}/`,
          "Content-Length": "0",
        });
        res.end();
        return;
      }
      const restRaw = slash < 0 ? "" : raw.slice(slash);
      const relRaw = restRaw.startsWith("/") ? restRaw.slice(1) : restRaw;
      const segments: string[] = [];
      for (const rawSegment of relRaw.split("/")) {
        if (rawSegment === "") continue;
        const segment = safeDecodeSegment(rawSegment);
        if (segment === null || !segment || segment === "." || segment === ".." ||
            segment.includes("/") || segment.includes("\\") || segment.includes("\0")) {
          sendSandboxText(res, 403, "Forbidden\n");
          return;
        }
        segments.push(segment);
      }
      const resolved = resolveArtifactFile(artifact, segments.join("/"), { maxBytes: ARTIFACT_MAX_FILE_BYTES });
      const data = readFileSync(resolved.file);
      const headers = {
        ...SANDBOX_HEADERS,
        "Content-Type": mimeForFile(resolved.file),
        "Content-Length": String(data.length),
      };
      res.writeHead(200, headers);
      res.end(method === "HEAD" ? undefined : data);
    } catch (error) {
      if (error instanceof ArtifactError) {
        if (error.statusCode === 413) sendSandboxText(res, 413, "Artifact file too large\n");
        else if (error.statusCode === 403) sendSandboxText(res, 403, "Forbidden\n");
        else if (error.statusCode === 400) sendSandboxText(res, 400, "Bad request\n");
        else sendSandboxText(res, 404, "Not found\n");
      } else if (!res.headersSent) {
        sendSandboxText(res, 500, "Artifact unavailable\n");
      } else if (!res.writableEnded) {
        try { res.end(); } catch { /* already closed */ }
      }
    }
  }
}
