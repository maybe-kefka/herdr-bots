import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { basename, resolve } from "node:path";
import type { AssetScope } from "@herdr-bots/protocol/asset-scope";
import { isAssetScope } from "@herdr-bots/protocol/asset-scope";
import type { ArtifactKind, ArtifactSourceType, BoardArtifactView } from "@herdr-bots/protocol/types";
import {
  artifactExists, artifactIsDirectory, canonicalSource, classifyLocalTarget,
} from "../../adapters/artifact-files.js";
import { commitArtifact, deleteArtifact, listStoredArtifacts, readStoredArtifact } from "../../adapters/sqlite/assets.js";
import { boardPaths } from "../../adapters/paths.js";
import { workspaceIdFor } from "../../adapters/workspace-identity.js";
import { ArtifactError } from "../../model/errors.js";
import { ARTIFACT_ID_PATTERN, ARTIFACT_NAME_PATTERN } from "../../model/artifacts.js";
import type { BoardArtifact } from "../../model/records.js";

export { ArtifactError } from "../../model/errors.js";
export {
  findArtifactByToken, queryArtifacts, type ArtifactPage, type ArtifactQuery,
} from "../../adapters/sqlite/queries.js";
export {
  ARTIFACT_ENTRIES_MAX, ARTIFACT_ENTRIES_MAX_DEPTH, ARTIFACT_ID_PATTERN, ARTIFACT_MAX_FILE_BYTES,
  ARTIFACT_NAME_PATTERN, ARTIFACT_TEXT_LIMIT,
} from "../../model/artifacts.js";
export {
  artifactExists, artifactIsDirectory, readArtifactEntries, readArtifactText, resolveArtifactFile,
} from "../../adapters/artifact-files.js";

function normalizeUrlTarget(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("\0")) throw new ArtifactError("Artifact target is required", 400);
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(trimmed);
  if (!scheme) return "";
  const protocol = scheme[1].toLowerCase();
  if (protocol !== "http" && protocol !== "https") {
    throw new ArtifactError(`Unsupported artifact URL scheme "${scheme[1]}": use http or https`, 400);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ArtifactError(`Invalid artifact URL: ${trimmed}`, 400);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ArtifactError(`Unsupported artifact URL scheme "${parsed.protocol.replace(/:$/, "")}": use http or https`, 400);
  }
  if (!parsed.hostname) throw new ArtifactError(`Invalid artifact URL: ${trimmed}`, 400);
  return parsed.toString();
}

interface AddArtifactOptions {
  home: string;
  target: string;
  name?: string | null;
  title?: string | null;
  scope?: string | null;
  entry?: string | null;
  cwd?: string;
  assetScope?: AssetScope;
}

interface AddArtifactResult {
  artifact: BoardArtifact;
  created: boolean;
  updated: boolean;
}

function newReadToken(): string {
  return randomBytes(24).toString("base64url");
}

