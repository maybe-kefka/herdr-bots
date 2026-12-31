import assert from "node:assert/strict";
import test from "node:test";
import { selectDeliveryBatch, type DeliveryCandidate } from "@herdr-bots/collab/delivery";

const current = {
  id: "task-a", title: "Alpha", ownerEpoch: 2, target: "t1000", status: "working", active: true, pending: true,
} as const;
const reply = {
  id: "d1", target: "t1000", taskId: "task-a", ownerEpoch: 2, eventId: "e1", current,
  status: "queued", kind: "BOARD_REPLY", message: "[BOARD_REPLY] id=ask-1\nApproved",
} as const;

const followup = {
  ...reply, id: "d2", eventId: "e2", kind: "TASK_FOLLOWUP", taskDir: "/tasks/a",
  message: "[TASK_FOLLOWUP] | task=task-a | task_dir=/tasks/a | event_id=e2 | Read this\nnotes.txt: /tasks/a/files/notes.txt",
} as const;
const result = {
  ...reply, id: "d3", eventId: "e3", kind: "RESULT",
  message: '<hc from="t3000">[RESULT] task_id=task-a | event_id=e3 | Done\n\nMore detail</hc>',
} as const;

test("mixed input preserves each original header, attachment and sender in FIFO order", () => {
  const second = { ...reply, id: "d4", eventId: "e4", message: "[BOARD_REPLY] id=ask-2\nDeclined" };
  assert.deepEqual(selectDeliveryBatch([reply, second]), {
    kind: "send", count: 2,
    message: `[BATCH] task_id=task-a | batch_size=2\n\n${reply.message}\n\n${second.message}`,
  });
  const other = { ...reply, taskId: "task-b", current: { ...current, id: "task-b" }, message: "private" };
  assert.deepEqual(selectDeliveryBatch([reply, followup, result, other, reply]), {
    kind: "send", count: 3,
    message: `[BATCH] task_id=task-a | batch_size=3\n\n${reply.message}\n\n${followup.message}\n\n${result.message}`,
  });
});

test("consecutive follow-ups compact only the common header and stop at a mismatched event", () => {
  const next = {
    ...followup, id: "d4", eventId: "e4",
    message: "[TASK_FOLLOWUP] | task=task-a | task_dir=/tasks/a | event_id=e4 | resume_event_id=r4 | Continue",
  };
  const mismatch = { ...next, id: "d5", eventId: "e5" };
  assert.deepEqual(selectDeliveryBatch([followup, next, mismatch, result]), {
    kind: "send", count: 2,
    message: "[TASK_FOLLOWUP] | task=task-a | task_dir=/tasks/a | batch_size=2 | event_id=e2 | Read this\n" +
      "notes.txt: /tasks/a/files/notes.txt\n\nevent_id=e4 | resume_event_id=r4 | Continue",
  });
  assert.equal(selectDeliveryBatch([{ ...next, taskDir: "/tasks/b" }]), undefined);
  const relocated = { ...next, taskDir: "/new/tasks/a", message: next.message.replace("/tasks/a", "/new/tasks/a") };
  const assignment = {
    ...next, kind: "TASK", message: "[TASK] | task=task-a | task_dir=/tasks/a | event_id=e4 | Alpha | Alpha",
  } as const;
  for (const item of [relocated, assignment]) {
    assert.deepEqual(selectDeliveryBatch([followup, item]), {
      kind: "send", count: 2,
      message: `[BATCH] task_id=task-a | batch_size=2\n\n${followup.message}\n\n${item.message}`,
    });
  }
  assert.deepEqual(selectDeliveryBatch([followup, next, result]), {
    kind: "send", count: 3,
    message: `[BATCH] task_id=task-a | batch_size=3\n\n${followup.message}\n\n${next.message}\n\n${result.message}`,
  });
});

test("only the latest active reminder keeps its position, while all attempts are accounted for", () => {
  const early = { ...reply, kind: "HARNESS_NUDGE", message: "[HARNESS_NUDGE] old" } as const;
  const latest = { ...early, id: "d4", eventId: "e4", message: "[HARNESS_NUDGE] new" };
  assert.deepEqual(selectDeliveryBatch([early, latest]), { kind: "send", count: 2, message: latest.message });
  assert.deepEqual(selectDeliveryBatch([early, result, latest, followup]), {
    kind: "send", count: 4,
    message: `[BATCH] task_id=task-a | batch_size=3\n\n${result.message}\n\n${latest.message}\n\n${followup.message}`,
  });
  assert.equal(selectDeliveryBatch([{ ...early, current: { ...current, active: false } }]), undefined);
});

test("inactive tasks share one digest of event indexes up to the next active task", () => {
  const inactive = { ...current, active: false };
  const beta = { ...inactive, id: "task-b", title: "Beta", ownerEpoch: 5 };
  const queue = [
    { ...reply, current: inactive }, { ...result, taskId: beta.id, ownerEpoch: 5, current: beta },
    { ...followup, current: inactive },
  ];
  assert.deepEqual(selectDeliveryBatch([...queue, result]), {
    kind: "digest", count: 3, rows: [
      { taskId: "task-a", title: "Alpha", key: "task-a:2", fresh: true, inputs: [
        { eventId: "e1", kind: "BOARD_REPLY" }, { eventId: "e2", kind: "TASK_FOLLOWUP" },
      ] },
      { taskId: "task-b", title: "Beta", key: "task-b:5", fresh: true, inputs: [{ eventId: "e3", kind: "RESULT" }] },
    ],
  });
  assert.deepEqual(selectDeliveryBatch([result, ...queue]), { kind: "send", count: 1, message: result.message });
});

test("only a live, pending attempt at the front of the same terminal lane can join a send", () => {
  assert.equal(selectDeliveryBatch([]), undefined);
  const barriers: DeliveryCandidate[] = [
    { ...reply, status: "unknown" }, { ...reply, status: "delivered" }, { ...reply, status: "failed" },
    { ...reply, current: null }, { ...reply, current: { ...current, status: "done" } },
    { ...reply, ownerEpoch: 1 }, { ...reply, current: { ...current, pending: false } },
    { ...reply, current: { ...current, target: "t2000" } }, { ...reply, taskId: "task-b" },
  ];
  const single = { kind: "send", count: 1, message: reply.message };
  for (const barrier of barriers) {
    const item = { ...barrier, id: "d2", eventId: "e2", message: "fenced" };
    assert.equal(selectDeliveryBatch([item, reply]), undefined);
    assert.deepEqual(selectDeliveryBatch([reply, item, reply]), single);
  }
  const nextEpoch = { ...result, ownerEpoch: 3, current: { ...current, ownerEpoch: 3 } };
  assert.deepEqual(selectDeliveryBatch([reply, nextEpoch, followup]), single);
  const other = { ...reply, target: "t2000", current: { ...current, target: "t2000" } };
  assert.deepEqual(selectDeliveryBatch([reply, other, reply]), single);
});
