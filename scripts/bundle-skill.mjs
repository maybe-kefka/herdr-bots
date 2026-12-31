import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, transform } from "esbuild";
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));

const skillDir = resolve(ROOT, "skills", "herdr-bots");
const skillScriptsDir = resolve(skillDir, "scripts");
const packages = resolve(ROOT, "packages");
const skillPackageOut = resolve(skillDir, "package.json");
const sourceAdaptersDir = resolve(packages, "bots", "src", "adapters");
const bundledAdaptersDir = resolve(skillScriptsDir, "adapters");
const bundledAssetsDir = resolve(skillScriptsDir, "assets");
const sourceAssetsDir = resolve(ROOT, "assets");
const boardUiDir = resolve(packages, "board-ui", "src");
const boardOutDir = resolve(bundledAssetsDir, "board");

// Only the entry carries the shebang and createRequire shim; shared chunks stay plain ESM.
const entryBanner = [
  "#!/usr/bin/env node",
  'import { createRequire as __herdrCreateRequire } from "node:module";',
  "const require = __herdrCreateRequire(import.meta.url);",
].join("\n") + "\n";

async function bundleCommand(project, name, chunks) {
  const dist = resolve(packages, project, "dist");
  const bundle = await build({
    absWorkingDir: ROOT,
    entryPoints: [resolve(dist, "entry.js")],
    outdir: skillScriptsDir,
    entryNames: name,
    chunkNames: `${chunks}/[name]-[hash]`,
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
    metafile: true,
    write: false,
    define: { __HERDR_BOTS_VERSION__: JSON.stringify(pkg.version) },
  });

  // Inspect every input, including tree-shaken modules and lazy chunks, before writing.
  const inputs = Object.keys(bundle.metafile.inputs);
  const forbidden = name === "bots"
    ? /(?:^|[\/_.-])(?:board|tasks?|asks?|inbox|artifacts?|liveness|server|tui|pi-tui|preact|@xterm|marked|@?tailwindcss)(?:[\/_.-]|$)/i
    : /^packages\/cli\//;
  const violations = inputs.filter(path => forbidden.test(path.replaceAll("\\", "/")));
  if (name === "bots") {
    const collab = /(?:^|\/)(?:packages|@herdr-bots)\/collab(?:\/|$)/;
    for (const path of inputs) {
      if (collab.test(path.replaceAll("\\", "/"))) violations.push(path);
      for (const edge of bundle.metafile.inputs[path].imports) {
        const specifier = edge.original ?? edge.path;
        if (collab.test(specifier)) violations.push(`${path} imports ${specifier}`);
      }
    }
  }
  if (violations.length) throw new Error(`Forbidden ${name}.mjs inputs:\n${violations.join("\n")}`);
  writeFileSync(resolve(dist, "skill-metafile.json"), JSON.stringify(bundle.metafile, null, 2) + "\n");
  console.log(`${name}.mjs: ${inputs.length} inputs, 0 forbidden (packages/${project}/dist/skill-metafile.json)`);

  const entry = resolve(skillScriptsDir, `${name}.mjs`);
  rmSync(resolve(skillScriptsDir, chunks), { recursive: true, force: true });
  for (const output of bundle.outputFiles) {
    mkdirSync(dirname(output.path), { recursive: true });
    writeFileSync(output.path, output.path === entry ? entryBanner + output.text : output.contents);
  }
  chmodSync(entry, 0o755);
  console.log(`Bundled ${entry} with ${bundle.outputFiles.length - 1} chunks in ${chunks}/`);
}

// Separate builds keep shared library code local to each command.
await bundleCommand("cli", "bots", "chunks");
await bundleCommand("board", "board", "board-chunks");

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
const setupAssets = resolve(packages, "bots", "dist", "setup-assets");
if (existsSync(setupAssets)) cpSync(setupAssets, resolve(bundledAssetsDir, "core"), { recursive: true });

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

console.log(`Generated Skill manifest:   ${skillPackageOut}`);
console.log(`Bundled standalone adapters: ${bundledAdaptersDir}`);
console.log(`Synced skill assets:        ${bundledAssetsDir}`);
console.log(`Bundled offline board UI:   ${boardOutDir}`);
