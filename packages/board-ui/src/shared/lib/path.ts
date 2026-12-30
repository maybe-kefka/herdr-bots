export function baseName(path: string | null | undefined): string {
  const parts = String(path ?? "").split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || path || "-";
}

function usesBackslash(path: string): boolean {
  return path.includes("\\") && !path.includes("/");
}

export function joinWorkspacePath(home: string, relative: string): string {
  const cleanHome = home.replace(/[\\/]+$/, "");
  const segments = relative.split("/").filter(Boolean);
  if (segments.length === 0) return cleanHome;
  const separator = usesBackslash(home) ? "\\" : "/";
  return `${cleanHome}${separator}${segments.join(separator)}`;
}

export function relativeToWorkspace(home: string, absolute: string): string | null {
  const trim = (value: string) => value.replace(/[\\/]+$/, "");
  const cleanHome = trim(home);
  const cleanAbsolute = trim(absolute);
  if (cleanAbsolute === cleanHome) return "";
  const separator = usesBackslash(home) ? "\\" : "/";
  const prefix = `${cleanHome}${separator}`;
  if (!cleanAbsolute.startsWith(prefix)) return null;
  return cleanAbsolute.slice(prefix.length).split(/[\\/]/).filter(Boolean).join("/");
}
