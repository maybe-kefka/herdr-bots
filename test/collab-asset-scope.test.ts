import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import * as fc from "fast-check";
import { ArtifactError } from "@herdr-bots/collab/errors";
import { createTaskAskEntry } from "@herdr-bots/collab/asks";
import { resolveTaskActor } from "@herdr-bots/collab/permissions";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { readTask } from "@herdr-bots/collab/storage";
import { createTaskRecord as makeTask } from "@herdr-bots/collab/tasks";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import { withBoardDatabase } from "./support/board-database.ts";
import { localFixture } from "./support/task-handoff.ts";

function taskIn(home: string, workspace: string, title: string): TaskRecord {
  return makeTask({
    home, title, workspace, cwd: workspace, source: "cli",
    owner: { name: "supervisor", workspace, session: "resident", terminalId: "t1000" },
  });
}

function ownerActor(task: TaskRecord) {
  return resolveTaskActor(task, { hcTerminalId: "t1000" });
}

function writeFile(path: string, content = "# doc\n"): string {
  writeFileSync(path, content);
  return path;
}

test("same artifact name is isolated per scope and updates keep identity and scope", t => {
  const { home, root } = localFixture(t);
  const taskA = taskIn(home, home, "Task A");
  const taskB = taskIn(home, home, "Task B");
  const collab = createCollaboration({ home });
  const scopeA = collab.task(taskA.id, ownerActor(taskA));
  const scopeB = collab.task(taskB.id, ownerActor(taskB));
  const workspace = collab.workspace();
  const fileA = writeFile(join(root, "a.md"));
  const fileB = writeFile(join(root, "b.md"));
  const fileW = writeFile(join(root, "w.md"));

  const addedA = scopeA.artifacts.add({ target: fileA, name: "shared", title: "A one", scope: "review" });
  assert.equal(addedA.created, true);
  assert.match(addedA.artifact.id, /^art-/);
  assert.equal(addedA.artifact.name, "shared");
  assert.deepEqual(addedA.artifact.assetScope, { kind: "task", taskId: taskA.id });
  const addedB = scopeB.artifacts.add({ target: fileB, name: "shared", title: "B one", scope: "other" });
  assert.equal(addedB.created, true);
  assert.notEqual(addedB.artifact.id, addedA.artifact.id);
  assert.deepEqual(addedB.artifact.assetScope, { kind: "task", taskId: taskB.id });
  const addedW = workspace.artifacts.add({ target: fileW, name: "shared", title: "W one" });
  assert.equal(addedW.created, true);
  assert.notEqual(addedW.artifact.id, addedA.artifact.id);
  assert.notEqual(addedW.artifact.id, addedB.artifact.id);
  assert.deepEqual(addedW.artifact.assetScope.kind, "workspace");

  assert.deepEqual(scopeA.artifacts.list().map(item => [item.id, item.name]), [[addedA.artifact.id, "shared"]]);
  assert.deepEqual(scopeB.artifacts.list().map(item => [item.id, item.name]), [[addedB.artifact.id, "shared"]]);
  assert.deepEqual(workspace.artifacts.list().map(item => [item.id, item.name]), [[addedW.artifact.id, "shared"]]);
  assert.throws(() => scopeA.artifacts.read(addedB.artifact.id), { name: "ArtifactError", statusCode: 404 });
  assert.throws(() => scopeB.artifacts.read(addedW.artifact.id), { name: "ArtifactError", statusCode: 404 });

  const updatedA = scopeA.artifacts.add({ target: fileA, name: "shared", title: "A two" });
  assert.equal(updatedA.created, false);
  assert.equal(updatedA.updated, true);
  assert.equal(updatedA.artifact.id, addedA.artifact.id);
  assert.equal(updatedA.artifact.createdAt, addedA.artifact.createdAt);
  assert.equal(updatedA.artifact.readToken, addedA.artifact.readToken);
  assert.equal(updatedA.artifact.title, "A two");
  assert.equal(updatedA.artifact.scope, "review");
  assert.deepEqual(updatedA.artifact.assetScope, { kind: "task", taskId: taskA.id });
  assert.deepEqual(scopeA.artifacts.list().map(item => item.id), [addedA.artifact.id]);
  assert.deepEqual(scopeB.artifacts.list().map(item => item.id), [addedB.artifact.id]);
});

