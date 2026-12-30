import { rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
for (const dir of ["dist", "packages/protocol/dist", "packages/hc/dist", "packages/bots/dist", "packages/cli/dist"]) {
  rmSync(resolve(ROOT, dir), { recursive: true, force: true });
}
