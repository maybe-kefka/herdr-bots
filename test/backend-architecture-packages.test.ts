import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildGraph } from "./support/backend-graph.ts";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "backend-graph-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function write(file: string, source: string) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), source);
  }
  write("package.json", JSON.stringify({ workspaces: ["packages/*"] }));
  write("src/entry.ts", "export {};");
  for (const name of ["hc", "protocol"]) {
    write(`packages/${name}/package.json`, JSON.stringify({
      name: `@herdr-bots/${name}`,
      exports: {
        ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
        "./public": { types: "./dist/detail.d.ts", default: "./dist/detail.js" },
      },
    }));
    write(`packages/${name}/src/index.ts`, 'export * from "./detail.js";');
    write(`packages/${name}/src/detail.ts`, "export type Detail = string;");
  }
  return { root, write, scan: () => buildGraph(root) };
}

test("the graph follows public names through dist exports to their TypeScript sources", t => {
  const { write, scan } = fixture(t);
  write("src/entry.ts", `
    export type { Detail } from "@herdr-bots/protocol/public";
    export const load = () => import("@herdr-bots/hc");
  `);
  write("packages/hc/src/private.ts", 'import "node:fs/promises";');
  const graph = scan();
  assert.deepEqual(graph.edges.get("src/entry.ts"), ["packages/hc/src/index.ts", "packages/protocol/src/detail.ts"]);
  assert.deepEqual(graph.edges.get("packages/hc/src/index.ts"), ["packages/hc/src/detail.ts"]);
  assert.ok(graph.files.includes("packages/hc/src/private.ts"));
});

test("foundation package manifests cannot add runtime dependencies", t => {
  const { write, scan } = fixture(t);
  write("packages/protocol/package.json", JSON.stringify({
    name: "@herdr-bots/protocol", exports: { ".": "./dist/index.js" }, dependencies: { marked: "*" },
  }));
  assert.throws(scan, /protocol.*dependencies/);
});

test("a workspace must scan both foundation packages", t => {
  const { root, scan } = fixture(t);
  rmSync(join(root, "packages", "protocol"), { recursive: true });
  assert.throws(scan, /protocol/);
});

for (const [key, types, error] of [
  ["./*", "./dist/index.d.ts", /explicit export/],
  [".", "./dist/detail.d.ts", /declaration/],
] as const) {
  test(`rejects invalid export ${key} with declaration ${types}`, t => {
    const { write, scan } = fixture(t);
    write("packages/hc/package.json", JSON.stringify({
      name: "@herdr-bots/hc", exports: { [key]: { types, import: "./dist/index.js" } },
    }));
    assert.throws(scan, error);
  });
}

test("DFS detects a package cycle through a self-reference and a relative re-export", t => {
  const { write, scan } = fixture(t);
  write("packages/protocol/src/detail.ts", 'type Root = typeof import("@herdr-bots/protocol");');
  assert.throws(scan, /cycle.*detail\.ts -> packages\/protocol\/src\/index\.ts -> packages\/protocol\/src\/detail\.ts/s);
});

for (const [file, source, error] of [
  ["src/entry.ts", 'export * from "@herdr-bots/hc/src/detail.js";', /not exported/],
  ["src/board-ui/app.tsx", 'import("@herdr-bots/protocol/dist/detail.js");', /not exported/],
  ["src/entry.ts", 'import "../packages/hc/src/index.js";', /package boundary/],
  ["src/entry.ts", 'import "../packages/hc/dist/index.js";', /package boundary/],
  ["packages/hc/src/private.ts", 'export type { Detail } from "../../protocol/src/detail.js";', /package boundary/],
  ["packages/hc/src/private.ts", 'import type { Detail } from "@herdr-bots/protocol";', /package boundary/],
  ["packages/protocol/src/private.ts", 'type H = import("@herdr-bots/hc/public").Detail;', /package boundary/],
  ["packages/protocol/src/private.ts", 'export const load = () => import(`../../../src/entry.js`);', /package boundary/],
  ["src/entry.ts", 'import "packages/protocol/src/detail.js";', /package boundary/],
  ["packages/hc/src/private.ts", 'import("@herdr-bots/" + name);', /literal/],
  ["packages/protocol/src/private.ts", 'import type Fs = require("node:fs");', /external dependency/],
  ["packages/hc/src/private.ts", 'import "jsonc-parser";', /external dependency/],
  ["packages/protocol/src/private.ts", 'import "node:fs";', /external dependency/],
  ["packages/protocol/src/private.ts", 'import "path";', /external dependency/],
  ["packages/protocol/src/private.ts", 'export * from "marked";', /external dependency/],
] as const) {
  test(`rejects ${source} in ${file}`, t => {
    const { write, scan } = fixture(t);
    write(file, source);
    assert.throws(scan, error);
  });
}
