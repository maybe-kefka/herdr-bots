import assert from "node:assert/strict";
import test from "node:test";
import {
  createSnapshotFenceState, reconcileItemsSnapshot, reconcileSnapshot, reconcileTerminalsSnapshot, shouldAcceptSnapshot,
} from "../dist/board-ui/app/providers/snapshot.js";
import { isResetSseFrame, parseSseReason } from "../dist/board-ui/app/providers/sse.js";

test("snapshot fence rejects stale requestedAt snapshots and accepts newer ones", () => {
  let state = createSnapshotFenceState();
  assert.equal(shouldAcceptSnapshot(state, 10), true);
  const first = reconcileSnapshot("old", "first", { state, requestedAt: 10 });
  assert.equal(first.accepted, true);
  assert.equal(first.value, "first");
  state = first.state;
  assert.equal(state.appliedRequestedAt, 10);
  // A response for an earlier request must not overwrite the newer snapshot.
  const stale = reconcileSnapshot("first", "stale", { state, requestedAt: 9 });
  assert.equal(stale.accepted, false);
  assert.equal(stale.value, "first");
  assert.equal(stale.state, state);
  // A local mutation after a request started fences that in-flight snapshot.
  state = { ...state, lastMutationAt: 20 };
  assert.equal(shouldAcceptSnapshot(state, 15), false);
  const fenced = reconcileSnapshot("first", "older-inflight", { state, requestedAt: 15 });
  assert.equal(fenced.accepted, false);
  assert.equal(fenced.value, "first");
  // A request captured after the mutation is accepted and advances the fence.
  const newer = reconcileSnapshot("first", "newer", { state, requestedAt: 21 });
  assert.equal(newer.accepted, true);
  assert.equal(newer.value, "newer");
  assert.equal(newer.state.appliedRequestedAt, 21);
  assert.equal(newer.state.lastMutationAt, 20);
});

test("items snapshot reconciliation sorts deterministically and rejects stale full snapshots", () => {
  const item = (id: string, createdAt: string) => ({ home: "/w", id, createdAt });
  const previous = [item("a", "2026-01-02T00:00:00.000Z")];
  const state = { appliedRequestedAt: 100, lastMutationAt: 50 };
  const rejected = reconcileItemsSnapshot(previous, [item("b", "2026-01-03T00:00:00.000Z")], { state, requestedAt: 80 });
  assert.equal(rejected.accepted, false);
  assert.deepEqual(rejected.items, previous);
  const accepted = reconcileItemsSnapshot(previous, [
    item("old", "2026-01-01T00:00:00.000Z"),
    item("new", "2026-01-03T00:00:00.000Z"),
  ], { state, requestedAt: 120 });
  assert.equal(accepted.accepted, true);
  assert.deepEqual(accepted.items.map(entry => entry.id), ["new", "old"]);
  assert.equal(accepted.state.appliedRequestedAt, 120);
});

test("terminal snapshot reconciliation keeps local state when an older request resolves late", () => {
  const previous = { terminals: [{ address: "t1" }], available: true };
  const state = { appliedRequestedAt: 200, lastMutationAt: 150 };
  const stale = reconcileTerminalsSnapshot(previous, { terminals: [{ address: "t2" }], available: false }, { state, requestedAt: 140 });
  assert.equal(stale.accepted, false);
  assert.deepEqual(stale.terminals, previous.terminals);
  assert.equal(stale.available, true);
  const accepted = reconcileTerminalsSnapshot(previous, { terminals: [{ address: "t2" }], available: true }, { state, requestedAt: 210 });
  assert.equal(accepted.accepted, true);
  assert.deepEqual(accepted.terminals, [{ address: "t2" }]);
  assert.equal(accepted.available, true);
});

test("SSE reason parsing distinguishes reset from update frames", () => {
  assert.equal(parseSseReason("reset"), "reset");
  assert.equal(parseSseReason("update"), "update");
  assert.equal(parseSseReason(undefined), "update");
  assert.equal(isResetSseFrame("reset"), true);
  assert.equal(isResetSseFrame("update"), false);
});
