import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { BoardFilePreviewError } from "../store/index.js";
import { sendJson } from "./http.js";
import { BoardServerUnified } from "./unified.js";
import {
  FS_TREE_DEFAULT_LIMIT, listFsTree, readFsFilePreview, readFsFileRaw,
} from "./fs-tree.js";

function listingEtag(listing: unknown): string {
  const digest = createHash("sha256").update(JSON.stringify(listing)).digest("base64url").slice(0, 27);
  return `"${digest}"`;
}

function ifNoneMatchMatches(header: string | string[] | undefined, etag: string): boolean {
  if (!header) return false;
  const raw = Array.isArray(header) ? header.join(",") : header;
  const normalize = (tag: string) => tag.trim().replace(/^W\//, "");
  const target = normalize(etag);
  return raw.split(",").some(part => {
    const candidate = part.trim();
    return candidate === "*" || normalize(candidate) === target;
  });
}

function sendFsError(res: ServerResponse, error: unknown): void {
  if (error instanceof BoardFilePreviewError) {
    sendJson(res, error.statusCode, {
      error: error.message,
      ...(error.limit !== undefined ? { limit: error.limit } : {}),
    });
    return;
  }
  const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
  sendJson(res, statusCode, { error: error instanceof Error ? error.message : String(error) });
}

// 受控工作区文件树与只读文件预览路由（注册校验、只读方法限制）。
export abstract class BoardServerFsRoutes extends BoardServerUnified {
  protected async handleFsApi(
    req: IncomingMessage, res: ServerResponse, url: URL, method: string, pathname: string,
  ): Promise<boolean> {
    if (pathname === "/api/fs/tree") {
      if (method !== "GET") {
        sendJson(res, 405, { error: "method not allowed" });
        return true;
      }
      const homeParam = url.searchParams.get("home");
      if (!homeParam) {
        sendJson(res, 400, { error: "missing home" });
        return true;
      }
      const registered = this.findRegistered(homeParam);
      if (!registered) {
        sendJson(res, 403, { error: "workspace not registered" });
        return true;
      }
      try {
        const listing = listFsTree(registered, url.searchParams.get("path") ?? "", {
          limit: this.options.fsTreeLimit ?? FS_TREE_DEFAULT_LIMIT,
        });
        const etag = listingEtag(listing);
        if (ifNoneMatchMatches(req.headers["if-none-match"], etag)) {
          res.writeHead(304, {
            ETag: etag,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
          });
          res.end();
          return true;
        }
        sendJson(res, 200, listing, { ETag: etag });
      } catch (error) {
        sendFsError(res, error);
      }
      return true;
    }

    if (pathname === "/api/fs/file") {
      if (method !== "GET") {
        sendJson(res, 405, { error: "method not allowed" });
        return true;
      }
      const homeParam = url.searchParams.get("home");
      if (!homeParam) {
        sendJson(res, 400, { error: "missing home" });
        return true;
      }
      const registered = this.findRegistered(homeParam);
      if (!registered) {
        sendJson(res, 403, { error: "workspace not registered" });
        return true;
      }
      const pathParam = url.searchParams.get("path");
      const rawParam = url.searchParams.get("raw");
      try {
        if (rawParam === "1" || rawParam === "true") {
          const raw = readFsFileRaw(registered, pathParam);
          res.writeHead(200, {
            "Content-Type": raw.mime,
            "Content-Length": String(raw.data.length),
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; sandbox",
          });
          res.end(raw.data);
        } else {
          sendJson(res, 200, readFsFilePreview(registered, pathParam));
        }
      } catch (error) {
        sendFsError(res, error);
      }
      return true;
    }

    return false;
  }
}
