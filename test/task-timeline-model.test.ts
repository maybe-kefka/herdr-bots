import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { buildTaskFloors, buildTimelineItems } from "@herdr-bots/board-ui/features/task-detail/floors";
import { activeTaskLaunchFailure, isTaskTerminalOutputVisible, type TaskLaunchFailedEvent, type TaskRecord } from "@herdr-bots/protocol/tasks";

function task(overrides: Partial<TaskRecord> & { id: string }): TaskRecord {
  const now = "2025-01-01T00:00:00.000Z";
  return {
    title: `Task ${overrides.id}`,
    prompt: "Do the thing",
    summary: "",
    scope: null,
    workspace: "/ws/default",
    cwd: "/ws/default",
    status: "working",
    ownerEpoch: 1,
    roles: [{
      id: "owner-1", role: "owner", epoch: 1, name: "supervisor", workspace: "/ws/default",
      session: "resident", terminalId: "t100", active: true, assignedAt: now,
    }],
    timeline: [{
      id: "ev-1", taskId: overrides.id, at: now, kind: "created",
      title: "Task", prompt: "Do the thing",
    }, {
      id: "ev-2", taskId: overrides.id, at: now, kind: "owner", action: "assigned",
      epoch: 1, name: "supervisor", workspace: "/ws/default", session: "resident", terminalId: "t100",
    }],
    files: [],
    artifacts: [],
    subtasks: [],
    parentTaskId: null,
    source: "board",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function timelineOrder(record: TaskRecord): string[] {
  return buildTimelineItems(record).map(item => item.kind === "floor"
    ? `floor:${item.floor.key}`
    : `${item.kind}:${item.event.id}`);
}

test("a resident owner gets no authority through an unknown actor kind from a JavaScript caller", () => {
  // JS callers can supply a role outside the TaskActor union even with a valid terminal and epoch.
  execFileSync(process.execPath, ["--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    import { checkTaskPermission, resolveTaskActor } from "@herdr-bots/collab/permissions";
    const record = JSON.parse(process.argv[1]);
    const owner = resolveTaskActor(record, { hcTerminalId: "t100" });
    assert.equal(checkTaskPermission(record, owner, "dispatch").ok, true);
    const unknown = { ...owner, kind: "observer" };
    assert.partialDeepStrictEqual(checkTaskPermission(record, unknown, "dispatch"), { ok: false, code: "forbidden" });
  `, JSON.stringify(task({ id: "t-role" }))], { cwd: import.meta.dirname, timeout: 5000 });
});

test("a resident owner gets a fresh start only after a current-term recovery event", () => {
  const record = task({ id: "t-recovery" });
  const assigned = record.timeline.find(event => event.kind === "owner");
  assert.ok(assigned);
  const failure: TaskLaunchFailedEvent = {
    id: "failed", taskId: record.id, at: record.updatedAt, kind: "launch_failed", epoch: 1, message: "Launch failed",
  };
  const active = (...timeline: TaskRecord["timeline"]) => activeTaskLaunchFailure({ ...record, timeline });
  for (const action of ["assigned", "handoff", "resumed"] as const) {
    const recovery = { ...assigned, action };
    assert.equal(active(failure, recovery), null, action);
    assert.deepEqual(active(recovery, failure), failure, action);
    assert.deepEqual(active(failure, { ...recovery, epoch: 2 }), failure, action);
  }
  assert.deepEqual(active(failure, { ...assigned, action: "detached" }), failure);
  const event = { taskId: record.id, at: record.updatedAt, epoch: 1, name: "supervisor" };
  const reply = { ...event, id: "reply", kind: "reply", outcome: "result", text: "Ready" } as const;
  assert.equal(active(failure, reply), null);
  assert.deepEqual(active(failure, { ...reply, epoch: 2 }), failure);
  assert.equal(active({ ...failure, epoch: 2 }), null);
  const legacy = { ...failure, id: "legacy", epoch: undefined };
  assert.deepEqual(active(legacy), legacy);
  assert.deepEqual(active(legacy, failure), failure);
  assert.equal(active(failure, { ...event, id: "done", kind: "done" }), null);
  assert.equal(activeTaskLaunchFailure({ ...record, status: "done", timeline: [failure] }), null);
});

test("a resident owner gets a task-bound floor without exposing raw terminal output", () => {
  const now = "2025-01-01T00:00:00.000Z";
  const resident = task({
    id: "t-resident",
    timeline: [
      { id: "e1", taskId: "t-resident", at: now, kind: "created", title: "Resident", prompt: "x" },
      { id: "e2", taskId: "t-resident", at: now, kind: "owner", action: "assigned", epoch: 1, name: "supervisor", workspace: "/ws/default", session: "resident", terminalId: "t100" },
      { id: "e3", taskId: "t-resident", at: now, kind: "reply", outcome: "result", text: "干净回复", epoch: 1, name: "supervisor" },
      { id: "e4", taskId: "t-resident", at: now, kind: "ask", itemId: "item-1" },
    ],
  });
  const floors = buildTaskFloors(resident);
  assert.equal(floors.length, 1);
  const [owner] = floors;
  assert.equal(owner.role, "owner");
  assert.equal(owner.taskId, "t-resident");
  assert.equal(owner.roleId, "owner-1");
  assert.equal(owner.terminalId, "t100");
  assert.equal(owner.live, true);
  assert.equal(owner.conclusion, "干净回复");
  assert.equal(isTaskTerminalOutputVisible(resident.roles[0]), false);
  assert.deepEqual(timelineOrder(resident), ["event:e2", "floor:owner-1", "event:e3", "ask:e4"]);
});

test("per-task owners and bound workers get task floors and retain terminal output access", () => {
  const now = "2025-01-01T00:00:00.000Z";
  const exclusive = task({
    id: "t-exclusive",
    roles: [
      { id: "owner-1", role: "owner", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200", active: true, assignedAt: now },
      { id: "worker-1", role: "worker", kind: "bot", name: "helper", workspace: "/ws/default", terminalId: "t201", ownerEpoch: 1, status: "running", assignedAt: now },
      { id: "worker-2", role: "worker", kind: "team", name: "crew", workspace: "/ws/default", terminalId: "t202", ownerEpoch: 1, status: "completed", assignedAt: now, endedAt: now },
    ],
    timeline: [
      { id: "e1", taskId: "t-exclusive", at: now, kind: "created", title: "Exclusive", prompt: "x" },
      { id: "e2", taskId: "t-exclusive", at: now, kind: "owner", action: "assigned", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200" },
      { id: "e3", taskId: "t-exclusive", at: now, kind: "worker", action: "assigned", workerId: "worker-1", ownerEpoch: 1, name: "helper", workspace: "/ws/default", status: "running" },
      { id: "e4", taskId: "t-exclusive", at: now, kind: "worker", action: "assigned", workerId: "worker-2", ownerEpoch: 1, name: "crew", workspace: "/ws/default", status: "running" },
      { id: "e5", taskId: "t-exclusive", at: now, kind: "reply", outcome: "result", text: "团队交付", epoch: 1, name: "crew", workerId: "worker-2" },
      { id: "e6", taskId: "t-exclusive", at: now, kind: "worker", action: "updated", workerId: "worker-2", ownerEpoch: 1, name: "crew", workspace: "/ws/default", status: "completed" },
    ],
  });
  const floors = buildTaskFloors(exclusive);
  assert.deepEqual(floors.map(floor => [floor.key, floor.role, floor.live, floor.taskId]), [
    ["owner-1", "owner", true, "t-exclusive"],
    ["worker-worker-1", "worker", true, "t-exclusive"],
    ["worker-worker-2", "team-leader", false, "t-exclusive"],
  ]);
  assert.equal(floors[1].tag, "worker · --task-id t-exclusive");
  assert.equal(floors[2].tag, "team leader · --task-id t-exclusive");
  assert.equal(floors[2].conclusion, "团队交付");
  assert.equal(floors[2].toggleLabel, "已完成");

  assert.deepEqual(exclusive.roles.map(isTaskTerminalOutputVisible), [true, true, true]);
  assert.deepEqual(timelineOrder(exclusive), [
    "event:e2", "floor:owner-1", "floor:worker-worker-1", "floor:worker-worker-2",
  ]);
});

test("waiting and failed owners stop execution updates without suppressing running workers", () => {
  const now = "2025-01-01T00:00:00.000Z";
  const waiting = task({
    id: "task-paused", status: "waiting",
    roles: [
      { id: "owner-1", role: "owner", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200", active: true, assignedAt: now },
      { id: "worker-1", role: "worker", kind: "bot", name: "helper", workspace: "/ws/default", terminalId: "t201", ownerEpoch: 1, status: "running", assignedAt: now },
    ],
    timeline: [{ id: "e1", taskId: "task-paused", at: now, kind: "reply", epoch: 1, name: "router", outcome: "blocked", text: "等待确认" }],
  });
  const [owner, worker] = buildTaskFloors(waiting);
  assert.equal(owner.live, false);
  assert.equal(owner.conclusion, "等待确认");
  assert.equal(worker.live, true);
  const failed = task({
    ...waiting, status: "working",
    timeline: [{ id: "e2", taskId: waiting.id, at: now, kind: "launch_failed", epoch: 1, message: "launch failed" }],
  });
  assert.equal(buildTaskFloors(failed)[0].live, false);
});

test("per-task owners collapse after conclusion", () => {
  const now = "2025-01-01T00:00:00.000Z";
  const done = task({
    id: "t-done",
    status: "done",
    doneAt: now,
    roles: [
      { id: "owner-1", role: "owner", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200", active: true, assignedAt: now },
    ],
    timeline: [
      { id: "e1", taskId: "t-done", at: now, kind: "created", title: "Done", prompt: "x" },
      { id: "e2", taskId: "t-done", at: now, kind: "owner", action: "assigned", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200" },
      { id: "e3", taskId: "t-done", at: now, kind: "done", epoch: 1, name: "router", text: "最终结论" },
    ],
  });
  const doneFloor = buildTaskFloors(done)[0];
  assert.equal(doneFloor.live, false);
  assert.equal(doneFloor.conclusion, "最终结论");
  assert.equal(doneFloor.toggleLabel, "已执行");
});

test("handoff preserves the previous owner's conclusion and starts a separate resident floor", () => {
  const now = "2025-01-01T00:00:00.000Z";
  const handed = task({
    id: "t-handoff",
    ownerEpoch: 2,
    roles: [
      { id: "owner-1", role: "owner", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200", active: false, assignedAt: now, endedAt: now },
      { id: "resident-2", role: "owner", epoch: 2, name: "supervisor", workspace: "/ws/default", session: "resident", terminalId: "t100", active: true, assignedAt: now },
    ],
    timeline: [
      { id: "e1", taskId: "t-handoff", at: now, kind: "created", title: "Handoff", prompt: "x" },
      { id: "e2", taskId: "t-handoff", at: now, kind: "owner", action: "assigned", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200" },
      { id: "e3", taskId: "t-handoff", at: now, kind: "owner", action: "handoff", epoch: 2, name: "supervisor", workspace: "/ws/default", session: "resident", terminalId: "t100", previousEpoch: 1, previousName: "router", detached: true },
      { id: "e4", taskId: "t-handoff", at: now, kind: "owner", action: "detached", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200", previousEpoch: 2, previousName: "supervisor" },
    ],
  });
  const floors = buildTaskFloors(handed);
  assert.equal(floors.length, 2);
  const [previous, successor] = floors;
  assert.equal(previous.epoch, 1);
  assert.equal(previous.live, false);
  assert.equal(previous.outcome, "handoff");
  assert.equal(previous.conclusion, "已移交给 supervisor");
  assert.equal(previous.toggleLabel, "已移交");
  assert.equal(successor.epoch, 2);
  assert.equal(successor.taskId, "t-handoff");
  assert.equal(successor.roleId, "resident-2");
  assert.equal(successor.terminalId, "t100");
  assert.equal(successor.live, true);
  assert.equal(successor.outcome, "live");
  assert.equal(successor.conclusion, null);
  assert.deepEqual(handed.roles.map(isTaskTerminalOutputVisible), [true, false]);
  assert.deepEqual(timelineOrder(handed), [
    "event:e2", "floor:owner-1", "event:e3", "floor:owner-2", "event:e4",
  ]);
});
