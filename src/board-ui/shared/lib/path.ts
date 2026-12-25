export function baseName(path: string | null | undefined): string {
  const parts = String(path ?? "").split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || path || "-";
}
