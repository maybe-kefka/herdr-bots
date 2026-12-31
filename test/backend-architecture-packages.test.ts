import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildGraph } from "./support/backend-graph.ts";
import { assertDomainImports } from "./support/backend-domains.ts";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "backend-graph-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function write(file: string, source: string) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), source);
  }
  write("package.json", JSON.stringify({ workspaces: ["packages/*"] }));
  for (const name of ["hc", "protocol", "bots", "cli", "collab", "board", "board-ui"]) {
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
  write("packages/board/src/entry.ts", `
    export type { Detail } from "@herdr-bots/protocol/public";
    export const load = () => import("@herdr-bots/hc");
  `);
  write("packages/hc/src/private.ts", 'import "node:fs/promises";');
  const graph = scan();
  assert.deepEqual(graph.edges.get("packages/board/src/entry.ts"), ["packages/hc/src/index.ts", "packages/protocol/src/detail.ts"]);
  assert.deepEqual(graph.edges.get("packages/hc/src/index.ts"), ["packages/hc/src/detail.ts"]);
  assert.ok(graph.files.includes("packages/hc/src/private.ts"));
});

test("public UI exports and relative imports resolve to the same TSX source", t => {
  const { write, scan } = fixture(t);
  write("packages/board-ui/package.json", JSON.stringify({
    name: "@herdr-bots/board-ui",
    exports: { ".": { types: "./dist/view.d.ts", import: "./dist/view.js" } },
  }));
  assert.throws(scan, /exports missing source/);
  write("packages/board-ui/src/view.tsx", "export const View = () => <main />;");
  write("packages/board-ui/src/index.ts", 'import "./view.js"; import "@herdr-bots/board-ui";');
  const graph = scan();
  assert.equal(graph.entries.get("@herdr-bots/board-ui"), "packages/board-ui/src/view.tsx");
  assert.deepEqual(graph.edges.get("packages/board-ui/src/index.ts"), ["packages/board-ui/src/view.tsx"]);
});

test("the browser and Board sources use public workspace exports without root forwarders", t => {
  const { write, scan } = fixture(t);
  write("packages/board-ui/src/view.tsx", 'import "preact/hooks"; export * from "@herdr-bots/protocol";');
  write("packages/board/src/service.ts", 'import "@herdr-bots/bots"; import("@herdr-bots/protocol/public");');
  const graph = scan();
  assert.deepEqual(graph.edges.get("packages/board-ui/src/view.tsx"), ["packages/protocol/src/index.ts"]);
  assert.deepEqual(graph.edges.get("packages/board/src/service.ts"), [
    "packages/bots/src/index.ts", "packages/protocol/src/detail.ts",
  ]);
  write("src/entry.ts", 'export * from "@herdr-bots/cli";');
  assert.throws(scan, /root src/);
});

test("the graph follows the CLI and library through public workspace exports", t => {
  const { write, scan } = fixture(t);
  write("packages/cli/src/detail.ts", `
    import { type Detail } from "@herdr-bots/protocol/public";
    export * from "@herdr-bots/bots";
    export const load = () => import("@herdr-bots/hc");
    import "commander";
    import "@clack/prompts";
    import "picocolors";
  `);
  write("packages/bots/src/detail.ts", `
    export type { Detail } from "@herdr-bots/protocol/public";
    export * from "@herdr-bots/hc/public";
    import "node:fs";
    import "jsonc-parser";
  `);
  const graph = scan();
  assert.deepEqual(graph.edges.get("packages/cli/src/detail.ts"), [
    "packages/bots/src/index.ts", "packages/hc/src/index.ts", "packages/protocol/src/detail.ts",
  ]);
  assert.deepEqual(graph.edges.get("packages/bots/src/detail.ts"), [
    "packages/hc/src/detail.ts", "packages/protocol/src/detail.ts",
  ]);
});

