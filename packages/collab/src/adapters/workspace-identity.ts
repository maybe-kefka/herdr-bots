import { createHash } from "node:crypto";
import { canonicalPath } from "./paths.js";

export function canonicalWorkspacePath(path: string): string {
  return canonicalPath(path);
}

// Workspace identities are derived from the canonical path so they stay stable
// across reopen, default switches, unregister/re-register and database rebuilds.
export function workspaceIdFor(path: string): string {
  const canonical = canonicalPath(path);
  return `ws-${createHash("sha256").update(canonical).digest("hex").slice(0, 24)}`;
}
