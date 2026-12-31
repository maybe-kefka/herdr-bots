import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import ts from "typescript";
import { unusedExports } from "../scripts/audit-exports.mjs";
import { assertDomainImports } from "./support/backend-domains.ts";
import { buildGraph, extractSpecifiers } from "./support/backend-graph.ts";

const ROOT = resolve(import.meta.dirname, "..");
const graph = buildGraph(ROOT);
const BOARD = "packages/board/src/";

test("all seven workspace packages participate in the acyclic source graph", () => {
  for (const file of [
    "hc/src/index.ts",
    "protocol/src/index.ts",
    "bots/src/index.ts",
    "bots/src/observability.ts",
    "bots/src/runner/plan.ts",
    "bots/src/runner/launchers.ts",
    "bots/src/tools/index.ts",
    "bots/src/workspace/paths.ts",
    "bots/src/config/local-config.ts",
    "cli/src/index.ts",
    "cli/src/entry.ts",
    "cli/src/skill-manual.ts",
    "collab/src/adapters/paths.ts",
    "collab/src/delivery/batch.ts",
    "collab/src/model/inputs.ts",
    "collab/src/model/errors.ts",
    "collab/src/task/permissions.ts",
    "collab/src/task/transitions.ts",
    "board/src/entry.ts",
    "board/src/cli/index.ts",
    "board/src/client/paths.ts",
    "board/src/runner/index.ts",
    "board/src/store/index.ts",
    "board/src/server/index.ts",
    "board/src/lifecycle/index.ts",
    "board/src/tui/index.ts",
    "board-ui/src/main.tsx",
    "board-ui/src/shared/api/client.ts",
    "board-ui/src/shared/ui/markdown.ts",
    "board-ui/src/shared/lib/terminal-scroll.ts",
    "board-ui/src/shared/lib/terminal-tree.ts",
    "board-ui/src/shared/lib/terminal-stream.ts",
  ]) {
    assert.ok(graph.edges.has(`packages/${file}`), `source graph missing ${file}`);
  }
});

test("Board source modules avoid direct dependencies on node:sqlite", () => {
  const importers: string[] = [];
  for (const [file, specifiers] of graph.externals) {
    if (file.startsWith(BOARD) && specifiers.includes("node:sqlite")) importers.push(file);
  }
  assert.deepEqual(importers, []);
});

test("Board consumes storage paths, file locks and task errors directly", () => {
  for (const file of ["paths", "file-lock", "task-store-error"]) assert.equal(graph.edges.has(`${BOARD}store/${file}.ts`), false);
});

test("Task transitions, errors and permission checks have no legacy exports", async () => {
  const board = await import("@herdr-bots/board/store");
  const protocol = await import("@herdr-bots/protocol/tasks");
  const tasks = await import("@herdr-bots/collab/tasks");
  const permissions = await import("@herdr-bots/collab/permissions");
  for (const key of [...Object.keys(tasks), "TaskStoreError", "appendTaskEvent"]) {
    assert.ok(!(key in board), `Board still exports ${key}`);
  }
  for (const key of Object.keys(permissions)) assert.ok(!(key in protocol), `protocol still exports ${key}`);
});

test("collab exports are consumed by workspace code", () => {
  const unused = unusedExports(graph.sources).filter(({ file }) => file.startsWith("packages/collab/"));
  assert.deepEqual(unused, []);
});

