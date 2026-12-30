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

export function artifactScopes(artifacts: ArtifactView[]): string[] {
  return [...new Set(artifacts.map(item => item.scope).filter((scope): scope is string => Boolean(scope)))].sort();
}

export function filterArtifacts(
  artifacts: ArtifactView[],
  options: { workspace: string; scope: string; query: string },
): ArtifactView[] {
  const query = options.query.trim().toLowerCase();
  return sortArtifacts(artifacts).filter(artifact => {
    if (options.workspace !== "all" && artifact.home !== options.workspace && artifact.workspace !== options.workspace) return false;
    if (options.scope !== "all" && artifact.scope !== options.scope) return false;
    if (!query) return true;
    const haystack = [artifact.id, artifact.name ?? "", artifact.title, artifact.scope ?? "", artifact.kind, artifact.source].join(" ").toLowerCase();
    return haystack.includes(query);
  });
}
