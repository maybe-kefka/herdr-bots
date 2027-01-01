import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import * as fc from "fast-check";
import { migrateBoard } from "@herdr-bots/collab/maintenance";
import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { addArtifact, readArtifact } from "@herdr-bots/collab/artifacts";
import { createBoardItem, readBoardItem } from "@herdr-bots/collab/asks";
import { readTask } from "@herdr-bots/collab/storage";
import { boardItemFile, boardPaths, boardTaskFile } from "@herdr-bots/collab/paths";
import { temporaryRoot } from "./support/board-server.ts";
import { createLegacyDatabase, withBoardDatabase } from "./support/board-database.ts";

const NOW = "2026-01-01T00:00:00.000Z";

function put(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value));
}

function workspaceFixture(t: TestContext) {
  const root = temporaryRoot(t, "hb-v3-fixes-");
  const home = join(root, "home");
  const second = join(root, "second");
  mkdirSync(home, { recursive: true });
  mkdirSync(second, { recursive: true });
  withBoardDatabase(home, () => {});
  return { root, home, second };
}

function legacyItem(second: string, id: string) {
  return {
    id, home: second, title: id, summary: "", scope: null, replyTo: "t1000",
    bot: "supervisor", team: null, role: null, runId: null, status: "open",
    fields: [], files: [], createdAt: NOW, delivery: { status: "pending", target: "t1000", attempts: 0 },
  };
}

function legacyArtifact(home: string, second: string, id: string) {
  return {
    id, name: null, title: id, scope: null, kind: "file", sourceType: "local",
    source: join(home, "doc.txt"), entry: null, readToken: `tok-${id}`, home: second,
    createdAt: NOW, updatedAt: NOW,
  };
}

test("legacy workspaces.json entries stay registered after earlier item and artifact imports", t => {
  const { home, second } = workspaceFixture(t);
  const { itemsDir, artifactsDir } = boardPaths(home);
  put(join(itemsDir, "q-1.json"), legacyItem(second, "q-1"));
  put(join(artifactsDir, "art-doc.json"), legacyArtifact(home, second, "art-doc"));
  put(boardPaths(home).workspacesFile, { workspaces: [home, second], defaultWorkspace: second });
  assert.deepEqual(migrateBoard(home, true).conflicts, []);
  assert.deepEqual(migrateBoard(home).conflicts, []);
  withBoardDatabase(home, db => {
    const row = db.prepare("SELECT id,registered FROM workspaces WHERE canonical_path=?").get(second);
    const registry = db.prepare("SELECT default_id FROM registry").get();
    assert.equal(row?.registered, 1);
    assert.equal(registry?.default_id, row?.id);
  });
  const snapshot = new WorkspaceRegistry(home).snapshot();
  assert.deepEqual(snapshot.workspaces, [home, second]);
  assert.equal(snapshot.defaultWorkspace, second);
  assert.equal(snapshot.defaultWorkspaceError, null);
  assert.equal(readBoardItem(home, "q-1").assetScope.kind, "workspace");
  assert.equal(readArtifact(home, "art-doc").assetScope.kind, "workspace");
});

test("v2-to-v3 missing default directory falls back to host and keeps the diagnostic error", t => {
  const root = temporaryRoot(t, "hb-v3-fixes-");
  const home = join(root, "home");
  const missing = join(root, "gone-workspace");
  createLegacyDatabase(home, 2, db => {
    db.prepare("INSERT INTO workspaces(id,data) VALUES ('registry',?)")
      .run(JSON.stringify({ workspaces: [home, missing], defaultWorkspace: missing }));
  });
  const dry = migrateBoard(home, true);
  assert.deepEqual(dry.conflicts, []);
  migrateBoard(home);
  withBoardDatabase(home, db => {
    const missingRow = db.prepare("SELECT id,registered FROM workspaces WHERE canonical_path=?").get(missing);
    assert.equal(missingRow?.registered, 0);
    const registry = db.prepare("SELECT default_id,default_missing_path FROM registry").get();
    assert.equal(registry?.default_id, null);
    assert.equal(registry?.default_missing_path, missing);
    assert.notEqual(registry?.default_id, missingRow?.id);
  });
  const snapshot = new WorkspaceRegistry(home).snapshot();
  assert.deepEqual(snapshot.workspaces, [home]);
  assert.equal(snapshot.defaultWorkspace, home);
  assert.equal(snapshot.defaultWorkspaceSource, "host");
  assert.equal(snapshot.defaultWorkspaceError, `Default workspace directory not found: ${missing}`);
  assert.equal(migrateBoard(home).imported, 0);
  assert.equal(new WorkspaceRegistry(home).snapshot().defaultWorkspaceError,
    `Default workspace directory not found: ${missing}`);
});

