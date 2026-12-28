import assert from "node:assert/strict";
import test from "node:test";
import { buildTaskFloors, buildTimelineItems } from "../dist/board-ui/features/task-detail/floors.js";
import {
  appendProcessOutput, cleanTerminalOutput, decodeTerminalChunk,
} from "../dist/board-ui/features/task-detail/process-stream.js";
import type { TaskRecord } from "../dist/board/shared/tasks.js";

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
      id: "ev-1", taskId: overrides.id, at: now, kind: "created", route: "direct",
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

test("resident owners never get a process floor while per-task owners and bound workers do", () => {
  const now = "2025-01-01T00:00:00.000Z";
  const resident = task({
    id: "t-resident",
    timeline: [
      { id: "e1", taskId: "t-resident", at: now, kind: "created", route: "direct", title: "Resident", prompt: "x" },
      { id: "e2", taskId: "t-resident", at: now, kind: "owner", action: "assigned", epoch: 1, name: "supervisor", workspace: "/ws/default", session: "resident", terminalId: "t100" },
      { id: "e3", taskId: "t-resident", at: now, kind: "reply", outcome: "result", text: "干净回复", epoch: 1, name: "supervisor" },
      { id: "e4", taskId: "t-resident", at: now, kind: "ask", itemId: "item-1" },
    ],
  });
  assert.deepEqual(buildTaskFloors(resident), []);
  const residentItems = buildTimelineItems(resident);
  assert.deepEqual(residentItems.map(item => item.kind), ["event", "event", "ask"]);

  const exclusive = task({
    id: "t-exclusive",
    roles: [
      { id: "owner-1", role: "owner", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200", active: true, assignedAt: now },
      { id: "worker-1", role: "worker", kind: "bot", name: "helper", workspace: "/ws/default", terminalId: "t201", ownerEpoch: 1, status: "running", assignedAt: now },
      { id: "worker-2", role: "worker", kind: "team", name: "crew", workspace: "/ws/default", terminalId: "t202", ownerEpoch: 1, status: "completed", assignedAt: now, endedAt: now },
    ],
    timeline: [
      { id: "e1", taskId: "t-exclusive", at: now, kind: "created", route: "router", title: "Exclusive", prompt: "x" },
      { id: "e2", taskId: "t-exclusive", at: now, kind: "owner", action: "assigned", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200" },
      { id: "e3", taskId: "t-exclusive", at: now, kind: "worker", action: "assigned", workerId: "worker-1", ownerEpoch: 1, name: "helper", workspace: "/ws/default", status: "running" },
      { id: "e4", taskId: "t-exclusive", at: now, kind: "worker", action: "assigned", workerId: "worker-2", ownerEpoch: 1, name: "crew", workspace: "/ws/default", status: "running" },
      { id: "e5", taskId: "t-exclusive", at: now, kind: "reply", outcome: "result", text: "团队交付", epoch: 1, name: "crew", workerId: "worker-2" },
      { id: "e6", taskId: "t-exclusive", at: now, kind: "worker", action: "updated", workerId: "worker-2", ownerEpoch: 1, name: "crew", workspace: "/ws/default", status: "completed" },
    ],
  });
  const floors = buildTaskFloors(exclusive);
  assert.deepEqual(floors.map(floor => [floor.key, floor.role, floor.live, floor.stream]), [
    ["owner-1", "owner", true, true],
    ["worker-worker-1", "worker", true, true],
    ["worker-worker-2", "team-leader", false, true],
  ]);
  assert.equal(floors[1].tag, "worker · --task-id t-exclusive");
  assert.equal(floors[2].tag, "team leader · --task-id t-exclusive");
  assert.equal(floors[2].conclusion, "团队交付");
  assert.equal(floors[2].toggleLabel, "已完成");

  const items = buildTimelineItems(exclusive);
  assert.deepEqual(items.map(item => item.kind === "floor" ? `floor:${item.floor.key}` : item.event.id), [
    "e2", "floor:owner-1", "floor:worker-worker-1", "floor:worker-worker-2",
  ]);
});

test("per-task owners collapse after conclusion and handoff keeps the transferred conclusion", () => {
  const now = "2025-01-01T00:00:00.000Z";
  const done = task({
    id: "t-done",
    status: "done",
    doneAt: now,
    roles: [
      { id: "owner-1", role: "owner", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200", active: true, assignedAt: now },
    ],
    timeline: [
      { id: "e1", taskId: "t-done", at: now, kind: "created", route: "router", title: "Done", prompt: "x" },
      { id: "e2", taskId: "t-done", at: now, kind: "owner", action: "assigned", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200" },
      { id: "e3", taskId: "t-done", at: now, kind: "done", epoch: 1, name: "router", text: "最终结论" },
    ],
  });
  const doneFloor = buildTaskFloors(done)[0];
  assert.equal(doneFloor.live, false);
  assert.equal(doneFloor.conclusion, "最终结论");
  assert.equal(doneFloor.toggleLabel, "已执行");

  const handed = task({
    id: "t-handoff",
    ownerEpoch: 2,
    roles: [
      { id: "owner-1", role: "owner", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200", active: false, assignedAt: now, endedAt: now },
      { id: "owner-2", role: "owner", epoch: 2, name: "supervisor", workspace: "/ws/default", session: "resident", terminalId: "t100", active: true, assignedAt: now },
    ],
    timeline: [
      { id: "e1", taskId: "t-handoff", at: now, kind: "created", route: "router", title: "Handoff", prompt: "x" },
      { id: "e2", taskId: "t-handoff", at: now, kind: "owner", action: "assigned", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200" },
      { id: "e3", taskId: "t-handoff", at: now, kind: "owner", action: "handoff", epoch: 2, name: "supervisor", workspace: "/ws/default", session: "resident", terminalId: "t100", previousEpoch: 1, previousName: "router", detached: true },
      { id: "e4", taskId: "t-handoff", at: now, kind: "owner", action: "detached", epoch: 1, name: "router", workspace: "/ws/default", session: "per-task", terminalId: "t200", previousEpoch: 2, previousName: "supervisor" },
    ],
  });
  const floors = buildTaskFloors(handed);
  assert.equal(floors.length, 1, "resident successor does not get a floor");
  assert.equal(floors[0].conclusion, "已移交给 supervisor");
  assert.equal(floors[0].toggleLabel, "已移交");
});

test("terminal process output decodes base64, strips escapes and keeps a bounded tail", () => {
  const chunk = Buffer.from("\x1b[32mSTEP_ONE\x1b[0m\r\n\x07progress 50%\r", "utf8").toString("base64");
  const decoded = decodeTerminalChunk(chunk);
  assert.equal(decoded.includes("STEP_ONE"), true);
  const cleaned = cleanTerminalOutput(decoded);
  assert.equal(cleaned.includes("\x1b"), false);
  assert.equal(cleaned.includes("\x07"), false);
  assert.match(cleaned, /STEP_ONE\nprogress 50%\n/);
  assert.match(cleaned, /STEP_ONE/);

  const bounded = appendProcessOutput("x".repeat(40), "TAIL", 16);
  assert.equal(bounded.length <= 16, true);
  assert.equal(bounded.endsWith("TAIL"), true);
  assert.equal(appendProcessOutput("", "a\r\nb\r\n"), "a\nb\n");
});
