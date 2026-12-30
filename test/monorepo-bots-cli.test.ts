import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { build } from "esbuild";
import ts from "typescript";

const root = join(import.meta.dirname, "..");

test("an external ESM consumer can preview a launch and read a session using only the library dependencies", t => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "bots-consumer-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modules = join(cwd, "node_modules");
  for (const name of ["hc", "protocol", "bots"]) {
    const source = join(root, "packages", name);
    const target = join(modules, "@herdr-bots", name);
    cpSync(join(source, "package.json"), join(target, "package.json"));
    cpSync(join(source, "dist"), join(target, "dist"), { recursive: true });
  }
  const library = join(modules, "@herdr-bots/bots");
  const pkg = JSON.parse(readFileSync(join(library, "package.json"), "utf8"));
  assert.equal(pkg.private, true);
  assert.ok(pkg.dependencies["@herdr-bots/hc"]);
  assert.ok(pkg.dependencies["jsonc-parser"]);
  cpSync(join(root, "node_modules/jsonc-parser"), join(modules, "jsonc-parser"), { recursive: true });
  const entries = Object.keys(pkg.exports).map(key => {
    const entry = pkg.name + key.slice(1);
    const { resolvedModule } = ts.resolveModuleName(entry, join(cwd, "consumer.mts"),
      { moduleResolution: ts.ModuleResolutionKind.NodeNext }, ts.sys, undefined, undefined, ts.ModuleKind.ESNext);
    assert.equal(resolvedModule?.extension, ts.Extension.Dts, `missing declaration for ${entry}`);
    assert.equal(realpathSync(resolvedModule.resolvedFileName), join(library, pkg.exports[key].types));
    return entry;
  });
  cpSync(join(import.meta.dirname, "monorepo-bots-cli-consumer.mjs"), join(cwd, "consumer.mjs"));
  execFileSync(process.execPath, ["--no-global-search-paths", "consumer.mjs", ...entries], { cwd, timeout: 10_000 });
});

test("an external CLI installation runs with only declared runtime dependencies", t => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "cli-consumer-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modules = join(cwd, "node_modules");
  const copied = new Set<string>();
  function copyDependency(name: string) {
    if (copied.has(name)) return;
    copied.add(name);
    const source = realpathSync(join(root, "node_modules", name));
    const target = join(modules, name);
    const pkg = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
    if (name.startsWith("@herdr-bots/")) {
      cpSync(join(source, "package.json"), join(target, "package.json"));
      cpSync(join(source, "dist"), join(target, "dist"), { recursive: true });
    } else {
      cpSync(source, target, { recursive: true, filter: path => path !== join(source, "node_modules") });
    }
    for (const dep of Object.keys(pkg.dependencies ?? {})) copyDependency(dep);
  }
  copyDependency("@herdr-bots/cli");
  const run = (...args: string[]) => execFileSync(process.execPath, ["--no-global-search-paths", ...args],
    { cwd, timeout: 10_000, encoding: "utf8" });
  assert.equal(run("--input-type=module", "-e",
    'import { createBotsProgram } from "@herdr-bots/cli"; console.log(createBotsProgram().name())').trim(), "bots");
  const cli = join(modules, "@herdr-bots/cli");
  const entry = join(cli, "dist/entry.js");
  const pkg = JSON.parse(readFileSync(join(cli, "package.json"), "utf8"));
  assert.match(run(entry, "--help"), /resolve \[options\] \[bot-ref\]/);
  assert.equal(run(entry, "--version").trim(), pkg.version);
  assert.ok(JSON.parse(run(entry, "setup", "--with-implementer", "--json")).createdImplementer);
  assert.equal(JSON.parse(run(entry, "ls", "--json"))[0].name, "implementer");
  assert.equal(run(entry, "skills", "read", "bots-cli", "--bot", "implementer"),
    readFileSync(join(root, "assets/bots-cli/SKILL.md"), "utf8"));
});

test("the standalone CLI bundles only harness code and its declared dependency tree across all chunks", async t => {
  const entry = "packages/cli/dist/entry.js";
  const { metafile } = await build({
    absWorkingDir: root, entryPoints: [entry], outdir: "out", write: false, metafile: true,
    bundle: true, splitting: true, platform: "node", format: "esm", target: "node22",
    mainFields: ["module", "main"], minify: true,
  });
  const inputs = Object.keys(metafile.inputs);
  assert.ok(inputs.includes(entry));
  assert.ok(inputs.some(path => path.startsWith("packages/bots/dist/")));
  for (const path of inputs) {
    assert.match(path, /^(?:packages\/(?:cli|bots|hc)\/dist|node_modules\/(?:commander|picocolors|jsonc-parser|@clack\/(?:core|prompts)|sisteransi))\//);
    assert.doesNotMatch(path, /\/(?:board|tasks?|asks?|inbox|artifacts?|liveness|server|tui|pi-tui|preact|@xterm|marked|@?tailwindcss)(?:[./-]|$)/);
  }
  for (const [file, info] of [...Object.entries(metafile.inputs), ...Object.entries(metafile.outputs)]) {
    for (const edge of info.imports) {
      if (!edge.external) continue;
      assert.ok(isBuiltin(edge.path), `${file} leaves ${edge.path} external`);
      assert.doesNotMatch(edge.path, /^(?:node:)?_?https?(?:2|_.*)?$/);
    }
  }
  t.diagnostic(`${inputs.length} inputs across ${Object.keys(metafile.outputs).length} outputs`);
});
