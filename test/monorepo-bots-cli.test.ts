import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { build } from "esbuild";
import ts from "typescript";

const root = join(import.meta.dirname, "..");

function consumer(t: TestContext, name: string) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), `${name}-consumer-`)));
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
  const specifier = `@herdr-bots/${name}`;
  copyDependency(specifier);
  const library = join(modules, specifier);
  const pkg = JSON.parse(readFileSync(join(library, "package.json"), "utf8"));
  assert.equal(pkg.private, true);
  assert.equal(pkg.type, "module");
  const entries = Object.keys(pkg.exports).map(key => {
    const entry = pkg.name + key.slice(1);
    const { resolvedModule } = ts.resolveModuleName(entry, join(cwd, "consumer.mts"),
      { moduleResolution: ts.ModuleResolutionKind.NodeNext }, ts.sys, undefined, undefined, ts.ModuleKind.ESNext);
    assert.equal(resolvedModule?.extension, ts.Extension.Dts, `missing declaration for ${entry}`);
    assert.equal(realpathSync(resolvedModule.resolvedFileName), join(library, pkg.exports[key].types));
    return entry;
  });
  const run = (...args: string[]) => execFileSync(process.execPath, ["--no-global-search-paths", ...args],
    { cwd, timeout: 10_000, encoding: "utf8" });
  return { cwd, library, pkg, entries, run };
}

test("an external ESM consumer can preview a launch and read a session using only the library dependencies", t => {
  const { cwd, pkg, entries, run } = consumer(t, "bots");
  assert.ok(pkg.dependencies["@herdr-bots/hc"]);
  assert.ok(pkg.dependencies["jsonc-parser"]);
  cpSync(join(import.meta.dirname, "monorepo-bots-cli-consumer.mjs"), join(cwd, "consumer.mjs"));
  run("consumer.mjs", ...entries);
});

test("a standalone collab installation selects deliveries with only declared dependencies", t => {
  const { entries, run } = consumer(t, "collab");
  run("--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { selectDeliveryBatch } from "@herdr-bots/collab/delivery";
    for (const entry of process.argv.slice(1)) {
      const api = await import(entry);
      for (const name of ["withDatabase", "boardTransaction", "tryBoardTransaction", "readRecord", "writeRecord", "records"]) {
        assert.ok(!(name in api), entry + " exposes " + name);
      }
    }
    await assert.rejects(import("@herdr-bots/collab/dist/adapters/sqlite/connection.js"), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
    await assert.rejects(import("@herdr-bots/board"), { code: "ERR_MODULE_NOT_FOUND" });
    await assert.rejects(import("@herdr-bots/collab/dist/delivery/batch.js"), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
    const current = { id: "a", title: "Alpha", ownerEpoch: 1, target: "t1", status: "working", active: true, pending: true };
    assert.deepEqual(selectDeliveryBatch([{
      id: "d1", target: "t1", taskId: "a", ownerEpoch: 1, eventId: "e1", current,
      status: "queued", kind: "RESULT", message: "done",
    }]), { kind: "send", count: 1, message: "done" });
  `, ...entries);
});

test("a standalone collab installation resolves v2 storage and attachment paths independently of Board services", t => {
  const { run } = consumer(t, "collab");
  run("--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { join } from "node:path";
    import { boardItemDeliveryLock, boardItemFile, boardPaths, boardTaskFile, boardTaskFilesDir } from "@herdr-bots/collab/paths";
    const dir = join(process.cwd(), ".herdr-bots", "runtime", "board");
    assert.deepEqual(boardPaths("."), {
      dir, database: join(dir, "board.db"), itemsDir: join(dir, "items"), artifactsDir: join(dir, "artifacts"),
      tasksDir: join(dir, "tasks"), workspacesFile: join(dir, "workspaces.json"),
    });
    assert.equal(boardTaskFile(".", "a.1"), join(dir, "tasks", "a.1", "task.json"));
    assert.equal(boardTaskFilesDir(".", "a.1"), join(dir, "tasks", "a.1", "files"));
    assert.equal(boardItemDeliveryLock(".", "a-1"), join(dir, "items", "a-1.deliver.lock"));
    assert.throws(() => boardTaskFilesDir(".", "../other"), /Invalid task id/);
    assert.throws(() => boardItemFile(".", "a.1"), /Invalid board item id/);
  `);
});

test("a standalone collab consumer can hand off a waiting task and enforce the new term", t => {
  const { run } = consumer(t, "collab");
  run("--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { TaskStoreError } from "@herdr-bots/collab/errors";
    import { commitTask, insertTask, readTask } from "@herdr-bots/collab/storage";
    import { checkTaskPermission, resolveTaskActor } from "@herdr-bots/collab/permissions";
    import { createTask, finishTask, openTaskAsk, planHandoffTaskRecord } from "@herdr-bots/collab/tasks";
    import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
    const owner = { name: "router", session: "per-task", workspace: process.cwd(), terminalId: "t1" };
    const input = { owner, workspace: owner.workspace, cwd: owner.workspace, title: "Review", source: "cli" };
    const task = insertTask(input.workspace, openTaskAsk(createTask(input), "q1"));
    const target = { ...owner, name: "reviewer", terminalId: "t2" };
    const next = commitTask(input.workspace, task, current =>
      validateTaskRecord(planHandoffTaskRecord({ task: current, target, cwd: input.cwd })));
    assert.throws(() => commitTask(input.workspace, task, current => finishTask(current, { actorName: owner.name })),
      error => error instanceof TaskStoreError && error.code === "stale_owner");
    assert.deepEqual(readTask(input.workspace, task.id), next);
    assert.equal(task.status, "waiting");
    assert.equal(next.status, "working");
    assert.equal(next.ownerEpoch, 2);
    const previous = resolveTaskActor(next, { hcTerminalId: "t1" });
    assert.equal(checkTaskPermission(next, previous, "done").code, "forbidden");
    const done = finishTask(next, { actorName: target.name });
    assert.throws(() => openTaskAsk(done, "q2"), error =>
      error instanceof TaskStoreError && error.statusCode === 409 && error.code === "done");
  `);
});

test("an external CLI installation runs with only declared runtime dependencies", t => {
  const { library: cli, pkg, run } = consumer(t, "cli");
  assert.equal(run("--input-type=module", "-e",
    'import { createBotsProgram } from "@herdr-bots/cli"; console.log(createBotsProgram().name())').trim(), "bots");
  const entry = join(cli, "dist/entry.js");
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
