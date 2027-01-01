import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import ts from "typescript";
import { unusedExports } from "../scripts/audit-exports.mjs";
import { assertDomainImports } from "./support/backend-domains.ts";
import { buildGraph, extractSpecifiers } from "./support/backend-graph.ts";

const ROOT = resolve(import.meta.dirname, "..");
const graph = buildGraph(ROOT);
const BOARD = "packages/board/src/";
const LEGACY_STORE = ["@herdr-bots", "board", "sto" + "re"].join("/");
const STORE_SEGMENT = "sto" + "re";

const COLLAB_ENTRIES = {
  asks: ["createBoardItem", "readBoardItem", "saveBoardAnswers", "createTaskAskEntry", "answerBoardItemEntry"],
  scoped: ["createCollaboration", "workspaceCapabilities", "taskCapabilities", "taskCapabilityHooks"],
  artifacts: ["addArtifact", "readArtifactOrNull"],
  files: ["prepareTaskAttachments"],
  delivery: ["publishDeliveries", "tryDeliverBoardItem", "runDeliveryHolder"],
  "task-ack": ["pendingEvents"],
  "task-context": ["readTaskContext", "invalidateTaskContext", "useTaskContext"],
  "task-workers": ["bindTaskWorker", "recordTaskWorkerReply"],
  "task-delivery": ["changeTaskOwner", "confirmTaskDelivery", "prepareFollowups"],
  "task-service": ["createTaskEntry", "handoffTaskEntry", "followupTaskEntry", "replyTaskEntry", "doneTaskEntry"],
  "task-handlers": ["scanTaskHandlers"],
  "task-launch": ["resolveTaskHandler"],
  "task-residents": ["findResident", "withResidentInstances"],
  tasks: ["createTaskRecord"],
};
const COLLAB_PHASE_1D_ENTRIES = {
  evidence: ["missingResidentLaunch", "sameTraceLaunch", "observeRole", "observeTask", "taskTrace"],
  "launch-evidence": ["sessionTerminal", "traceNode", "traceTerminal"],
  "batch-proof": ["verifiedBatch"],
  "public-transcript": ["publicTranscript"],
  "resident-segments": ["latestResidentInbound", "residentSteps"],
  transcript: ["TranscriptStore"],
  "liveness-state": ["normalizedStatus", "toTerminal", "isIdleStatus"],
  "liveness-run": ["RunStallTracker", "formatRunStalled"],
  liveness: ["LivenessDecider", "DEFAULT_LIVENESS_IDLE_DEBOUNCE_MS"],
  "liveness-owner": ["OwnerNudges", "publishNudge"],
  "active-work": ["collectActiveWork", "HostTaskFeed"],
  "task-activity": ["taskActivity"],
  "task-reconciliation": ["createTaskReconciler"],
  "task-dispatch": ["prepareTaskWorkerDispatch", "recordTaskWorkerDispatch", "resolveLaunchTask"],
  "worker-reply": ["prepareWorkerReport", "resolveWorkerReply"],
  "worker-delivery": ["submitWorkerDelivery", "confirmWorkerDelivery"],
  "worker-close": ["settleClosedWorker"],
};
const COLLAB_PHASE_1D_SUBPATHS = ["liveness-ports"];

function reachableFrom(roots: readonly string[]): Set<string> {
  const reachable = new Set(roots);
  for (const file of reachable) {
    for (const target of graph.edges.get(file) ?? []) reachable.add(target);
  }
  return reachable;
}

