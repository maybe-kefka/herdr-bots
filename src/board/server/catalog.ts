export const WORKSPACE_CATALOG_PATH = "/api/workspace/catalog";

export type CatalogHomeResolution =
  | { readonly ok: true; readonly home: string }
  | { readonly ok: false; readonly status: number; readonly error: string };

export function resolveCatalogHome(
  rawHome: string | null,
  findRegistered: (home: string) => string | null,
): CatalogHomeResolution {
  if (rawHome === null || !rawHome.trim()) return { ok: false, status: 400, error: "missing home parameter" };
  if (rawHome.includes("\0")) return { ok: false, status: 400, error: "invalid home parameter" };
  const registered = findRegistered(rawHome.trim());
  if (!registered) return { ok: false, status: 404, error: "workspace not registered" };
  return { ok: true, home: registered };
}
