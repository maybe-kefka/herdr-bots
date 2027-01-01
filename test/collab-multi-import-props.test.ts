import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import * as fc from "fast-check";
import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import { addArtifact, listArtifacts } from "@herdr-bots/collab/artifacts";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { listBoardItems } from "@herdr-bots/collab/asks";
import { listTasks } from "@herdr-bots/collab/storage";
import { boardPaths } from "@herdr-bots/collab/paths";
import { executeBoardImport, previewBoardImport, BoardImportBlockedError } from "@herdr-bots/collab/maintenance";
import { initHome, removeAttachment, seedBasicSource, workspaceIdAt } from "./support/collab-multi-import-kit.ts";
import { withTempRoot } from "./support/temp-root.ts";
import { snapshotTree } from "./support/tree-snapshot.ts";

function createTask(home: string, id: string, title: string, workspace: string): void {
  createTaskRecord({
    home, id, title, workspace, cwd: workspace, source: "cli",
    owner: { name: "supervisor", workspace, session: "resident", terminalId: "t1000" },
  });
}

interface Built {
  readonly target: string;
  readonly sources: string[];
  readonly blocked: boolean;
  readonly expectedTasks: number;
}

function buildScenario(root: string, scenario: Scenario): Built {
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const a = join(root, "a"), b = join(root, "b");
  const slug = scenario.slug;
  if (scenario.variant === 0) {
    seedBasicSource(a, { prefix: `a${slug}` });
    const sources = [a];
    if (scenario.includeSecond) {
      seedBasicSource(b, { prefix: `b${slug}` });
      sources.push(b);
    }
    return { target, sources, blocked: false, expectedTasks: sources.length };
  }
  if (scenario.variant === 1) {
    const common = join(root, "common");
    mkdirSync(common, { recursive: true });
    for (const [home, label] of [[a, "a"], [b, "b"]] as const) {
      initHome(home);
      new WorkspaceRegistry(home).register(common);
      addArtifact({
        home, name: `shared${label}`, target: `https://example.org/${label}`,
        assetScope: { kind: "workspace", workspaceId: workspaceIdAt(home, common) },
      });
    }
    // Force the same artifact name by copying one row's name in source b via SQL.
    const db = new DatabaseSync(boardPaths(b).database);
    try { db.prepare("UPDATE artifacts SET name=?").run(`shareda`); } finally { db.close(); }
    return { target, sources: [a, b], blocked: true, expectedTasks: 0 };
  }
  if (scenario.variant === 2) {
    initHome(a);
    initHome(b);
    const id = `task-${slug}`;
    createTask(a, id, "Source A", a);
    createTask(b, id, "Source B", b);
    return { target, sources: [a, b], blocked: true, expectedTasks: 0 };
  }
  if (scenario.variant === 3) {
    const source = seedBasicSource(a, { prefix: `a${slug}` });
    removeAttachment(source.home, source.task.id, "att1-brief.txt");
    return { target, sources: [a], blocked: true, expectedTasks: 0 };
  }
  initHome(target);
  const id = `task-${slug}`;
  createTask(target, id, "Target task", target);
  initHome(a);
  createTask(a, id, "Source task", a);
  return { target, sources: [a], blocked: true, expectedTasks: 0 };
}

interface Scenario {
  readonly slug: string;
  readonly variant: number;
  readonly includeSecond: boolean;
}

test("property (seed 42): blocked imports never write while clean imports are unions and idempotent", () => {
  fc.assert(fc.property(
    fc.record({
      slug: fc.stringMatching(/^[a-z0-9]{1,6}$/),
      variant: fc.integer({ min: 0, max: 4 }),
      includeSecond: fc.boolean(),
    }),
    // fast-check has no TestContext; withTempRoot removes the root after each run.
    scenario => withTempRoot("hb-multi-prop-", root => {
      const built = buildScenario(root, scenario);
      const targetBefore = snapshotTree(built.target);
      const sourceBefore = built.sources.map(source => snapshotTree(source));
      const preview = previewBoardImport(built.target, { importFrom: built.sources });
      assert.equal(preview.blocked, built.blocked, `blocked mismatch: ${JSON.stringify(preview.conflicts)}`);
      if (built.blocked) {
        assert.ok(preview.conflicts.length > 0);
        assert.throws(() => executeBoardImport(built.target, { importFrom: built.sources }), BoardImportBlockedError);
        assert.deepEqual(snapshotTree(built.target), targetBefore);
        built.sources.forEach((source, index) => assert.deepEqual(snapshotTree(source), sourceBefore[index]));
        return;
      }
      assert.deepEqual(preview.conflicts, []);
      const report = executeBoardImport(built.target, { importFrom: built.sources, fingerprint: preview.fingerprint });
      assert.equal(report.imported, preview.planned.inserted);
      assert.equal(report.archived, built.sources.length);
      assert.equal(listTasks(built.target).length, built.expectedTasks);
      assert.equal(listBoardItems(built.target).length, built.expectedTasks * 2);
      assert.equal(listArtifacts(built.target).length, built.expectedTasks * 2);
      const db = new DatabaseSync(boardPaths(built.target).database, { readOnly: true });
      try {
        assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
        assert.equal(db.prepare("PRAGMA integrity_check").get()?.integrity_check, "ok");
      } finally { db.close(); }
      const rerun = executeBoardImport(built.target, { importFrom: built.sources });
      assert.equal(rerun.imported, 0);
      assert.equal(rerun.archived, 0);
      assert.equal(rerun.resumed, true);
      assert.equal(listTasks(built.target).length, built.expectedTasks);
    }),
  ), { seed: 42, numRuns: 12 });
});
