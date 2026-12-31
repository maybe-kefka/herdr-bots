import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { BoardArtifact } from "@herdr-bots/collab/records";
import type { BoardArtifactView } from "@herdr-bots/protocol/types";
import {
  ARTIFACT_MAX_FILE_BYTES, addArtifact, ArtifactError, artifactIsDirectory, artifactToView, isValidArtifactId,
  listArtifacts, readArtifact, readArtifactEntries, readArtifactText, readArtifactOrNull, removeArtifact,
  resolveArtifactFile,
} from "@herdr-bots/collab/artifacts";
import { optionalStringField, requireLocalCommand, stringField } from "./command-input.js";
import { readJsonBody, sendJson } from "./http.js";
import { BoardServerFsRoutes } from "./routes-fs.js";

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

  private resolveScopedArtifact(id: string, homeParam: string | null): { workspace: string; artifact: BoardArtifact } {
    if (!isValidArtifactId(id)) throw new ArtifactError("Invalid artifact id", 400);
    if (homeParam) {
      const registered = this.findRegistered(homeParam);
      if (!registered) throw new ArtifactError("Workspace not registered", 400);
      return { workspace: registered, artifact: readArtifact(registered, id) };
    }
    const ordered = [this.home, ...this.workspaces.filter(workspace => !this.sameWorkspace(workspace, this.home))];
    for (const workspace of ordered) {
      const artifact = readArtifactOrNull(workspace, id);
      if (artifact) return { workspace, artifact };
    }
    throw new ArtifactError(`Artifact not found: ${id}`, 404);
  }

  protected async handleArtifactApi(
    req: IncomingMessage, res: ServerResponse, url: URL, method: string, pathname: string,
  ): Promise<boolean> {
    if (pathname === "/api/artifacts" && method === "GET") {
      const home = url.searchParams.get("home");
      const registered = home === null ? null : this.findRegistered(home);
      if (home !== null && !registered) throw new ArtifactError("Workspace not registered", 400);
      const artifacts = registered ? listArtifacts(registered).map(artifactToView) : this.collectArtifactViews();
      sendJson(res, 200, { ...this.registry.snapshot(), artifacts });
      return true;
    }

    if (pathname === "/api/artifacts" && method === "POST") {
      requireLocalCommand(req, this.token);
      const body = await readJsonBody(req);
      const home = typeof body.home === "string" && this.findRegistered(body.home);
      if (!home) throw new ArtifactError("Workspace not registered", 400);
      const { artifact, created, updated } = addArtifact({
        home, target: stringField(body, "target") ?? "", cwd: stringField(body, "cwd") ?? home,
        name: optionalStringField(body, "name"), title: optionalStringField(body, "title"),
        scope: optionalStringField(body, "scope"), entry: optionalStringField(body, "entry"),
      });
      this.refreshArtifacts(true, "update");
      sendJson(res, 200, { artifact: artifactToView(artifact), created, updated });
      return true;
    }

    if (pathname === "/api/artifacts/remove" && method === "POST") {
      const body = await readJsonBody(req);
      if (typeof body.id !== "string") throw new ArtifactError("Expected artifact id", 400);
      const homeParam = typeof body.home === "string" && body.home.trim() ? body.home.trim() : null;
      const { workspace } = this.resolveScopedArtifact(body.id, homeParam);
      const { source } = removeArtifact(workspace, body.id);
      this.refreshArtifacts(true, "update");
      sendJson(res, 200, { ok: true, id: body.id, home: workspace, removed: true, source });
      return true;
    }

    if (!pathname.startsWith("/api/artifacts/")) return false;
    const rawRest = pathname.slice("/api/artifacts/".length);
    const segments = rawRest.split("/");
    const decodedId = safeDecodeSegment(segments[0] ?? "");
    if (decodedId === null) throw new ArtifactError("Invalid artifact id", 400);
    const homeParam = url.searchParams.get("home");

    if (segments.length === 1 && method === "DELETE") {
      const { workspace } = this.resolveScopedArtifact(decodedId, homeParam);
      removeArtifact(workspace, decodedId);
      this.refreshArtifacts(true, "update");
      sendJson(res, 200, { ok: true, id: decodedId, home: workspace, removed: true });
      return true;
    }

    if (segments.length === 2 && segments[1] === "entries" && method === "GET") {
      const { workspace, artifact } = this.resolveScopedArtifact(decodedId, homeParam);
      const entries = readArtifactEntries(artifact);
      sendJson(res, 200, { id: artifact.id, home: workspace, entries });
      return true;
    }

    if (segments.length === 2 && segments[1] === "text" && method === "GET") {
      const { workspace, artifact } = this.resolveScopedArtifact(decodedId, homeParam);
      const text = readArtifactText(artifact);
      sendJson(res, 200, { id: artifact.id, home: workspace, ...text });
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