test("pure packages can reference protocol only through type syntax", t => {
  const { write, scan } = fixture(t);
  write("packages/cli/src/types.ts", `
    import type * as Protocol from "@herdr-bots/protocol";
    export { type Detail } from "@herdr-bots/protocol/public";
    type Data = import("@herdr-bots/protocol/public").Detail;
  `);
  assert.deepEqual(scan().edges.get("packages/cli/src/types.ts"), [
    "packages/protocol/src/detail.ts", "packages/protocol/src/index.ts",
  ]);
  for (const source of [
    'import "@herdr-bots/protocol";',
    'import { type Detail, value } from "@herdr-bots/protocol/public";',
    'export * from "@herdr-bots/protocol";',
    'export { type Detail, value } from "@herdr-bots/protocol/public";',
    'import("@herdr-bots/protocol");',
    'import data = require("@herdr-bots/protocol");',
    'require("@herdr-bots/protocol");',
  ]) {
    write("packages/bots/src/runner/private.ts", source);
    assert.throws(scan, /protocol.*type-only/, source);
  }
});

test("only the adapter and tool loaders can import workspace modules by URL", t => {
  const { write, scan } = fixture(t);
  write("packages/bots/src/config/adapter-registry.ts", "import(pathToFileURL(entry.file).href);");
  write("packages/bots/src/tools/loader.ts", "import(href); import(dataUrl);");
  assert.doesNotThrow(scan);
  write("packages/bots/src/tools/loader.ts", 'import("@herdr-bots/" + name);');
  assert.throws(scan, /literal/);
});

test("migrated modules keep their domain restrictions across public entries", t => {
  const { write, scan } = fixture(t);
  const command = "packages/cli/src/commands/run.ts";
  const workspace = "packages/bots/src/workspace/paths.ts";
  write("packages/cli/package.json", JSON.stringify({
    name: "@herdr-bots/cli",
    exports: {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./run": { types: "./dist/commands/run.d.ts", import: "./dist/commands/run.js" },
    },
  }));
  write(command, 'import "./setup.js";');
  write("packages/cli/src/commands/setup.ts", 'import "@herdr-bots/bots";');
  write(workspace, 'import "../runner/plan.js";');
  write("packages/bots/src/runner/plan.ts", 'import type { Detail } from "@herdr-bots/protocol/public";');
  const graph = scan();
  const check = (file: string) => assertDomainImports(file, graph.edges.get(file)!);
  assert.doesNotThrow(() => check("packages/cli/src/commands/setup.ts"));
  assert.doesNotThrow(() => check("packages/bots/src/runner/plan.ts"));
  assert.throws(() => check(command), /sibling command/);
  assert.throws(() => check(workspace), /must not import.*runner/);
});

test("collab rules keep adapters, execution and inner domains out of application", () => {
  const model = "packages/collab/src/model/inputs.ts";
  const paths = "packages/collab/src/adapters/paths.ts";
  const capability = "packages/collab/src/capabilities/asks/items.ts";
  const task = "packages/collab/src/task/owner.ts";
  const delivery = "packages/collab/src/delivery/outbox.ts";
  const execution = "packages/collab/src/execution/evidence.ts";
  const application = "packages/collab/src/application/task-service.ts";
  const registry = "packages/collab/src/registry/handlers.ts";
  const client = "packages/board/src/client/paths.ts";
  assert.doesNotThrow(() => assertDomainImports(client, [paths]));
  assert.throws(() => assertDomainImports(client, [task]), /must not import.*collab\/task/);
  assert.throws(() => assertDomainImports(model, [paths]), /must not import.*collab\/adapters/);
  for (const target of [capability, task, delivery, execution, registry, application]) {
    assert.throws(() => assertDomainImports(paths, [target]), /must not import/);
  }
  assert.doesNotThrow(() => assertDomainImports(execution, [model, paths, task]));
  for (const target of [capability, delivery, registry, application]) {
    assert.throws(() => assertDomainImports(execution, [target]), /must not import/);
  }
  assert.doesNotThrow(() => assertDomainImports(task, [model, paths, capability]));
  assert.doesNotThrow(() => assertDomainImports(delivery, [model, paths, capability, task]));
  assert.doesNotThrow(() => assertDomainImports(application, [execution]));
  for (const file of [task, delivery]) {
    assert.throws(() => assertDomainImports(file, [application]), /must not import.*collab\/application/);
    assert.throws(() => assertDomainImports(file, [execution]), /must not import.*collab\/execution/);
    assert.throws(() => assertDomainImports(file, [registry]), /must not import.*collab\/registry/);
  }
});

