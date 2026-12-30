import { rmSync } from "node:fs";
import { resolve } from "node:path";
import config from "../tsconfig.json" with { type: "json" };

for (const { path } of config.references) {
  rmSync(resolve(import.meta.dirname, "..", path, "dist"), { recursive: true, force: true });
}