test("legacy registry rows pointing at unregistered defaults remain diagnosable", t => {
  const { root, home } = workspaceFixture(t);
  const missing = join(root, "old-missing");
  migrateBoard(home);
  withBoardDatabase(home, db => {
    db.prepare("INSERT INTO workspaces(id,canonical_path,registered,created_at,updated_at) VALUES (?,?,0,?,?)")
      .run("ws-old-missing", missing, NOW, NOW);
    db.prepare("UPDATE registry SET default_id=?, default_missing_path=NULL").run("ws-old-missing");
  });
  const snapshot = new WorkspaceRegistry(home).snapshot();
  assert.equal(snapshot.defaultWorkspace, home);
  assert.equal(snapshot.defaultWorkspaceError, `Default workspace directory not found: ${missing}`);
});

test("DB row versus legacy JSON content conflicts are reported and block with zero writes", t => {
  const { home } = workspaceFixture(t);
  const paths = boardPaths(home);
  const task = createTaskRecord({
    home, title: "DB task", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
  const artifact = addArtifact({ home, name: "doc", target: "https://example.org/doc" }).artifact;
  const ask = createBoardItem({ home, title: "DB ask" });
  const taskFile = boardTaskFile(home, task.id);
  const artifactFile = join(paths.artifactsDir, `${artifact.id}.json`);
  const itemFile = boardItemFile(home, ask.id);
  put(taskFile, { ...task, title: "Legacy task" });
  put(artifactFile, { ...artifact, title: "Legacy doc" });
  put(itemFile, { ...ask, title: "Legacy ask" });
  const legacyBytes = [taskFile, artifactFile, itemFile].map(path => readFileSync(path));
  const dry = migrateBoard(home, true);
  const conflicts = dry.conflicts.filter(conflict => conflict.kind === "content_mismatch");
  assert.deepEqual(conflicts.map(conflict => conflict.id).sort(), [artifact.id, ask.id, task.id].sort());
  const dbBytes = readFileSync(paths.database);
  assert.throws(() => migrateBoard(home), /blocked by 3 conflict/);
  assert.deepEqual(readFileSync(paths.database), dbBytes);
  assert.deepEqual([taskFile, artifactFile, itemFile].map(path => readFileSync(path)), legacyBytes);
  assert.equal(readTask(home, task.id).title, "DB task");
  assert.equal(readArtifact(home, artifact.id).title, artifact.title);
  assert.equal(readBoardItem(home, ask.id).title, "DB ask");
});

test("property: legacy workspaces.json entries stay registered regardless of file order", () => {
  fc.assert(fc.property(
    fc.tuple(fc.array(fc.stringMatching(/^[a-z]{1,4}$/), { minLength: 1, maxLength: 3 }), fc.nat(100)),
    ([names, pick]) => {
      const root = mkdtempSync(join(tmpdir(), "hb-v3-ws-prop-"));
      try {
        const home = join(root, "home");
        mkdirSync(home, { recursive: true });
        withBoardDatabase(home, () => {});
        const dirs = [...new Set(names)].map(name => join(root, `ws-${name}-${pick}`));
        for (const dir of dirs) mkdirSync(dir, { recursive: true });
        const { itemsDir, artifactsDir } = boardPaths(home);
        dirs.forEach((dir, index) => {
          put(join(itemsDir, `q-${index}.json`), legacyItem(dir, `q-${index}`));
          put(join(artifactsDir, `art-${index}.json`), legacyArtifact(home, dir, `art-${index}`));
        });
        const defaultWorkspace = dirs[pick % dirs.length];
        put(boardPaths(home).workspacesFile, { workspaces: [home, ...dirs], defaultWorkspace });
        if (migrateBoard(home).conflicts.length > 0) return false;
        const snapshot = new WorkspaceRegistry(home).snapshot();
        if (snapshot.defaultWorkspace !== defaultWorkspace || snapshot.defaultWorkspaceError !== null) return false;
        for (const dir of dirs) {
          if (!snapshot.workspaces.includes(dir)) return false;
          let registered = 0;
          withBoardDatabase(home, db => {
            const row = db.prepare("SELECT registered FROM workspaces WHERE canonical_path=?").get(dir);
            registered = Number(row?.registered);
          });
          if (registered !== 1) return false;
        }
        return true;
      } finally { rmSync(root, { recursive: true, force: true }); }
    },
  ), { seed: 43, numRuns: 6 });
});