test("Board TUI reads through the client and rejects direct or re-exported server internals", t => {
  const { write, scan } = fixture(t);
  const tui = "packages/board/src/tui/view.ts";
  const client = "packages/board/src/client/discovery.ts";
  write("packages/board/src/server/runtime.ts", "export {};");
  write(client, 'import "@herdr-bots/protocol";');
  write(tui, 'import "../client/discovery.js";');
  const check = (file: string) => assertDomainImports(file, scan().edges.get(file)!);
  assert.doesNotThrow(() => check(tui));
  write(client, 'export * from "../server/runtime.js";');
  assert.throws(() => check(client), /must not import.*server/);
  write(tui, 'import("../server/runtime.js");');
  assert.throws(() => check(tui), /must not import.*server/);
});

test("Board passive client stays within config, types and collab adapters", t => {
  const { write, scan } = fixture(t);
  const client = "packages/board/src/client/command-board.ts";
  write("packages/collab/package.json", JSON.stringify({
    name: "@herdr-bots/collab",
    exports: {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./adapters": { types: "./dist/adapters/paths.d.ts", import: "./dist/adapters/paths.js" },
      "./application": { types: "./dist/application/run.d.ts", import: "./dist/application/run.js" },
      "./task": { types: "./dist/task/run.d.ts", import: "./dist/task/run.js" },
    },
  }));
  write("packages/board/src/config/local-config.ts", "export {};");
  write("packages/board/src/client/types.ts", "export {};");
  write("packages/board/src/server/runtime.ts", "export {};");
  write("packages/board/src/tui/view.ts", "export {};");
  write("packages/collab/src/adapters/paths.ts", "export {};");
  write("packages/collab/src/application/run.ts", "export {};");
  write("packages/collab/src/task/run.ts", "export {};");
  const check = (file: string) => assertDomainImports(file, scan().edges.get(file)!);
  write(client, 'import "../config/local-config.js"; import "./types.js"; import "@herdr-bots/collab/adapters";');
  assert.doesNotThrow(() => check(client));
  write(client, 'import "@herdr-bots/collab/application";');
  assert.throws(() => check(client), /must not import.*collab\/application/);
  write(client, 'import "@herdr-bots/collab/task";');
  assert.throws(() => check(client), /must not import.*collab\/task/);
  write(client, 'import "../server/runtime.js";');
  assert.throws(() => check(client), /must not import.*server/);
  write(client, 'import "../tui/view.js";');
  assert.throws(() => check(client), /must not import.*tui/);
});

test("the manifest uses the same dependency rules as the source graph", t => {
  const { write, scan } = fixture(t);
  const pkg = {
    name: "@herdr-bots/bots",
    exports: { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } },
    dependencies: { "@herdr-bots/hc": "*", "jsonc-parser": "*" },
  };
  write("packages/bots/package.json", JSON.stringify(pkg));
  assert.doesNotThrow(scan);
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies", "devDependencies"]) {
    write("packages/bots/package.json", JSON.stringify({ ...pkg, [field]: { "@herdr-bots/cli": "*" } }));
    assert.throws(scan, /bots.*Dependencies.*cli/i);
  }
  write("packages/bots/package.json", JSON.stringify({ ...pkg, dependencies: { "@herdr-bots/protocol": "*" } }));
  assert.throws(scan, /bots.*dependencies.*protocol/);
});

test("foundation package manifests cannot add runtime dependencies", t => {
  const { write, scan } = fixture(t);
  write("packages/protocol/package.json", JSON.stringify({
    name: "@herdr-bots/protocol", exports: { ".": "./dist/index.js" }, dependencies: { marked: "*" },
  }));
  assert.throws(scan, /protocol.*dependencies/);
});

