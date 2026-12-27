import { chmodSync, copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, transform } from "esbuild";
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));

const skillDir = resolve(ROOT, "skills", "herdr-bots");
const skillScriptsDir = resolve(skillDir, "scripts");
const chunksDir = resolve(skillScriptsDir, "chunks");
const bundleOut = resolve(skillScriptsDir, "bots.mjs");
const skillPackageOut = resolve(skillDir, "package.json");
const sourceAdaptersDir = resolve(ROOT, "src", "adapters");
const bundledAdaptersDir = resolve(skillScriptsDir, "adapters");
const bundledAssetsDir = resolve(skillScriptsDir, "assets");
const sourceAssetsDir = resolve(ROOT, "assets");
const boardUiDir = resolve(ROOT, "src", "board-ui");
const boardOutDir = resolve(bundledAssetsDir, "board");

mkdirSync(skillScriptsDir, { recursive: true });
// Remove hashed chunks from earlier builds so removed modules never linger.
rmSync(chunksDir, { recursive: true, force: true });

const cliBundle = await build({
  entryPoints: [resolve(ROOT, "src", "entry.ts")],
  outdir: skillScriptsDir,
  entryNames: "bots",
  chunkNames: "chunks/[name]-[hash]",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  splitting: true,
  platform: "node",
  target: "node22",
  format: "esm",
  mainFields: ["module", "main"],
  minify: true,
  charset: "utf8",
  legalComments: "inline",
  write: false,
  define: {
    __HERDR_BOTS_VERSION__: JSON.stringify(pkg.version),
  },
});

// Only the entry carries the shebang and createRequire shim; shared chunks stay plain ESM.
const entryBanner = [
  "#!/usr/bin/env node",
  'import { createRequire as __herdrCreateRequire } from "node:module";',
  "const require = __herdrCreateRequire(import.meta.url);",
].join("\n") + "\n";
for (const output of cliBundle.outputFiles) {
  const target = resolve(output.path);
  const isEntry = target === bundleOut;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, isEntry ? `${entryBanner}${output.text}` : output.text, "utf8");
}

chmodSync(bundleOut, 0o755);

// The Skill directory is an optional private local npm package for a global `bots` command.
const skillPackage = {
  name: "herdr-bots",
  version: pkg.version,
  private: true,
  ...(pkg.engines ? { engines: pkg.engines } : {}),
  bin: { bots: "./scripts/bots.mjs" },
};
writeFileSync(skillPackageOut, `${JSON.stringify(skillPackage, null, 2)}\n`, "utf8");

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
  target: "node22",
  format: "esm",
  minify: true,
  charset: "utf8",
  legalComments: "inline",
});

rmSync(bundledAssetsDir, { recursive: true, force: true });
cpSync(sourceAssetsDir, bundledAssetsDir, { recursive: true });

// 前端源码统一由 esbuild 离线编译为静态产物，随 Skill 分发，不保留手写副本。
mkdirSync(boardOutDir, { recursive: true });
await build({
  entryPoints: [resolve(boardUiDir, "main.tsx")],
  outfile: resolve(boardOutDir, "app.js"),
  bundle: true,
  platform: "browser",
  target: ["es2022"],
  format: "iife",
  jsx: "automatic",
  jsxImportSource: "preact",
  minify: true,
  charset: "utf8",
  sourcemap: false,
  legalComments: "inline",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
});
const boardStylesEntry = resolve(boardUiDir, "app", "styles", "index.css");
const tailwind = await compile(readFileSync(boardStylesEntry, "utf8"), {
  base: dirname(boardStylesEntry),
  from: boardStylesEntry,
  onDependency: () => {},
  shouldRewriteUrls: false,
});
const scanner = new Scanner({
  sources: [{ base: boardUiDir, pattern: "**/*.{ts,tsx,html}", negated: false }],
});
const candidates = [...new Set(scanner.scan())].sort();
const minifiedCss = await transform(tailwind.build(candidates), { loader: "css", minify: true });
writeFileSync(resolve(boardOutDir, "styles.css"), minifiedCss.code, "utf8");
copyFileSync(resolve(boardUiDir, "index.html"), resolve(boardOutDir, "index.html"));

console.log(`Bundled self-contained CLI: ${bundleOut}`);
console.log(`Bundled lazy chunks:        ${chunksDir}`);
console.log(`Generated Skill manifest:   ${skillPackageOut}`);
console.log(`Bundled standalone adapters: ${bundledAdaptersDir}`);
console.log(`Synced skill assets:        ${bundledAssetsDir}`);
console.log(`Bundled offline board UI:   ${boardOutDir}`);
