import { boardResourceUrl } from "../../shared/api/client.js";
import type { ArtifactKind, ArtifactView } from "./types.js";

export function artifactKey(artifact: Pick<ArtifactView, "home" | "id">): string {
  return `${artifact.home}|${artifact.id}`;
}

export interface ArtifactSortLike {
  home: string;
  id: string;
  updatedAt?: string;
}

export function compareArtifacts(a: ArtifactSortLike, b: ArtifactSortLike): number {
  return String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")) ||
    String(a.home ?? "").localeCompare(String(b.home ?? "")) ||
    String(a.id ?? "").localeCompare(String(b.id ?? ""));
}

export function sortArtifacts(list: ArtifactView[]): ArtifactView[] {
  return list.slice().sort(compareArtifacts);
}

export function artifactKindLabel(kind: ArtifactKind): string {
  if (kind === "html") return "HTML";
  if (kind === "images") return "图片";
  if (kind === "markdown") return "Markdown";
  if (kind === "url") return "外链";
  return "文件";
}

export function artifactOpenHref(artifact: ArtifactView): string {
  if (artifact.sourceType === "url") return artifact.source;
  return artifact.sandboxPath ? boardResourceUrl(artifact.sandboxPath) : artifact.source;
}

export function artifactEntryUrl(artifact: ArtifactView, relativePath: string): string {
  const base = artifact.sandboxPath ? boardResourceUrl(artifact.sandboxPath) : "";
  if (!relativePath) return base;
  if (!artifact.isDirectory || !base.endsWith("/")) return base;
  return `${base}${relativePath.split("/").map(segment => encodeURIComponent(segment)).join("/")}`;
}

export function artifactAssetScopeLabel(artifact: Pick<ArtifactView, "assetScope">): string {
  return artifact.assetScope.kind === "task"
    ? `task:${artifact.assetScope.taskId}`
    : `workspace:${artifact.assetScope.workspaceId}`;
}

export function artifactScopeLabels(artifact: Pick<ArtifactView, "assetScope" | "scope">): string[] {
  const labels = [artifactAssetScopeLabel(artifact)];
  if (artifact.scope) labels.push(artifact.scope);
  return labels;
}

export function artifactScopes(artifacts: ArtifactView[]): string[] {
  return [...new Set(artifacts.flatMap(artifact => artifactScopeLabels(artifact)))].sort();
}

export interface ArtifactReferenceCounts {
  tasks: number;
  asks: number;
  total: number;
}

export function artifactReferenceConflict(error: unknown): ArtifactReferenceCounts | null {
  if (!error || typeof error !== "object") return null;
  const candidate = error as {
    status?: unknown; code?: unknown; details?: unknown; references?: unknown;
  };
  if (candidate.status !== 409 || candidate.code !== "artifact_referenced") return null;
  const details = candidate.details && typeof candidate.details === "object"
    ? candidate.details as { references?: unknown }
    : null;
  const raw = details?.references ?? candidate.references;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const counts = raw as Record<string, unknown>;
  if (typeof counts.tasks !== "number" || typeof counts.asks !== "number" || typeof counts.total !== "number") return null;
  return { tasks: counts.tasks, asks: counts.asks, total: counts.total };
}

export function artifactReferenceConflictMessage(counts: ArtifactReferenceCounts): string {
  return `无法删除制品：仍被 ${counts.tasks} 个 Task 与 ${counts.asks} 个 Ask 引用` +
    `（共 ${counts.total} 处），未删除。请先解除引用后再试。`;
}

export function filterArtifacts(
  artifacts: ArtifactView[],
  options: { workspace: string; scope: string; query: string },
): ArtifactView[] {
  const query = options.query.trim().toLowerCase();
  return sortArtifacts(artifacts).filter(artifact => {
    if (options.workspace !== "all" && artifact.home !== options.workspace && artifact.workspace !== options.workspace) return false;
    if (options.scope !== "all" && artifact.scope !== options.scope
      && artifactAssetScopeLabel(artifact) !== options.scope) return false;
    if (!query) return true;
    const haystack = [
      artifact.id, artifact.name ?? "", artifact.title, artifact.scope ?? "",
      artifactAssetScopeLabel(artifact), artifact.kind, artifact.source,
    ].join(" ").toLowerCase();
    return haystack.includes(query);
  });
}