function sourceFilesForScan(): string[] {
  const files: string[] = [];
  for (const dir of ["packages", "test", "scripts"]) {
    const entries = readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" });
    for (const entry of entries) {
      if (!/\.(?:ts|tsx|mjs|js)$/.test(entry)) continue;
      const file = `${dir}/${entry.replaceAll("\\", "/")}`;
      if (file.includes("/dist/") || file.includes("/node_modules/")) continue;
      files.push(file);
    }
  }
  return files;
}
const REACHABLE_CACHE = new Map<string, Set<string>>();
function reachable(roots: readonly string[]): Set<string> {
  const key = roots.join("\n");
  const cached = REACHABLE_CACHE.get(key);
  if (cached) return cached;
  const result = reachableFrom(roots);
  REACHABLE_CACHE.set(key, result);
  return result;
}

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
    "collab/src/task/records.ts",
    "board/src/entry.ts",
    "board/src/cli/index.ts",
    "board/src/cli/task-binding.ts",
    "board/src/client/board-client.ts",
    "board/src/client/command-board.ts",
    "board/src/client/discovery.ts",
    "board/src/client/health.ts",
    "board/src/client/io.ts",
    "board/src/client/paths.ts",
    "board/src/client/types.ts",
    "board/src/config/handler-catalog.ts",
    "board/src/runner/catalog.ts",
    "board/src/runner/index.ts",
    "board/src/runner/task-ports.ts",
    "board/src/server/assets.ts",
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
  for (const file of ["paths", "file-lock", "task-store-error"]) {
    assert.equal(graph.edges.has(`${BOARD}${STORE_SEGMENT}/${file}.ts`), false);
  }
});

test("Board store directory, package subpaths and repository imports are gone", () => {
  assert.equal(existsSync(join(ROOT, BOARD, STORE_SEGMENT)), false, "Board store directory still exists");
  assert.deepEqual(graph.files.filter(file => file.startsWith(`${BOARD}${STORE_SEGMENT}/`)), []);
  const manifest = JSON.parse(readFileSync(join(ROOT, "packages/board/package.json"), "utf8"));
  const exports: Record<string, unknown> = manifest.exports ?? {};
  const staleExports = Object.keys(exports)
    .filter(key => key === `./${STORE_SEGMENT}` || key.startsWith(`./${STORE_SEGMENT}/`));
  assert.deepEqual(staleExports, [], "@herdr-bots/board still exports retired store subpaths");
  const offenders: string[] = [];
  const specifierPattern = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']([^"']+)["']/g;
  for (const file of sourceFilesForScan()) {
    const source = readFileSync(join(ROOT, file), "utf8");
    for (const match of source.matchAll(specifierPattern)) {
      const specifier = match[1];
      if (specifier === LEGACY_STORE || specifier.startsWith(`${LEGACY_STORE}/`)) {
        offenders.push(`${file}: ${specifier}`);
      }
      if (specifier.startsWith(".") && specifier.split("/").includes(STORE_SEGMENT)) {
        offenders.push(`${file}: ${specifier}`);
      }
    }
  }
  assert.deepEqual(offenders, [], "source or tests still import the retired Board store");
});

test("collab exposes the Phase 1c domain subpaths", () => {
  const missing = Object.keys(COLLAB_ENTRIES)
    .map(name => `@herdr-bots/collab/${name}`)
    .filter(specifier => !graph.entries.has(specifier));
  assert.deepEqual(missing, [], "@herdr-bots/collab is missing Phase 1c subpath exports");
});

test("collab Phase 1c subpaths expose their migrated domain symbols", async () => {
  for (const [name, symbols] of Object.entries(COLLAB_ENTRIES)) {
    const specifier = `@herdr-bots/collab/${name}`;
    if (!graph.entries.has(specifier)) continue;
    const entry = await import(specifier);
    const missing = symbols.filter(symbol => !(symbol in entry));
    assert.deepEqual(missing, [], `${specifier} is missing migrated symbols`);
  }
});

test("collab exposes the Phase 1d subpaths and symbols", async () => {
  for (const name of COLLAB_PHASE_1D_SUBPATHS) {
    assert.ok(graph.entries.has(`@herdr-bots/collab/${name}`), `@herdr-bots/collab is missing subpath export ${name}`);
  }
  for (const [name, symbols] of Object.entries(COLLAB_PHASE_1D_ENTRIES)) {
    const specifier = `@herdr-bots/collab/${name}`;
    assert.ok(graph.entries.has(specifier), `@herdr-bots/collab is missing subpath export ${specifier}`);
    const entry = await import(specifier);
    const missing = symbols.filter(symbol => !(symbol in entry));
    assert.deepEqual(missing, [], `${specifier} is missing migrated symbols`);
  }
});

