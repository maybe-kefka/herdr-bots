export type PreviewFileKind = "text" | "image";

// Keep in sync with IMAGE_MIME_BY_EXTENSION in packages/collab/src/adapters/ask-files.ts (backend source of truth).
const IMAGE_FILE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".bmp", ".ico", ".avif"]);

export function previewFileKindForPath(path: string): PreviewFileKind {
  const clean = path.split(/[?#]/)[0] ?? path;
  const dot = clean.lastIndexOf(".");
  const slash = Math.max(clean.lastIndexOf("/"), clean.lastIndexOf("\\"));
  if (dot <= slash) return "text";
  return IMAGE_FILE_EXTENSIONS.has(clean.slice(dot).toLowerCase()) ? "image" : "text";
}

export function formatFileBytes(value: number | undefined | null): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "-";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
}
