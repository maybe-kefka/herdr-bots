import assert from "node:assert/strict";
import test from "node:test";
import * as protocol from "@herdr-bots/protocol";
import { isTaskId, TaskValidationError } from "@herdr-bots/protocol/tasks";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { answersFromPairs, parseFieldSpec } from "@herdr-bots/protocol/fields";
import { BOARD_CAPABILITY_SCOPED_ASSETS, BOARD_PROTOCOL_MAJOR, isAssetScope } from "@herdr-bots/protocol/asset-scope";
import { isArtifactView } from "@herdr-bots/protocol";
import { isCommandItem } from "@herdr-bots/collab/assets";

test("protocol root and task subpaths share the same validation error", () => {
  const invalid = { id: "bad/id" };
  assert.throws(() => protocol.validateTaskRecord(invalid), TaskValidationError);
  assert.throws(() => validateTaskRecord(invalid), protocol.TaskValidationError);
});

test("protocol accepts Ask fields and answers parsed by the field helpers", () => {
  const fields = [parseFieldSpec("checks:multiselect:Checks:lint,tests:required")];
  const answers = answersFromPairs(fields, ["checks=tests,lint,tests"]);
  assert.deepEqual(protocol.validateAnswers(fields, answers), { checks: ["tests", "lint"] });
  assert.throws(() => protocol.validateAnswers(fields, { checks: ["unknown"] }), /expects a list from/);
});

test("protocol v3 constants and AssetScope contract", () => {
  assert.equal(BOARD_PROTOCOL_MAJOR, 2);
  assert.equal(BOARD_CAPABILITY_SCOPED_ASSETS, "scoped-assets");
  assert.equal(isAssetScope({ kind: "workspace", workspaceId: "ws-1" }), true);
  assert.equal(isAssetScope({ kind: "task", taskId: "task-1" }), true);
  for (const invalid of [
    null, "task", {}, { kind: "workspace" }, { kind: "task", taskId: "" },
    { kind: "task", taskId: "bad/id" }, { kind: "workspace", workspaceId: "with space" },
    { kind: "task", taskId: "task-1", workspaceId: "ws-1" },
    { kind: "unknown", taskId: "task-1" }, { kind: "task", workspaceId: "ws-1" },
  ]) {
    assert.equal(isAssetScope(invalid), false, JSON.stringify(invalid));
  }
});

test("protocol task records normalize legacy revision and reject invalid values", () => {
  const minimal = {
    id: "task-1", title: "T", workspace: "/w", cwd: "/w", status: "working", ownerEpoch: 1,
    roles: [{ id: "owner-1", role: "owner", epoch: 1, name: "n", workspace: "/w", session: "resident",
      terminalId: null, active: true, assignedAt: "2026-01-01T00:00:00.000Z" }],
    timeline: [{ id: "e1", taskId: "task-1", at: "2026-01-01T00:00:00.000Z", kind: "created", title: "T", prompt: "" }],
    files: [], artifacts: [], subtasks: [], parentTaskId: null, source: "cli",
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  };
  assert.equal(validateTaskRecord(minimal).revision, 1);
  assert.equal(validateTaskRecord({ ...minimal, revision: 4 }).revision, 4);
  for (const revision of [0, -1, 1.5, "2", null]) {
    assert.throws(() => validateTaskRecord({ ...minimal, revision }), /revision/);
  }
});

test("protocol v3 BoardItem and artifact views require consistent assetScope", () => {
  const item = {
    id: "q-1", home: "/w", title: "Ask", summary: "", scope: null, replyTo: null,
    assetScope: { kind: "task", taskId: "task-1" }, taskId: "task-1",
    bot: null, team: null, role: null, runId: null, status: "open", fields: [], files: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    delivery: { status: "pending", target: null, attempts: 0 },
  };
  assert.equal(isCommandItem(item), true);
  assert.equal(isCommandItem({ ...item, taskId: "task-2" }), false);
  assert.equal(isCommandItem({ ...item, taskId: undefined }), false);
  const workspaceItem = { ...item, assetScope: { kind: "workspace", workspaceId: "ws-1" } };
  delete (workspaceItem as { taskId?: string }).taskId;
  assert.equal(isCommandItem(workspaceItem), true);
  assert.equal(isCommandItem({ ...workspaceItem, taskId: "task-1" }), false);
  assert.equal(isCommandItem({ ...item, assetScope: undefined }), false);

  const view = {
    id: "art-1", name: null, title: "Art", scope: null, assetScope: { kind: "workspace", workspaceId: "ws-1" },
    kind: "url", sourceType: "url", source: "https://example.org", entry: null, home: "/w",
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    workspace: "/w", sandboxPath: null, isDirectory: false, exists: true,
  };
  assert.equal(isArtifactView(view), true);
  assert.equal(isArtifactView({ ...view, assetScope: { kind: "task" } }), false);
  assert.equal(isArtifactView({ ...view, assetScope: undefined }), false);
  assert.equal(isTaskId("task-1"), true);
});
