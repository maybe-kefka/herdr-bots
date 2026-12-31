import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import test from "node:test";
import { boardServicePaths } from "@herdr-bots/board/client/paths";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import { planHandoffTaskRecord } from "@herdr-bots/collab/tasks";
import { readTask, writeTask } from "@herdr-bots/collab/storage";
import { createTaskRecord } from "@herdr-bots/board/store";
import { confirmTaskDelivery } from "@herdr-bots/board/store/task-delivery";
import { openSse } from "./support/board-server.ts";
import { callJson, localFixture, startServer } from "./support/task-handoff.ts";

test("reusing a terminal cannot settle an earlier epoch or a Worker message as an Owner delivery", async t => {
  const { home } = localFixture(t);
  const target = "t8123";
  const task = createTaskRecord({
    home, title: "Reused terminal", workspace: home, cwd: home, source: "board",
    owner: { name: "router", workspace: home, session: "per-task", terminalId: target },
  });
  const message = {
    taskId: task.id, at: task.createdAt, kind: "message", channel: "user", text: "Continue",
    epoch: 1, terminalId: target, delivery: "queued", deliveryId: "old", id: "previous",
  };
  const queued = writeTask(home, { ...task, timeline: [...task.timeline, message] });
  const next = planHandoffTaskRecord({
    task: queued, cwd: home, target: { name: "supervisor", session: "resident", workspace: home, terminalId: target },
  });
  const handed = writeTask(home, { ...next, timeline: [...next.timeline, {
    ...message, channel: "worker", id: "report", epoch: 2, deliveryId: "worker",
  }] });
  for (const [id, eventId, ownerEpoch] of [
    ["old", "previous", 1], ["old", "previous", 2], ["worker", "report", 2],
  ] as const) {
    await confirmTaskDelivery(home, { id, target, status: "delivered" }, {
      ownerTaskId: task.id, eventId, target, ownerEpoch,
    });
    assert.deepEqual(readTask(home, task.id), handed);
  }
});

test("one Task Feed stream observes queued follow-ups, independent holder receipts and offline CLI writes", async t => {
  const { home, fake, cliOnline, ownerEnv } = localFixture(t);
  const target = "t8123";
  const task = createTaskRecord({
    home, title: "Continuous feed", workspace: home, cwd: home, source: "board",
    owner: { name: "router", workspace: home, session: "per-task", terminalId: target },
  });
  const terminal = (status: string, dropSendReceipt = false) => fake.update(state => {
    state.terminals = [{ address: target, state: "live", status, dropSendReceipt }];
  });
  terminal("working");
  const { info } = await startServer(t, {
    home, sessionSweepIntervalMs: 40, env: fake.env({ ...process.env, FAKE_HC_CONNECT_FAIL: "1" }),
  });
  const stream = await openSse(info, "/api/events");
  try {
    await stream.nextEvent("tasks");
    const waitForTask = (matches: (record: TaskRecord) => boolean) => stream.nextEvent("tasks", frame => {
      const { tasks }: { tasks: TaskRecord[] } = JSON.parse(frame.data);
      return tasks.some(record => record.id === task.id && matches(record));
    }, 6000);
    for (const outcome of ["delivered", "failed", "unknown"]) {
      terminal("working");
      const response = await callJson(info, `/api/tasks/${task.id}/followup`, {
        method: "POST", body: { message: `Expect ${outcome}` },
      });
      assert.equal(response.status, 200, response.text);
      const event = response.task.timeline.at(-1);
      assert.equal(event.delivery, "queued");
      assert.ok(event.deliveryId);
      const waitForDelivery = (status: string) => waitForTask(record => record.timeline.some(item =>
        item.kind === "message" && item.id === event.id && item.deliveryId === event.deliveryId && item.delivery === status));
      await waitForDelivery("queued");
      const receipt = { target, id: event.deliveryId, status: "delivered" } as const;
      const context = { target, ownerEpoch: 1, ownerTaskId: task.id, eventId: event.id };
      await confirmTaskDelivery(home, { ...receipt, id: "wrong" }, context);
      await confirmTaskDelivery(home, receipt, { ...context, eventId: "wrong" });
      await confirmTaskDelivery(home, receipt, { ...context, ownerEpoch: 2 });
      await confirmTaskDelivery(home, { ...receipt, target: "t8888" }, { ...context, target: "t8888" });
      assert.deepEqual(readTask(home, task.id), response.json);
      terminal(outcome === "failed" ? "blocked" : "idle", outcome === "unknown");
      await waitForDelivery(outcome);
      const settled = readTask(home, task.id);
      await confirmTaskDelivery(home, receipt, context);
      assert.deepEqual(readTask(home, task.id), settled);
    }
    // Hide discovery in this temporary workspace so the packaged CLI commits directly to disk.
    rmSync(boardServicePaths(home).serverFile);
    const done = await cliOnline(["task", "done", "--result", "CLI finished", "--json"], ownerEnv(task));
    assert.equal(done.status, "done");
    await waitForTask(record => record.status === "done" && record.timeline.some(event =>
      event.kind === "done" && event.text === "CLI finished"));
    assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered").length, 2);
    assert.equal(stream.ended, false);
  } finally {
    stream.close();
  }
});
