import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export function snapshotTree(root: string): Record<string, string> {
  const result: Record<string, string> = {};
  const walk = (dir: string, prefix: string) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      const stat = statSync(full, { bigint: true });
      if (stat.isDirectory()) { result[rel] = "dir"; walk(full, rel); continue; }
      const bytes = readFileSync(full);
      result[rel] = `file:${stat.size}:${stat.mtimeNs}:${createHash("sha256").update(bytes).digest("hex")}`;
    }
  };
  walk(root, "");
  return result;
}

export function treeDigest(root: string): string {
  if (!existsSync(root)) return "<missing>";
  const lines: string[] = [];
  for (const [rel, value] of Object.entries(snapshotTree(root))) {
    lines.push(value === "dir" ? `${rel}/` : `${rel}:${value.replace(/^file:/, "")}`);
  }
  return lines.join("\n");
}
