import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import { createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";
import { callJson, writeBot } from "./support/task-handoff.ts";

type Fixture = Awaited<ReturnType<typeof createOfflineUi>>;

async function createTask({ work, info }: Fixture) {
  for (const name of ["beta", "alpha"]) {
    writeBot(work, name, { taskHandler: { session: "per-task", capabilities: ["review"] } });
  }
  const created = await callJson(info, "/api/tasks", { method: "POST", body: { title: "Delivery", handler: "beta" } });
  assert.equal(created.status, 200, created.text);
  return created.task.id;
}

async function openDetail({ env }: Fixture, id: string) {
  env.click(await waitFor("tasks nav", () => env.findByAttribute("data-nav-label", "任务")));
  env.click(await waitFor("task card", () => env.findByAttribute("data-task-card", id)));
  return waitFor("task detail", () => env.findByAttribute("data-task-detail-page", "true"));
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
  const modal = env.findByAttribute("data-task-detail-page", "true");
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

test("an attachment-only follow-up keeps its own image preview and file link after reloading the task", async t => {
  const fixture = await createOfflineUi(t);
  const { env, info } = fixture;
  const id = await createTask(fixture);
  const detail = await openDetail(fixture, id);
  const picker = detail.querySelector("[data-task-attachment-input]");
  assert.ok(picker, "the detail page supports file selection");
  const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9xQAAAAASUVORK5CYII=", "base64");
  picker.files = [
    new File([bytes], "screen.png", { type: "image/png" }),
    new File(["hello"], "notes.md", { type: "text/markdown" }),
  ];
  env.fire(picker, "change");
  const send = detail.querySelector("[data-task-followup-submit]");
  await waitFor("attachment-only send enabled", () => !send.disabled);
  env.click(send);
  await waitFor("cleared attachments", () => !detail.querySelector("[data-task-staged-attachment]"));
  assert.equal(send.disabled, true);
  const linkSelector = '[data-task-attachment="notes.md"]';
  const file = await waitFor("message attachment", () => detail.querySelector("[data-task-timeline]").querySelector(linkSelector));
  const url = file.getAttribute("href");
  assert.match(url, /^\/api\/tasks\/.+\/files\/att/);
  const response = await fetch(info.url + url, { headers: { Authorization: `Bearer ${info.token}` } });
  assert.equal(await response.text(), "hello");
  const owner = await callJson(info, `/api/tasks/${id}/reply`, {
    method: "POST", body: { actor: { agent: true, hcTerminalId: "t9911" }, message: "Checking now" },
  });
  assert.equal(owner.status, 200, owner.text);
  const next = await fixture.remount();
  const reopened = await openDetail(fixture, id);
  const messages = next.findAll(reopened, node => node.getAttribute("data-task-event") === "message");
  assert.equal(messages.length, 2);
  assert.equal(messages[0].querySelector(linkSelector).getAttribute("href"), url);
  assert.match(messages[1].textContent, /Owner 回复.*Checking now/);
  assert.equal(messages[1].querySelector(linkSelector), null);
  assert.equal(reopened.querySelector("[data-task-detail-media]"), null);
  next.click(messages[0].querySelector('[title="放大查看 screen.png"]'));
  const viewer = await waitFor("message lightbox", () => reopened.querySelector('[aria-label="全屏预览 screen.png"]'));
  assert.equal(viewer.querySelector("img").src, messages[0].querySelector("img").src);
  next.fire(viewer, "keydown", { key: "Escape" });
  await waitFor("lightbox closed", () => !reopened.querySelector('[aria-label="全屏预览 screen.png"]'));
});

test("a rejected follow-up retains the text and attachments for correction", async t => {
  const fixture = await createOfflineUi(t);
  const { env } = fixture;
  const detail = await openDetail(fixture, await createTask(fixture));
  const input = detail.querySelector("[data-task-followup-input]");
  const send = detail.querySelector("[data-task-followup-submit]");
  input.value = "Please review";
  env.fire(input, "input", { bubbles: true });
  const invalid = new File(["text"], "wrong.pdf", { type: "application/pdf" });
  env.fire(input, "drop", { dataTransfer: { files: [invalid] } });
  const remove = await waitFor("invalid PDF staged", () => detail.querySelector('[aria-label="移除附件 wrong.pdf"]'));
  env.click(send);
  await waitFor("server rejected PDF", () => detail.querySelector("[data-task-detail-error]"));
  assert.equal(input.value, "Please review");
  assert.ok(detail.contains(remove));
  assert.equal(detail.querySelector('[data-task-event="message"]'), null);
  env.click(remove);
  await waitFor("invalid PDF removed", () => !detail.contains(remove));
  env.click(send);
  await waitFor("corrected draft sent", () => detail.querySelector('[data-task-event="message"]'));
  assert.equal(input.value, "");
});

test("concurrent attachment-only messages report the delivery of the submitting tab", async t => {
  const fixture = await createOfflineUi(t);
  const { env, fake, info } = fixture;
  const id = await createTask(fixture);
  const detail = await openDetail(fixture, id);
  const original = globalThis.fetch;
  const status = (value: string) => fake.update(state => {
    state.terminals.find(entry => entry.address === "t9911").status = value;
  });
  const release = Promise.withResolvers<void>();
  let captured: { otherEventId: string; submitted: TaskRecord & { followupEventId: string } } | undefined;
  t.mock.method(globalThis, "fetch", async (...args: Parameters<typeof fetch>) => {
    if (String(args[0]) !== `${info.url}/api/tasks/${id}/followup`) return original(...args);
    status("blocked");
    const other = await callJson(info, "/api/tasks/followup", {
      method: "POST", body: { taskId: id, attachments: [{ name: "note.txt", mime: "text/plain", data: "YWJj" }] },
    });
    // Hold this tab's queued POST response until the live Timeline has the receipt.
    status("working");
    const response = await original(...args);
    assert.ok(typeof other.json.followupEventId === "string");
    captured = { otherEventId: other.json.followupEventId, submitted: await response.clone().json() };
    await release.promise;
    return response;
  });
  const picker = detail.querySelector("[data-task-attachment-input]");
  picker.files = [new File(["hello"], "note.txt", { type: "text/plain" })];
  env.fire(picker, "change");
  const send = detail.querySelector("[data-task-followup-submit]");
  await waitFor("ready", () => !send.disabled);
  const rows = () => env.findAll(detail, node => node.getAttribute("data-task-event") === "message");
  try {
    env.click(send);
    const { otherEventId, submitted } = await waitFor("queued attachment POST", () => captured);
    const messages = submitted.timeline.filter(event => event.kind === "message");
    assert.ok(otherEventId && submitted.followupEventId);
    assert.notEqual(otherEventId, submitted.followupEventId);
    assert.deepEqual(messages.map(event => [event.id, event.text, event.delivery]), [
      [otherEventId, "", "failed"], [submitted.followupEventId, "", "queued"],
    ]);
    status("idle");
    await waitFor("this tab's delivery via SSE", () => rows()[1]?.textContent.includes("已投递"));
    release.resolve();
    await waitFor("sent", () => !detail.querySelector("[data-task-staged-attachment]"));
    const toast = env.findAll(env.root, node =>
      node.getAttribute("role") === "status" && node.getAttribute("aria-live") === "polite").at(-1);
    assert.equal(toast?.textContent, "跟进消息已投递");
    const sends = fake.logs().filter(entry => entry.cmd === "send-delivered");
    assert.equal(sends.length, 1);
    assert.ok(sends[0].text.includes(`event_id=${submitted.followupEventId} |`));
    const finalRows = rows();
    assert.deepEqual(finalRows.map(row => row.querySelector('[data-task-attachment="note.txt"]').getAttribute("href")),
      messages.map(event => `/api/tasks/${id}/files/${event.attachments?.[0].storageName}`));
    assert.match(finalRows[0].textContent, /投递失败/);
    assert.match(finalRows[1].textContent, /已投递/);
  } finally {
    status("idle");
    release.resolve();
  }
});