function newArtifactId(): string {
  return `art-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
}

function isValidArtifactName(name: unknown): name is string {
  return typeof name === "string" && ARTIFACT_NAME_PATTERN.test(name);
}

export function isValidArtifactId(id: unknown): id is string {
  return typeof id === "string" && ARTIFACT_ID_PATTERN.test(id);
}

export function readArtifactOrNull(home: string, id: string): BoardArtifact | null {
  if (!isValidArtifactId(id)) return null;
  return readStoredArtifact(home, id);
}

export function readArtifact(home: string, id: string): BoardArtifact {
  if (!isValidArtifactId(id)) throw new ArtifactError(`Artifact not found: ${id}`, 404);
  const artifact = readArtifactOrNull(home, id);
  if (!artifact) throw new ArtifactError(`Artifact not found: ${id}`, 404);
  return artifact;
}

export function addArtifact(options: AddArtifactOptions): AddArtifactResult {
  const home = resolve(options.home);
  const rawTarget = String(options.target ?? "").trim();
  if (!rawTarget || rawTarget.includes("\0")) throw new ArtifactError("Artifact target is required", 400);
  let name: string | null = null;
  if (options.name !== undefined && options.name !== null && String(options.name).trim() !== "") {
    const candidate = String(options.name).trim();
    if (!isValidArtifactName(candidate)) {
      throw new ArtifactError(`Invalid artifact --name "${candidate}": expected ${ARTIFACT_NAME_PATTERN.source}`, 400);
    }
    name = candidate;
  }
  const titleOpt = options.title !== undefined && options.title !== null ? String(options.title).trim() : "";
  const scopeProvided = options.scope !== undefined;
  const scopeOpt = options.scope !== undefined && options.scope !== null ? String(options.scope).trim() : "";

  let sourceType: ArtifactSourceType;
  let source: string;
  let kind: ArtifactKind;
  let entry: string | null = null;
  const looksWindowsPath = /^[A-Za-z]:[\\/]/.test(rawTarget);
  const urlText = looksWindowsPath ? "" : normalizeUrlTarget(rawTarget);
  if (urlText) {
    sourceType = "url";
    source = urlText;
    kind = "url";
  } else {
    sourceType = "local";
    source = canonicalSource(resolve(options.cwd ?? process.cwd(), rawTarget));
    const classified = classifyLocalTarget(source, options.entry);
    kind = classified.kind;
    entry = classified.entry;
  }
  const requestedScope = options.assetScope ?? { kind: "workspace", workspaceId: workspaceIdFor(home) };
  if (!isAssetScope(requestedScope)) {
    throw new ArtifactError("Invalid artifact asset scope", 400);
  }
  if (!existsSync(boardPaths(home).database)
    && (requestedScope.kind === "task" || requestedScope.workspaceId !== workspaceIdFor(home))) {
    const id = requestedScope.kind === "task" ? requestedScope.taskId : requestedScope.workspaceId;
    throw new ArtifactError(`${requestedScope.kind === "task" ? "Task" : "Workspace"} scope not found: ${id}`, 404, "scope_not_found");
  }
  return commitArtifact(home, requestedScope, name, existing => {
    const now = new Date().toISOString();
    const defaultTitle = sourceType === "url"
      ? new URL(source).hostname + (new URL(source).pathname !== "/" ? new URL(source).pathname : "")
      : basename(source);
    return {
      id: existing?.id ?? newArtifactId(),
      name,
      title: titleOpt || existing?.title || defaultTitle,
      scope: scopeProvided ? (scopeOpt || null) : (existing?.scope ?? null),
      assetScope: existing?.assetScope ?? requestedScope,
      kind,
      sourceType,
      source,
      entry,
      readToken: sourceType === "local" ? (existing?.sourceType === "local" && existing.readToken ? existing.readToken : newReadToken()) : null,
      home: existing?.home ?? home,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
  });
}

export function compareArtifactOrder(a: BoardArtifact, b: BoardArtifact): number {
  return b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id);
}

export function listArtifacts(home: string): BoardArtifact[] {
  return listStoredArtifacts(home).sort(compareArtifactOrder);
}

export function removeArtifact(home: string, id: string): BoardArtifact {
  return deleteArtifact(home, () => readArtifact(home, id));
}

export function artifactToView(artifact: BoardArtifact): BoardArtifactView {
  const isDirectory = artifactIsDirectory(artifact);
  const exists = artifactExists(artifact);
  let sandboxPath: string | null = null;
  if (artifact.sourceType === "local" && artifact.readToken) {
    sandboxPath = isDirectory
      ? `/a/${artifact.readToken}/`
      : `/a/${artifact.readToken}/${encodeURIComponent(basename(artifact.source))}`;
  }
  const { readToken: _readToken, ...rest } = artifact;
  return {
    ...rest,
    workspace: artifact.home,
    sandboxPath,
    isDirectory,
    exists,
  };
}
