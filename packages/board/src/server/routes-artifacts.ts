import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { BoardArtifact } from "@herdr-bots/collab/records";
import type { BoardArtifactView } from "@herdr-bots/protocol/types";
import { isAssetScope } from "@herdr-bots/protocol/asset-scope";
import { isTaskId } from "@herdr-bots/protocol/tasks";
import { TaskStoreError } from "@herdr-bots/collab/errors";
import { readTask, readTaskOrNull } from "@herdr-bots/collab/storage";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import {
  ARTIFACT_MAX_FILE_BYTES, ArtifactError, artifactIsDirectory, artifactToView, isValidArtifactId,
  listArtifacts, readArtifact, readArtifactEntries, readArtifactText, readArtifactOrNull,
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

function readTokenEquals(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// 看板制品 API、多工作区聚合与 /a/<artifactToken>/ 不透明源沙箱路由。
export abstract class BoardServerArtifactRoutes extends BoardServerFsRoutes {
  protected artifactSignature = "";

  protected initializeArtifacts(): void {
    this.artifactSignature = JSON.stringify(this.collectArtifactViews());
  }

  protected collectArtifactViews(): BoardArtifactView[] {
    const views: BoardArtifactView[] = [];
    for (const workspace of this.workspaces) {
      for (const artifact of listArtifacts(workspace)) {
        views.push({ ...artifactToView(artifact), workspace });
      }
    }
    return views.sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt) || a.workspace.localeCompare(b.workspace) || a.id.localeCompare(b.id));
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
    if (!token) return null;
    let matched: BoardArtifact | null = null;
    for (const workspace of this.workspaces) {
      for (const artifact of listArtifacts(workspace)) {
        if (artifact.sourceType !== "local" || !artifact.readToken) continue;
        if (readTokenEquals(token, artifact.readToken) && !matched) matched = artifact;
      }
    }
    return matched;
  }

  private artifactView(artifact: BoardArtifact, workspace: string): BoardArtifactView {
    return { ...artifactToView(artifact), workspace };
  }

  private workspaceOrder(): string[] {
    return [this.home, ...this.workspaces.filter(workspace => !this.sameWorkspace(workspace, this.home))];
  }

  private findWorkspaceForTask(taskId: string): string | null {
    for (const workspace of this.workspaceOrder()) {
      if (readTaskOrNull(workspace, taskId)) return workspace;
    }
    return null;
  }

  private findArtifact(id: string, homeParam: string | null): { workspace: string; artifact: BoardArtifact } | null {
    if (!isValidArtifactId(id)) throw new ArtifactError("Invalid artifact id", 400);
    if (homeParam) {
      const registered = this.findRegistered(homeParam);
      if (!registered) throw new ArtifactError("Workspace not registered", 400);
      const artifact = readArtifact(registered, id);
      return { workspace: registered, artifact };
    }
    for (const workspace of this.workspaceOrder()) {
      const artifact = readArtifactOrNull(workspace, id);
      if (artifact) return { workspace, artifact };
    }
    return null;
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
          const defaultId = createCollaboration({ home }).workspace().scope.workspaceId;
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
    const collabHome = (workspace: string) => createCollaboration({ home: workspace, env: this.env });
    if (scope.taskId) {
      const workspace = home ?? this.findWorkspaceForTask(scope.taskId);
      if (!workspace) throw new TaskStoreError(`Task not found: ${scope.taskId}`, 404, "not_found");
      const task = readTask(workspace, scope.taskId);
      const actor = resolveActorFromBody(task, body.actor);
      const artifact = collabHome(workspace).task(scope.taskId, actor).artifacts.remove(id);
      return { workspace, artifact };
    }
    if (scope.workspaceOnly) {
      const workspace = home ?? this.home;
      const artifact = readArtifact(workspace, id);
      if (artifact.assetScope.kind !== "workspace") {
        throw new ArtifactError(`Artifact not found in workspace scope: ${id}`, 404);
      }
      const removed = collabHome(workspace).workspace(artifact.assetScope.workspaceId).artifacts.remove(id);
      return { workspace, artifact: removed };
    }
    const located = this.findArtifact(id, homeParam);
    if (!located) throw new ArtifactError(`Artifact not found: ${id}`, 404);
    if (located.artifact.assetScope.kind === "task") {
      const taskId = located.artifact.assetScope.taskId;
      const task = readTask(located.workspace, taskId);
      const actor = resolveActorFromBody(task, body.actor);
      const removed = collabHome(located.workspace).task(taskId, actor).artifacts.remove(id);
      return { workspace: located.workspace, artifact: removed };
    }
    const workspaceId = located.artifact.assetScope.workspaceId;
    const removed = collabHome(located.workspace).workspace(workspaceId).artifacts.remove(id);
    return { workspace: located.workspace, artifact: removed };
  }

  protected async handleArtifactApi(
    req: IncomingMessage, res: ServerResponse, url: URL, method: string, pathname: string,
  ): Promise<boolean> {
    if (pathname === "/api/artifacts" && method === "GET") {
      const homeParam = url.searchParams.get("home");
      const taskParam = url.searchParams.get("taskId");
      const registered = homeParam === null ? null : this.findRegistered(homeParam);
      if (homeParam !== null && !registered) throw new ArtifactError("Workspace not registered", 400);
      let artifacts: BoardArtifactView[];
      if (taskParam !== null) {
        if (!isTaskId(taskParam)) throw new ArtifactError("Invalid task id", 400);
        const workspace = registered ?? this.findWorkspaceForTask(taskParam);
        if (!workspace) throw new TaskStoreError(`Task not found: ${taskParam}`, 404, "not_found");
        const caps = createCollaboration({ home: workspace, env: this.env }).task(taskParam, { kind: "human" });
        artifacts = caps.artifacts.list().map(artifact => this.artifactView(artifact, workspace));
      } else if (registered) {
        const caps = createCollaboration({ home: registered, env: this.env }).workspace();
        artifacts = caps.artifacts.list().map(artifact => this.artifactView(artifact, registered));
      } else {
        artifacts = this.collectArtifactViews();
      }
      sendJson(res, 200, { ...this.registry.snapshot(), artifacts });
      return true;
    }

    if (pathname === "/api/artifacts" && method === "POST") {
      requireLocalCommand(req, this.token);
      const body = await readJsonBody(req);
      const home = typeof body.home === "string" && this.findRegistered(body.home);
      if (!home) throw new ArtifactError("Workspace not registered", 400);
      const scope = this.parseScopeRequest(body, home);
      const collab = createCollaboration({ home, env: this.env });
      const input = {
        target: stringField(body, "target") ?? "",
        cwd: stringField(body, "cwd") ?? home,
        name: optionalStringField(body, "name"),
        title: optionalStringField(body, "title"),
        scope: optionalStringField(body, "scope"),
        entry: optionalStringField(body, "entry"),
      };
      const result = scope.taskId
        ? collab.task(scope.taskId, resolveActorFromBody(readTask(home, scope.taskId), body.actor)).artifacts.add(input)
        : collab.workspace().artifacts.add(input);
      this.refreshArtifacts(true, "update");
      sendJson(res, 200, { artifact: this.artifactView(result.artifact, home), created: result.created, updated: result.updated });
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