test("every package in the workspace has a dependency policy", t => {
  const { write, scan } = fixture(t);
  write("packages/extra/package.json", JSON.stringify({ name: "@herdr-bots/extra" }));
  assert.throws(scan, /unexpected workspace package extra/);
});

test("the graph requires the orchestration library and CLI even when both are absent", t => {
  const { root, scan } = fixture(t);
  for (const name of ["bots", "cli"]) rmSync(join(root, "packages", name), { recursive: true });
  assert.throws(scan, /packages[\\/](bots|cli)[\\/]package\.json/);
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

test("public entries pair a declaration with one dist implementation", t => {
  const { write, scan } = fixture(t);
  const entry = { types: "./dist/index.d.ts", import: "./dist/index.js" };
  for (const target of [
    { import: entry.import },
    { ...entry, default: "./src/index.ts" },
    { ...entry, require: "./dist/detail.js" },
  ]) {
    write("packages/cli/package.json", JSON.stringify({ name: "@herdr-bots/cli", exports: { ".": target } }));
    assert.throws(scan, /declaration|export/);
  }
});

test("pure packages exclude Board modules even if they are private", t => {
  const { write, scan } = fixture(t);
  write("packages/bots/src/workspace/handler-declaration.ts", "export type Handler = string;");
  assert.doesNotThrow(scan);
  write("packages/cli/src/commands/task.ts", "export {};");
  assert.throws(scan, /Board.*commands\/task/);
});

test("the former task handler path is subject to the same package guard", t => {
  const { write, scan } = fixture(t);
  write("packages/bots/src/workspace/task-handler.ts", "export {};");
  assert.throws(scan, /Board.*workspace\/task-handler/);
});

test("DFS follows dynamic TSX imports into a cycle", t => {
  const { write, scan } = fixture(t);
  write("packages/board-ui/src/view.tsx", 'import("./page.js");');
  write("packages/board-ui/src/page.tsx", 'export * from "./view.js";');
  assert.throws(scan, /cycle.*page\.tsx -> packages\/board-ui\/src\/view\.tsx -> packages\/board-ui\/src\/page\.tsx/s);
});

test("DFS detects a package cycle through a self-reference and a relative re-export", t => {
  const { write, scan } = fixture(t);
  write("packages/protocol/src/detail.ts", 'type Root = typeof import("@herdr-bots/protocol");');
  assert.throws(scan, /cycle.*detail\.ts -> packages\/protocol\/src\/index\.ts -> packages\/protocol\/src\/detail\.ts/s);
});

for (const [file, source, error] of [
  ["packages/board/src/entry.ts", 'export * from "@herdr-bots/hc/src/detail.js";', /not exported/],
  ["packages/board-ui/src/app.tsx", 'import("@herdr-bots/protocol/dist/detail.js");', /not exported/],
  ["packages/board/src/entry.ts", 'import "../../hc/src/index.js";', /package boundary/],
  ["packages/board/src/entry.ts", 'import "../../hc/dist/index.js";', /package boundary/],
  ["packages/hc/src/private.ts", 'export type { Detail } from "../../protocol/src/detail.js";', /package boundary/],
  ["packages/hc/src/private.ts", 'import type { Detail } from "@herdr-bots/protocol";', /package boundary/],
  ["packages/protocol/src/private.ts", 'type H = import("@herdr-bots/hc/public").Detail;', /package boundary/],
  ["packages/protocol/src/private.ts", 'export const load = () => import(`../../../src/entry.js`);', /package boundary/],
  ["packages/board-ui/src/view.tsx", 'import "packages/protocol/src/detail.js";', /package boundary/],
  ["packages/hc/src/private.ts", 'import("@herdr-bots/" + name);', /literal/],
  ["packages/protocol/src/private.ts", 'import type Fs = require("node:fs");', /external dependency/],
  ["packages/hc/src/private.ts", 'import "jsonc-parser";', /external dependency/],
  ["packages/protocol/src/private.ts", 'import "node:fs";', /external dependency/],
  ["packages/protocol/src/private.ts", 'import "path";', /external dependency/],
  ["packages/hc/src/private.ts", 'import type { Bot } from "@herdr-bots/bots";', /package boundary/],
  ["packages/protocol/src/private.ts", 'import("@herdr-bots/cli");', /package boundary/],
  ["packages/bots/src/private.ts", 'import type { Cli } from "@herdr-bots/cli";', /package boundary/],
  ["packages/bots/src/private.ts", 'import("../../../src/entry.js");', /package boundary/],
  ["packages/cli/src/private.ts", 'export * from "../../bots/src/detail.js";', /package boundary/],
  ["packages/cli/src/private.ts", 'type Bot = import("@herdr-bots/bots/dist/detail.js");', /not exported/],
  ["packages/cli/src/private.ts", 'import "@herdr-bots/cli/src/private.js";', /not exported/],
  ["packages/cli/src/private.ts", 'export * from "@herdr-bots/board";', /package boundary/],
  ["packages/cli/src/private.ts", 'import("@herdr-bots/board/public");', /package boundary/],
  ["packages/board/src/private.ts", 'import type { Detail } from "@herdr-bots/cli/public";', /package boundary/],
  ["packages/board/src/private.ts", 'import(`@herdr-bots/cli`);', /package boundary/],
  ["packages/collab/src/private.ts", 'import type { Detail } from "@herdr-bots/board/public";', /package boundary/],
  ["packages/collab/src/private.ts", 'import("@herdr-bots/cli");', /package boundary/],
  ["packages/collab/src/private.ts", 'export * from "@herdr-bots/board-ui";', /package boundary/],
  ["packages/board/src/private.ts", 'import "@herdr-bots/collab/dist/detail.js";', /not exported/],
  ["packages/bots/src/private.ts", 'import type { Detail } from "@herdr-bots/collab/public";', /package boundary/],
  ["packages/cli/src/private.ts", 'import("@herdr-bots/collab");', /package boundary/],
  ["packages/board-ui/src/view.tsx", 'export * from "@herdr-bots/collab";', /package boundary/],
  ["packages/board/src/private.ts", 'require("@herdr-bots/board-ui");', /package boundary/],
  ["packages/board/src/private.ts", 'import("@herdr-bots/" + name);', /literal/],
  ["packages/bots/src/private.ts", 'require("@herdr-bots/board-ui");', /package boundary/],
  ["packages/board-ui/src/view.tsx", 'export * from "@herdr-bots/hc";', /package boundary/],
  ["packages/board-ui/src/view.tsx", 'import("@herdr-bots/board");', /package boundary/],
  ["packages/board-ui/src/view.tsx", 'import("node:fs");', /external dependency/],
  ["packages/board-ui/src/view.tsx", 'import type * as Fs from "fs";', /external dependency/],
  ["packages/bots/src/private.ts", 'import "commander";', /external dependency/],
  ["packages/bots/src/private.ts", 'import "@clack/prompts";', /external dependency/],
  ["packages/cli/src/private.ts", 'import "jsonc-parser";', /external dependency/],
  ["packages/cli/src/private.ts", 'import "@earendil-works/pi-tui";', /external dependency/],
  ["packages/bots/src/private.ts", 'import type { VNode } from "preact";', /external dependency/],
  ["packages/cli/src/private.ts", 'import("@xterm/xterm");', /external dependency/],
  ["packages/cli/src/private.ts", 'import("marked");', /external dependency/],
  ["packages/cli/src/private.ts", 'import(`@herdr-bots/${name}`);', /literal/],
  ["packages/protocol/src/private.ts", 'export * from "marked";', /external dependency/],
] as const) {
  test(`rejects ${source} in ${file}`, t => {
    const { write, scan } = fixture(t);
    write(file, source);
    assert.throws(scan, error);
  });
}
