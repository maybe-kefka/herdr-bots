import { chmodSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));

const skillScriptsDir = resolve(ROOT, "skills", "herdr-bots", "scripts");
const bundleOut = resolve(skillScriptsDir, "bots.mjs");
const installOut = resolve(skillScriptsDir, "install.mjs");
const sourceAdaptersDir = resolve(ROOT, "src", "adapters");
const bundledAdaptersDir = resolve(skillScriptsDir, "adapters");
const bundledAssetsDir = resolve(skillScriptsDir, "assets");
const sourceAssetsDir = resolve(ROOT, "assets");

mkdirSync(skillScriptsDir, { recursive: true });

await build({
  entryPoints: [resolve(ROOT, "src", "entry.ts")],
  outfile: bundleOut,
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  mainFields: ["module", "main"],
  minify: false,
  legalComments: "inline",
  banner: {
    js: [
      "#!/usr/bin/env node",
      'import { createRequire as __herdrCreateRequire } from "node:module";',
      "const require = __herdrCreateRequire(import.meta.url);",
    ].join("\n"),
  },
  define: {
    __HERDR_BOTS_VERSION__: JSON.stringify(pkg.version),
  },
});

chmodSync(bundleOut, 0o755);

await build({
  entryPoints: [resolve(ROOT, "src", "install.ts")],
  outfile: installOut,
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  mainFields: ["module", "main"],
  minify: false,
  legalComments: "inline",
  banner: { js: "#!/usr/bin/env node" },
  define: {
    __HERDR_BOTS_VERSION__: JSON.stringify(pkg.version),
  },
});

chmodSync(installOut, 0o755);

// Each adapter is a separate entry point with no shared chunks or runtime dependencies.
rmSync(bundledAdaptersDir, { recursive: true, force: true });
await build({
  entryPoints: readdirSync(sourceAdaptersDir)
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => resolve(sourceAdaptersDir, file)),
  outdir: bundledAdaptersDir,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
});

rmSync(bundledAssetsDir, { recursive: true, force: true });
cpSync(sourceAssetsDir, bundledAssetsDir, { recursive: true });

console.log(`Bundled self-contained CLI: ${bundleOut}`);
console.log(`Bundled installer entry:    ${installOut}`);
console.log(`Bundled standalone adapters: ${bundledAdaptersDir}`);
console.log(`Synced skill assets:        ${bundledAssetsDir}`);