test("migrated id==name artifacts update by name while keeping their original id", t => {
  const { home } = localFixture(t);
  const collab = createCollaboration({ home });
  const workspaceId = collab.workspace().scope.workspaceId;
  const now = "2026-01-01T00:00:00.000Z";
  withBoardDatabase(home, db => {
    db.prepare(`INSERT INTO artifacts(id,scope_kind,scope_id,name,title,scope,kind,source_type,source,entry,
        read_token,home,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "legacy", "workspace", workspaceId, "legacy", "Legacy", "review", "url", "url",
      "https://example.org/legacy", null, null, home, now, now,
    );
  });
  const updated = collab.workspace().artifacts.add({
    target: "https://example.org/updated", name: "legacy", title: "Updated",
  });
  assert.equal(updated.created, false);
  assert.equal(updated.updated, true);
  assert.equal(updated.artifact.id, "legacy");
  assert.equal(updated.artifact.name, "legacy");
  assert.equal(updated.artifact.createdAt, now);
  assert.equal(updated.artifact.title, "Updated");
});

test("task links enforce visibility, keep references separate and deletion blocks until unlinked", t => {
  const { home, root } = localFixture(t);
  const taskA = taskIn(home, home, "Task A");
  const taskB = taskIn(home, home, "Task B");
  const collab = createCollaboration({ home });
  const scopeA = collab.task(taskA.id, ownerActor(taskA));
  const scopeB = collab.task(taskB.id, ownerActor(taskB));
  const workspace = collab.workspace();
  const wsFile = writeFile(join(root, "ws.md"));
  const aFile = writeFile(join(root, "a.md"));
  const bFile = writeFile(join(root, "b.md"));
  const tempFile = writeFile(join(root, "temp.md"));
  const wsArtifact = workspace.artifacts.add({ target: wsFile, name: "ws-doc" }).artifact;
  const aArtifact = scopeA.artifacts.add({ target: aFile, name: "a-doc" }).artifact;
  const bArtifact = scopeB.artifacts.add({ target: bFile, name: "b-doc" }).artifact;

  assert.equal(scopeA.artifacts.link(wsArtifact.id).id, wsArtifact.id);
  assert.equal(scopeA.artifacts.link(aArtifact.id).id, aArtifact.id);
  assert.deepEqual(scopeA.artifacts.linked().sort(), [aArtifact.id, wsArtifact.id].sort());
  assert.throws(() => scopeA.artifacts.link(bArtifact.id), { name: "TaskStoreError", statusCode: 403 });
  assert.throws(() => scopeB.artifacts.link(aArtifact.id), { name: "TaskStoreError", statusCode: 403 });

  assert.deepEqual(scopeA.artifacts.references(wsArtifact.id), { tasks: 1, asks: 0, total: 1 });
  assert.throws(() => workspace.artifacts.remove(wsArtifact.id), (error: unknown) => {
    assert.ok(error instanceof ArtifactError);
    assert.equal(error.statusCode, 409);
    assert.equal(error.code, "artifact_referenced");
    assert.deepEqual(error.references, { tasks: 1, asks: 0, total: 1 });
    return true;
  });
  assert.equal(workspace.artifacts.read(wsArtifact.id).id, wsArtifact.id, "blocked delete keeps metadata");

  const taskAsk = scopeA.asks.create({
    title: "Review artifacts", artifacts: [wsArtifact.id, aArtifact.id], replyTo: "t1000",
  });
  assert.deepEqual(taskAsk.item.artifacts, [wsArtifact.id, aArtifact.id]);
  assert.deepEqual(scopeA.asks.list().map(item => item.id), [taskAsk.item.id]);
  assert.throws(() => scopeB.asks.create({ title: "Leak", artifacts: [aArtifact.id] }), {
    name: "TaskStoreError", statusCode: 403,
  });
  const taskBRead = readTask(home, taskB.id);
  assert.throws(() => createTaskAskEntry({ home }, {
    taskId: taskB.id, title: "Leak CLI", artifacts: [aArtifact.id], actor: ownerActor(taskBRead),
  }), { name: "TaskStoreError", statusCode: 403 });
  assert.equal(scopeB.asks.list().length, 0);

  assert.throws(() => workspace.asks.create({ title: "Wrong scope", artifacts: [aArtifact.id] }), {
    name: "TaskStoreError", statusCode: 403,
  });
  const workspaceAsk = workspace.asks.create({ title: "Workspace review", artifacts: [wsArtifact.id], replyTo: "t-ws" });
  assert.deepEqual(workspaceAsk.artifacts, [wsArtifact.id]);
  assert.deepEqual(workspaceAsk.assetScope, { kind: "workspace", workspaceId: workspace.scope.workspaceId });
  assert.equal("taskId" in workspaceAsk, false);

  assert.deepEqual(workspace.artifacts.references(wsArtifact.id), { tasks: 1, asks: 2, total: 3 });
  assert.throws(() => workspace.artifacts.remove(wsArtifact.id), (error: unknown) => {
    assert.ok(error instanceof ArtifactError);
    assert.equal(error.statusCode, 409);
    assert.deepEqual(error.references, { tasks: 1, asks: 2, total: 3 });
    return true;
  });
  scopeA.artifacts.unlink(wsArtifact.id);
  assert.deepEqual(workspace.artifacts.references(wsArtifact.id), { tasks: 0, asks: 2, total: 2 });
  assert.throws(() => workspace.artifacts.remove(wsArtifact.id), { name: "ArtifactError", statusCode: 409 });

  withBoardDatabase(home, db => {
    const askRefs = db.prepare("SELECT artifact_id FROM ask_artifacts WHERE ask_id=? ORDER BY artifact_id").all(taskAsk.item.id)
      .map(row => String((row as Record<string, unknown>).artifact_id));
    assert.deepEqual(askRefs, [aArtifact.id, wsArtifact.id].sort());
  });

  const tempArtifact = scopeA.artifacts.add({ target: tempFile, name: "temp-doc" }).artifact;
  scopeA.artifacts.link(tempArtifact.id);
  assert.deepEqual(scopeA.artifacts.references(tempArtifact.id), { tasks: 1, asks: 0, total: 1 });
  assert.throws(() => scopeA.artifacts.remove(tempArtifact.id), { name: "ArtifactError", statusCode: 409 });
  scopeA.artifacts.unlink(tempArtifact.id);
  assert.deepEqual(scopeA.artifacts.references(tempArtifact.id), { tasks: 0, asks: 0, total: 0 });
  scopeA.artifacts.remove(tempArtifact.id);
  assert.equal(existsSync(tempFile), true, "removing metadata keeps source files");
  assert.throws(() => scopeA.artifacts.read(tempArtifact.id), { name: "ArtifactError", statusCode: 404 });
});

test("workspace asks are independent of task asks and keep display scope labels", t => {
  const { home } = localFixture(t);
  const task = taskIn(home, home, "Task A");
  const collab = createCollaboration({ home });
  const workspace = collab.workspace();
  const scope = collab.task(task.id, ownerActor(task));
  const before = readTask(home, task.id);

  const workspaceAsk = workspace.asks.create({ title: "Workspace question", scope: "review", replyTo: "t-reply" });
  assert.deepEqual(workspaceAsk.assetScope, { kind: "workspace", workspaceId: workspace.scope.workspaceId });
  assert.equal("taskId" in workspaceAsk, false);
  assert.equal(workspaceAsk.scope, "review");
  assert.equal(workspaceAsk.replyTo, "t-reply");
  const unchanged = readTask(home, task.id);
  assert.equal(unchanged.revision, before.revision);
  assert.equal(unchanged.status, "working");
  assert.equal(unchanged.timeline.some(event => event.kind === "ask"), false);

  const taskAsk = scope.asks.create({ title: "Task question", scope: "task-review", replyTo: "t1000" });
  assert.deepEqual(taskAsk.item.assetScope, { kind: "task", taskId: task.id });
  assert.equal(taskAsk.item.taskId, task.id);
  assert.equal(taskAsk.item.scope, "task-review");
  assert.equal(taskAsk.task.status, "waiting");
  assert.equal(taskAsk.task.timeline.filter(event => event.kind === "ask").length, 1);
  assert.ok(taskAsk.task.revision > before.revision);
  assert.deepEqual(scope.asks.list().map(item => item.id), [taskAsk.item.id]);
  assert.deepEqual(workspace.asks.list().map(item => item.id), [workspaceAsk.id]);
  assert.throws(() => workspace.asks.read(taskAsk.item.id), { name: "TaskStoreError", statusCode: 404 });
  assert.throws(() => scope.asks.read(workspaceAsk.id), { name: "TaskStoreError", statusCode: 404 });

  const answered = workspace.asks.answer(workspaceAsk.id, {}, { noSend: true });
  assert.equal(answered.item.status, "answered");
  assert.equal(answered.task, null);
  assert.equal(readTask(home, task.id).revision, taskAsk.task.revision);
});

function isolatedHome() {
  const root = mkdtempSync(join(tmpdir(), "hb-asset-prop-"));
  const home = join(root, "home");
  const tasks = ["task-a", "task-b"].map(id => makeTask({
    home, id, title: id, workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  }));
  const files = Array.from({ length: 4 }, (_, index) => writeFile(join(root, `f${index + 1}.md`)));
  return { root, home, tasks, files };
}

test("property: scoped artifact names stay unique and cross-scope ids never collide", async () => {
  const operation = fc.record({
    scope: fc.constantFrom("a", "b", "w"),
    name: fc.constantFrom("alpha", "beta", "shared"),
    target: fc.integer({ min: 0, max: 3 }),
    title: fc.integer({ min: 0, max: 99 }),
  });
  await fc.assert(fc.property(fc.array(operation, { minLength: 1, maxLength: 10 }), operations => {
    const { root, home, tasks, files } = isolatedHome();
    try {
      const collab = createCollaboration({ home });
      const scopes = {
        a: collab.task(tasks[0].id, ownerActor(tasks[0])),
        b: collab.task(tasks[1].id, ownerActor(tasks[1])),
        w: collab.workspace(),
      };
      const expected = new Map<string, { id: string; scope: string; name: string }>();
      for (const operation of operations) {
        const capability = scopes[operation.scope as keyof typeof scopes];
        const result = capability.artifacts.add({
          target: files[operation.target], name: operation.name, title: `title-${operation.title}`,
        });
        const key = `${operation.scope}:${operation.name}`;
        const existing = expected.get(key);
        if (existing) {
          if (result.created || !result.updated || result.artifact.id !== existing.id) return false;
        } else {
          if (!result.created || result.updated || !/^art-/.test(result.artifact.id)) return false;
          expected.set(key, { id: result.artifact.id, scope: operation.scope, name: operation.name });
        }
        for (const [scopeKey, scope] of Object.entries(scopes)) {
          const names = scope.artifacts.list().map(item => item.name).sort();
          const wanted = [...expected.values()].filter(entry => entry.scope === scopeKey).map(entry => entry.name).sort();
          if (JSON.stringify(names) !== JSON.stringify(wanted)) return false;
        }
        for (const entry of expected.values()) {
          const capability = scopes[entry.scope as keyof typeof scopes];
          const artifact = capability.artifacts.read(entry.id);
          if (artifact.name !== entry.name) return false;
          if (artifact.assetScope.kind === "task" && artifact.assetScope.taskId !== tasks[entry.scope === "a" ? 0 : 1].id) return false;
          for (const [otherKey, other] of expected) {
            if (other.scope === entry.scope && other.name === entry.name) continue;
            if (other.scope !== entry.scope && other.name === entry.name && other.id === entry.id) return false;
            if (otherKey !== entry.scope + ":" + entry.name && other.scope !== entry.scope && other.id === entry.id) return false;
          }
        }
      }
      return true;
    } finally { rmSync(root, { recursive: true, force: true }); }
  }), { seed: 20260202, numRuns: 8 });
});

test("property: task link reference counts track visibility and block deletion", async () => {
  const linkOperation = fc.record({
    task: fc.constantFrom("a", "b"),
    action: fc.constantFrom("link", "unlink"),
    artifact: fc.constantFrom("own", "workspace"),
  });
  await fc.assert(fc.property(fc.array(linkOperation, { minLength: 0, maxLength: 12 }), operations => {
    const { root, home, tasks, files } = isolatedHome();
    try {
      const collab = createCollaboration({ home });
      const workspace = collab.workspace();
      const scopeA = collab.task(tasks[0].id, ownerActor(tasks[0]));
      const scopeB = collab.task(tasks[1].id, ownerActor(tasks[1]));
      const scopes = { a: scopeA, b: scopeB };
      const workspaceArtifact = workspace.artifacts.add({ target: files[0], name: "ws" }).artifact;
      const ownArtifacts = {
        a: scopeA.artifacts.add({ target: files[1], name: "own-a" }).artifact,
        b: scopeB.artifacts.add({ target: files[2], name: "own-b" }).artifact,
      };
      const expected: Record<"a" | "b", string[]> = { a: [], b: [] };
      for (const operation of operations) {
        const taskKey = operation.task as "a" | "b";
        const artifact = operation.artifact === "workspace" ? workspaceArtifact : ownArtifacts[taskKey];
        const capability = scopes[taskKey];
        if (operation.action === "link") {
          capability.artifacts.link(artifact.id);
          if (!expected[taskKey].includes(artifact.id)) expected[taskKey].push(artifact.id);
        } else {
          capability.artifacts.unlink(artifact.id);
          expected[taskKey] = expected[taskKey].filter(id => id !== artifact.id);
        }
        for (const key of ["a", "b"] as const) {
          const linked = scopes[key].artifacts.linked().sort();
          if (JSON.stringify(linked) !== JSON.stringify([...expected[key]].sort())) return false;
        }
        const linkedWorkspace = ["a", "b"].filter(key => expected[key as "a" | "b"].includes(workspaceArtifact.id)).length;
        const refs = workspace.artifacts.references(workspaceArtifact.id);
        if (refs.tasks !== linkedWorkspace || refs.asks !== 0 || refs.total !== linkedWorkspace) return false;
      }
      const linkedCount = ["a", "b"].filter(key => expected[key as "a" | "b"].includes(workspaceArtifact.id)).length;
      if (linkedCount > 0) {
        try { workspace.artifacts.remove(workspaceArtifact.id); return false; }
        catch (error) {
          if (!(error instanceof ArtifactError) || error.statusCode !== 409 || error.references?.tasks !== linkedCount) return false;
        }
      } else {
        workspace.artifacts.remove(workspaceArtifact.id);
        try { workspace.artifacts.read(workspaceArtifact.id); return false; } catch (error) {
          if (!(error instanceof ArtifactError) || error.statusCode !== 404) return false;
        }
      }
      for (const key of ["a", "b"] as const) {
        const artifact = ownArtifacts[key];
        if (expected[key].includes(artifact.id)) {
          try { scopes[key].artifacts.remove(artifact.id); return false; }
          catch (error) {
            if (!(error instanceof ArtifactError) || error.statusCode !== 409) return false;
          }
        } else {
          scopes[key].artifacts.remove(artifact.id);
        }
      }
      return true;
    } finally { rmSync(root, { recursive: true, force: true }); }
  }), { seed: 20260203, numRuns: 8 });
});
