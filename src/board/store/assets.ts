import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ASSETS_DIR, PACKAGE_ROOT } from "../../workspace/paths.js";

export function boardAssetsDir(): string {
  const bundled = join(ASSETS_DIR, "board");
  if (existsSync(bundled)) return bundled;
  // dist/ 源码运行模式：静态产物统一构建到随包 Skill 资产目录，避免维护第二份手写副本。
  const built = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
  return existsSync(built) ? built : bundled;
}

export function readBoardAsset(name: "index.html" | "app.js" | "styles.css"): string | null {
  const safe = new Set(["index.html", "app.js", "styles.css"]);
  if (!safe.has(name)) return null;
  try { return readFileSync(join(boardAssetsDir(), name), "utf8"); } catch { return null; }
}
