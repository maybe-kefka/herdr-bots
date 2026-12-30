import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { build } from "esbuild";

function consumer(t: TestContext, ...packages: string[]) {
  const cwd = mkdtempSync(join(tmpdir(), "foundation-consumer-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const entries: string[] = [];
  for (const name of packages) {
    const source = join(import.meta.dirname, "..", "packages", name);
    const specifier = `@herdr-bots/${name}`;
    const target = join(cwd, "node_modules", specifier);
    cpSync(join(source, "package.json"), join(target, "package.json"));
    cpSync(join(source, "dist"), join(target, "dist"), { recursive: true });
    const manifest = JSON.parse(readFileSync(join(target, "package.json"), "utf8"));
    assert.equal(manifest.name, specifier);
    for (const key of Object.keys(manifest.exports)) entries.push(specifier + key.slice(1));
  }
  return { cwd, entries };
}

test("external Node ESM consumers can use every public entry and cannot deep-import either package", t => {
  const { cwd, entries } = consumer(t, "hc", "protocol");
  cpSync(join(import.meta.dirname, "support/foundation-consumer.mjs"), join(cwd, "consumer.mjs"));
  execFileSync(process.execPath, ["consumer.mjs", ...entries], { cwd, timeout: 10_000 });
});

test("every protocol entry bundles for browsers using only protocol modules", async t => {
  const { cwd, entries } = consumer(t, "protocol");
  const { metafile } = await build({
    absWorkingDir: cwd,
    entryPoints: entries,
    platform: "browser",
    format: "esm",
    bundle: true,
    outdir: "out",
    write: false,
    metafile: true,
  });
  const outputs = Object.values(metafile.outputs);
  assert.equal(outputs.length, entries.length);
  assert.deepEqual(outputs.flatMap(output => output.imports), []);
  for (const [path, input] of Object.entries(metafile.inputs)) {
    assert.ok(path.startsWith("node_modules/@herdr-bots/protocol/dist/"), path);
    assert.deepEqual(input.imports.filter(edge => edge.external), [], path);
  }
});