test("collab adapters and capabilities respect internal domain direction", () => {
  const collab = "packages/collab/src/";
  const forbidden = new Map([
    ["adapters", ["application", "capabilities", "delivery", "execution", "registry", "task"]],
    ["capabilities", ["application", "delivery", "execution", "registry", "task"]],
    ["execution", ["application", "capabilities", "delivery", "registry"]],
    ["task", ["application", "delivery", "execution", "registry"]],
    ["delivery", ["application", "execution", "registry"]],
  ]);
  let applicationToExecution = 0;
  for (const [file, targets] of graph.edges) {
    if (!file.startsWith(collab)) continue;
    const folder = file.slice(collab.length).split("/")[0];
    const blocked = forbidden.get(folder);
    for (const target of targets) {
      assert.doesNotMatch(target, /^packages\/(?:board|board-ui|cli)\//, `${file} must not import ${target}`);
      if (!target.startsWith(collab)) continue;
      const targetFolder = target.slice(collab.length).split("/")[0];
      if (folder === "application" && targetFolder === "execution") applicationToExecution += 1;
      if (blocked) assert.ok(!blocked.includes(targetFolder), `${file} (${folder}) must not import ${target} (${targetFolder})`);
    }
  }
  assert.ok(applicationToExecution > 0, "collab application must be able to reuse execution modules");
});

test("collab scoped capabilities report Task facts only through callbacks", () => {
  const prefix = "packages/collab/src/capabilities/";
  for (const [file, targets] of graph.edges) {
    if (!file.startsWith(prefix)) continue;
    for (const target of targets) {
      assert.doesNotMatch(
        target,
        /^packages\/collab\/src\/(?:task|application|delivery|execution|registry)\//,
        `${file} must not import ${target}`,
      );
    }
  }
});

test("Task transitions, errors and permission checks have no legacy exports", async () => {
  const board = await import("@herdr-bots/board");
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
      assert.doesNotMatch(
        target,
        /^packages\/board\/src\/(?:client|runner|server|lifecycle)\/index\.ts$/,
        `${file} imports ${target}`,
      );
    }
  }
});

test("Board passive client reaches no domain or service layers", () => {
  const roots = graph.files.filter(file => file.startsWith(`${BOARD}client/`));
  assert.ok(roots.length > 0, "Board client sources are missing");
  const reachableFiles = reachable(roots);
  const forbidden = /^packages\/(?:board\/src\/(?:server|tui|lifecycle|runner|workspace|cli|sto(?:re))|collab\/src\/(?:application|task|capabilities|delivery|registry|execution))\//;
  for (const file of reachableFiles) {
    assert.doesNotMatch(file, forbidden, `Board passive client reaches ${file}`);
    for (const specifier of graph.externals.get(file) ?? []) {
      const externalAllowed = specifier === "jsonc-parser" ||
        (specifier.startsWith("node:") && !/^node:http(?:s|2)?$/.test(specifier) && specifier !== "node:sqlite");
      assert.ok(externalAllowed, `Board passive client reaches external dependency ${specifier} via ${file}`);
    }
  }
  const collabReachable = [...reachableFiles].filter(file => file.startsWith("packages/collab/")).sort();
  assert.deepEqual(collabReachable, [
    "packages/collab/src/adapters/io.ts",
    "packages/collab/src/adapters/paths.ts",
  ]);
  const io = "packages/collab/src/adapters/io.ts";
  assert.deepEqual(graph.edges.get(io), ["packages/protocol/src/types.ts"]);
  assert.deepEqual(graph.externals.get(io), ["node:fs"]);
});

test("Board offline task binding stays independent of discovery, server and TUI", () => {
  const offline = `${BOARD}cli/task-binding.ts`;
  assert.ok(graph.edges.has(offline), `missing ${offline}`);
  const reachableFiles = reachable([offline]);
  for (const file of reachableFiles) {
    assert.doesNotMatch(
      file,
      /^packages\/board\/src\/(?:client\/discovery|server\/|tui\/)/,
      `offline task binding reaches ${file}`,
    );
  }
  assert.ok(reachableFiles.has("packages/collab/src/application/binding.ts"));
});

test("Board TUI never reaches server modules directly or transitively", () => {
  const roots = graph.files.filter(file => file.startsWith(`${BOARD}tui/`));
  assert.ok(roots.length > 0, "Board TUI sources are missing");
  for (const file of reachable(roots)) {
    assert.doesNotMatch(file, /^packages\/board\/src\/server\//, `Board TUI reaches ${file}`);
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
