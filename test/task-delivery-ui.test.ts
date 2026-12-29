import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";
import { callJson, writeBot } from "./support/task-handoff.ts";

type Fixture = Awaited<ReturnType<typeof createOfflineUi>>;

async function createTask({ work, info }: Fixture) {
  for (const name of ["beta", "alpha"]) {
    writeBot(work, name, { taskHandler: { session: "per-task", capabilities: ["review"] } });
  }
  const created = await callJson(info, "/api/tasks", { method: "POST", body: { title: "Delivery", handler: "beta" } });
  assert.equal(created.status, 200, created.text);
  return created.json.id;
}

async function openDetail({ env }: Fixture, id: string) {
  env.click(await waitFor("tasks nav", () => env.findByAttribute("data-nav-label", "任务")));
  env.click(await waitFor("task card", () => env.findByAttribute("data-task-card", id)));
  return waitFor("task detail", () => env.findByAttribute("data-task-detail-modal", "true"));
}

test("a delayed initial Task Feed GET preserves the Handoff already shown by SSE", async t => {
  const fixture = await createOfflineUi(t);
  const id = await createTask(fixture);
  const release = Promise.withResolvers<void>();
  const original = globalThis.fetch;
  let capturedEpoch: number | undefined;
  t.mock.method(globalThis, "fetch", async (...args: Parameters<typeof fetch>) => {
    const response = await original(...args);
    if (response.url === `${fixture.info.url}/api/tasks` && args[1]?.method === "GET") {
      const snapshot = await response.clone().json();
      capturedEpoch = snapshot.tasks[0].ownerEpoch;
      await release.promise;
    }
    return response;
  });
  const env = await fixture.remount();
  try {
    await waitFor("initial GET captured", () => capturedEpoch === 1);
    const detail = await openDetail(fixture, id);
    assert.match(detail.querySelector("[data-task-owner-terminal]").textContent, /beta/);
    const handoff = await callJson(fixture.info, `/api/tasks/${id}/handoff`, { method: "POST", body: { handler: "alpha" } });
    assert.equal(handoff.status, 200, handoff.text);
    await waitFor("handoff via SSE", () => env.findByAttribute("data-task-owner-terminal", "t9933"));
  } finally {
    release.resolve();
  }
  await waitFor("old response released", () => env.requests.some(entry => entry.url === `${fixture.info.url}/api/tasks`));
  await setImmediate();
  const modal = env.findByAttribute("data-task-detail-modal", "true");
  assert.match(modal.querySelector("[data-task-owner-terminal]").textContent, /alpha/);
  assert.match(modal.textContent, /移交给 alpha/);
});

test("follow-up feedback and Timeline agree on delivery, failure, uncertainty and queueing", async t => {
  const fixture = await createOfflineUi(t);
  const { env, fake } = fixture;
  const detail = await openDetail(fixture, await createTask(fixture));
  const owner = (status: string, dropSendReceipt = false) => fake.update(state => {
    Object.assign(state.terminals.find(entry => entry.address === "t9911"), { status, dropSendReceipt });
  });
  const input = env.findByAttribute("data-task-followup-input", "true");
  const submit = env.findByAttribute("data-task-followup-submit", "true");
  const toast = () => env.findAll(env.root, node =>
    node.getAttribute("role") === "status" && node.getAttribute("aria-live") === "polite").at(-1);
  const message = (text: string) => env.findAll(detail, node =>
    node.getAttribute("data-task-event") === "message" && node.textContent.includes(text)).at(-1);
  for (const [status, text, label] of [
    ["idle", "Immediate", "已投递"],
    ["blocked", "Refused", "投递失败"],
    ["idle", "Ambiguous", "投递结果未知"],
    ["working", "Deferred", "排队中"],
  ]) {
    owner(status, text === "Ambiguous");
    try {
      const previous = toast();
      input.value = text;
      env.fire(input, "input", { bubbles: true });
      await waitFor("submit enabled", () => !submit.disabled);
      env.click(submit);
      await waitFor("follow-up response", () => toast() && toast() !== previous && !input.value);
      assert.ok(toast().textContent.includes(label), toast().textContent);
      assert.ok(message(text)?.textContent.includes(label), message(text)?.textContent);
      if (text === "Ambiguous") assert.match(toast().textContent, /核实/);
    } finally {
      owner("idle");
    }
  }
  await waitFor("late confirmation in open detail", () => message("Deferred")?.textContent.includes("已投递"));
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered").length, 3);
});

test("a delayed queued response preserves a receipt already visible in the open Timeline", async t => {
  const fixture = await createOfflineUi(t);
  const { env, fake } = fixture;
  const id = await createTask(fixture);
  const detail = await openDetail(fixture, id);
  const release = Promise.withResolvers<void>();
  const original = globalThis.fetch;
  let captured: string | undefined;
  t.mock.method(globalThis, "fetch", async (...args: Parameters<typeof fetch>) => {
    const response = await original(...args);
    if (response.url === `${fixture.info.url}/api/tasks/${id}/followup`) {
      captured = (await response.clone().json()).timeline.at(-1).delivery;
      await release.promise;
    }
    return response;
  });
  const owner = (status: string) => fake.update(state => {
    state.terminals.find(entry => entry.address === "t9911").status = status;
  });
  const input = env.findByAttribute("data-task-followup-input", "true");
  const submit = env.findByAttribute("data-task-followup-submit", "true");
  owner("working");
  try {
    input.value = "Awaiting receipt";
    env.fire(input, "input", { bubbles: true });
    await waitFor("submit enabled", () => !submit.disabled);
    env.click(submit);
    await waitFor("queued response held", () => captured === "queued");
    owner("idle");
    await waitFor("confirmed before POST returns", () => detail.textContent.includes("已投递"));
  } finally {
    owner("idle");
    release.resolve();
  }
  await waitFor("POST completed", () => !input.value);
  assert.match(detail.textContent, /已投递/);
  assert.match(env.findAll(env.root, node => node.getAttribute("role") === "status").at(-1).textContent, /已投递/);
});