test("the workspace build loads packages through public exports", () => {
  const file = "scripts/build-workspaces.mjs";
  const imports = extractSpecifiers(file, readFileSync(join(ROOT, file), "utf8"));
  for (const { specifier } of imports) {
    assert.doesNotMatch(specifier, /(?:^|\/)packages\//, `${file} bypasses package exports via ${specifier}`);
    if (specifier.startsWith("@herdr-bots/")) {
      assert.ok(graph.entries.has(specifier), `${file} imports unexported ${specifier}`);
    }
  }
});

test("backend imports respect domain direction, including the TUI and server split", () => {
  for (const [file, targets] of graph.edges) {
    // FSD layers within board-ui are covered by board-ui-architecture.test.ts.
    if (!file.startsWith("packages/board-ui/")) assertDomainImports(file, targets);
  }
});

test("entry, runner and ordinary commands use focused Board imports", () => {
  for (const [file, targets] of graph.edges) {
    if (file === BOARD + "cli/board.ts" || !/^packages\/board\/src\/(?:entry\.ts|runner\/|cli\/)/.test(file)) continue;
    for (const target of targets) {
      assert.doesNotMatch(target, /^packages\/board\/src\/(?:store|lifecycle)\/index\.ts$/, `${file} imports ${target}`);
    }
  }
});

test("local collaboration and Board client imports stay independent of Board services", () => {
  const store = BOARD + "store/";
  for (const entry of ["collab", "board-client"]) {
    const root = store + entry + ".ts";
    assert.ok(graph.edges.has(root), `missing ${root}`);
    const reachable = new Set([root]);
    for (const file of reachable) {
      for (const target of graph.edges.get(file) ?? []) reachable.add(target);
      for (const specifier of graph.externals.get(file) ?? []) {
        const externalAllowed = specifier === "jsonc-parser" ||
          (specifier.startsWith("node:") && !/^node:http(?:s|2)?$/.test(specifier));
        assert.ok(externalAllowed, `${root} reaches external dependency ${specifier} via ${file}`);
      }
      assert.doesNotMatch(file, /^packages\/board\/src\/(?:lifecycle|server|tui)\//, `${root} reaches ${file}`);
      if (entry === "board-client") {
        assert.ok(!graph.externals.get(file)?.includes("node:sqlite"), `${root} loads SQLite via ${file}`);
        assert.doesNotMatch(file, /^packages\/protocol\/src\/task/, `${root} reaches ${file}`);
      }
      if (!file.startsWith(store)) continue;
      const name = file.slice(store.length);
      assert.doesNotMatch(name, /^(?:index|assets|catalog|transcript.*)\.ts$/, `${root} reaches ${file}`);
      if (entry === "board-client") {
        assert.doesNotMatch(name, /^(?:collab|task.*|items|artifacts|delivery|workspaces)\.ts$/, `${root} reaches ${file}`);
      } else {
        assert.doesNotMatch(name, /^(?:discovery|board-client)\.ts$/, `${root} reaches ${file}`);
      }
    }
    if (entry === "board-client") {
      const io = "packages/collab/src/adapters/io.ts";
      assert.deepEqual([...reachable].filter(file => file.startsWith("packages/collab/")).sort(),
        [io, "packages/collab/src/adapters/paths.ts"]);
      assert.deepEqual(graph.edges.get(io), ["packages/protocol/src/types.ts"]);
      assert.deepEqual(graph.externals.get(io), ["node:fs"]);
    }
  }
});

test("workspace modules stay at or below 500 lines", () => {
  for (const [file, source] of graph.sources) {
    const lines = source.split("\n").length;
    assert.ok(lines <= 500, `${file} has ${lines} lines; keep every module at or below 500 lines`);
  }
});

test("workspace modules use their imported bindings", () => {
  const program = ts.createProgram(graph.files.map(file => join(ROOT, file)), {
    noEmit: true, noUnusedLocals: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext, jsx: ts.JsxEmit.ReactJSX, jsxImportSource: "preact",
  });
  const unused = program.getSemanticDiagnostics().filter(diagnostic =>
    diagnostic.code === 6133 || diagnostic.code === 6192 || diagnostic.code === 6196);
  assert.equal(unused.length, 0, ts.formatDiagnostics(unused, {
    getCanonicalFileName: file => file,
    getCurrentDirectory: () => ROOT,
    getNewLine: () => "\n",
  }));
});

test("Board launch and discovery use explicit service settings", () => {
  for (const [file, source] of graph.sources) {
    if (!file.startsWith(BOARD)) continue;
    assert.doesNotMatch(source, /BOTS_BOARD_IDLE_GRACE_MS|--internal-(?:auto|idle-grace-ms|link)\b/, file);
  }
});
