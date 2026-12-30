import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";
import { api, setupHandlers, writeBot } from "./support/task-feed-ui.ts";

test("follow-up shortcuts stay on send and reopen while validation errors appear below the draft", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;
  writeBot(work, "beta", { taskHandler: { session: "per-task", capabilities: ["review"] } });
  const created = await api(fixture, "/api/tasks", { method: "POST", body: { title: "Follow-up", handler: "beta" } });
  assert.equal(created.status, 200, created.text);
  env.click(await waitFor("tasks", () => env.findByAttribute("data-nav-label", "任务")));
  env.click(await waitFor("task card", () => env.findByAttribute("data-task-card", created.task.id)));
  const input = await waitFor("draft", () => env.findByAttribute("data-task-followup-input", "true"));
  const submit = () => env.findByAttribute("data-task-followup-submit", "true");
  const hint = "Enter 发送 · Shift + Enter 换行";
  assert.equal(submit().title, hint);
  assert.equal(env.root.textContent.includes(hint), false);
  const picker = env.findByAttribute("data-task-image-input", "true");
  picker.files = [new File(["hello"], "notes.txt", { type: "text/plain" })];
  env.fire(picker, "change");
  const alert = await waitFor("image error", () => env.findByAttribute("id", "task-followup-error"));
  assert.match(alert.textContent, /图片/);
  assert.equal(input.getAttribute("aria-describedby"), alert.id);
  input.value = "Follow up";
  env.fire(input, "input");
  await waitFor("send enabled", () => !submit().disabled);
  assert.equal(env.fire(input, "keydown", { key: "Enter", shiftKey: true }), true);
  assert.equal(env.fire(input, "keydown", { key: "Enter" }), false);
  await waitFor("message sent", () => !input.value && !env.root.contains(alert));
  env.click(env.findByAttribute("data-task-done-button", "true"));
  await waitFor("reopen", () => submit().textContent.includes("重新打开"));
  assert.equal(submit().title, hint);
  assert.equal(env.root.textContent.includes(hint), false);
});

async function openPublish(t: TestContext) {
  const fixture = await createOfflineUi(t);
  await setupHandlers(fixture);
  const { env } = fixture;
  env.click(await waitFor("tasks", () => env.findByAttribute("data-nav-label", "任务")));
  env.click(await waitFor("publish", () => env.findByAttribute("data-task-publish-open", "true")));
  const modal = await waitFor("publish dialog", () => env.findByAttribute("data-task-publish-modal", "true"));
  await waitFor("handler selected", () => modal.querySelector("[data-task-handler-select]")?.value);
  return { ...fixture, modal };
}

test("publish composer separates images from general attachments and rejects picker overrides", async t => {
  const { env, modal } = await openPublish(t);
  for (const label of ["添加图片", "添加附件"]) {
    const button = modal.querySelector(`[aria-label="${label}"]`);
    assert.ok(button, label);
    assert.equal(button.title, label);
  }
  const images = modal.querySelector("[data-task-image-input]");
  const files = modal.querySelector("[data-task-attachment-input]");
  assert.equal(images.getAttribute("accept"), "image/png,image/jpeg,image/webp,image/gif");
  for (const type of ["image/png", "text/plain", "text/markdown", "application/json", "application/pdf"]) {
    assert.ok(files.getAttribute("accept").split(",").includes(type), type);
  }
  assert.doesNotMatch(modal.textContent, /0\/6/);
  images.files = [new File(["hello"], "notes.txt", { type: "text/plain" })];
  env.fire(images, "change", { bubbles: true });
  const alert = await waitFor("image error", () => modal.querySelector('[role="alert"]'));
  assert.match(alert.textContent, /图片/);
  assert.equal(modal.querySelector("[data-task-staged-attachment]"), null);
  files.files = images.files;
  env.fire(files, "change", { bubbles: true });
  await waitFor("text attached", () => modal.querySelector('[data-task-staged-attachment="notes.txt"]'));
  assert.match(modal.textContent, /1\/6/);
  assert.equal(modal.querySelector('[role="alert"]'), null);
});

test("dropping a batch enforces the count limit and removing a tag restores both pickers", async t => {
  const { env, modal } = await openPublish(t);
  const prompt = modal.querySelector("[data-task-prompt-input]");
  const files = Array.from({ length: 7 }, (_, index) => new File(["content"], `document-${index}.md`));
  const drag = { bubbles: true, cancelable: true, dataTransfer: { types: ["Files"], files } };
  assert.equal(env.fire(prompt, "dragover", drag), false);
  assert.equal(env.fire(prompt, "drop", drag), false);
  await waitFor("six attachments", () => modal.textContent.includes("6/6"));
  assert.match(modal.querySelector('[role="alert"]').textContent, /document-6.md.*6/);
  const disabled = () => ["添加图片", "添加附件"].map(label => modal.querySelector(`[aria-label="${label}"]`).disabled);
  assert.deepEqual(disabled(), [true, true]);
  env.click(modal.querySelector('[aria-label="移除附件 document-2.md"]'));
  await waitFor("removed tag", () => modal.textContent.includes("5/6"));
  assert.deepEqual(disabled(), [false, false]);
  assert.equal(modal.querySelector('[role="alert"]'), null);
  assert.equal(modal.querySelector('[data-task-staged-attachment="document-2.md"]'), null);
});

test("invalid names and empty files are rejected, exactly 8 MiB is allowed across batches", async t => {
  const { env, modal } = await openPublish(t);
  const input = modal.querySelector("[data-task-attachment-input]");
  const choose = (name: string, size: number) => {
    input.files = [new File([Buffer.alloc(size, 97)], name, { type: "text/plain" })];
    env.fire(input, "change");
  };
  const error = () => modal.querySelector('[role="alert"]')?.textContent ?? "";
  choose("../nested.txt", 1);
  await waitFor("name rejected", () => error().includes("名称"));
  choose("empty.txt", 0);
  await waitFor("empty file rejected", () => error().includes("empty.txt"));
  assert.match(error(), /空文件/);
  const MiB = 1024 * 1024;
  choose("first.txt", 5 * MiB);
  await waitFor("single limit accepted", () => modal.textContent.includes("1/6"));
  choose("extra.txt", 3 * MiB + 1);
  await waitFor("total exceeded", () => error().includes("8 MiB"));
  assert.match(error(), /合计/);
  choose("second.txt", 3 * MiB);
  await waitFor("total limit accepted", () => modal.textContent.includes("2/6"));
  assert.equal(error(), "");
});

test("the attachment strip converts vertical wheels only when horizontal scrolling is possible", async t => {
  const { env, modal } = await openPublish(t);
  const prompt = modal.querySelector("[data-task-prompt-input]");
  const files = [new File(["a"], "first.txt"), new File(["b"], "second.txt")];
  env.fire(prompt, "drop", { dataTransfer: { files } });
  const tag = await waitFor("file tag", () => modal.querySelector("[data-task-staged-attachment]"));
  const strip = tag.parentNode;
  Object.assign(strip, { clientWidth: 100, scrollWidth: 300, scrollLeft: 0 });
  const wheel = (deltaY: number, deltaX = 0, ctrlKey = false) => env.fire(tag, "wheel", { deltaY, deltaX, ctrlKey });
  assert.equal(wheel(50), false);
  assert.equal(strip.scrollLeft, 50);
  assert.equal(wheel(40, 10), true);
  assert.equal(wheel(40, 0, true), true);
  assert.equal(strip.scrollLeft, 50);
  strip.scrollLeft = 200;
  assert.equal(wheel(10), true);
  assert.equal(strip.scrollLeft, 200);
  assert.equal(wheel(-20), false);
  assert.equal(strip.scrollLeft, 180);
});

test("Escape closes a pasted screenshot preview while preserving the publish draft", async t => {
  const { env, modal } = await openPublish(t);
  const prompt = modal.querySelector("[data-task-prompt-input]");
  const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9xQAAAAASUVORK5CYII=", "base64");
  const image = new File([bytes], "screen.png", { type: "image/png" });
  assert.equal(env.fire(prompt, "paste", { clipboardData: { files: [image] } }), false);
  await waitFor("thumbnail", () => modal.querySelector("[data-task-staged-thumb]"));
  const preview = modal.querySelector('[aria-label="预览 screen.png"]');
  assert.ok(preview);
  env.click(preview);
  const viewer = await waitFor("preview", () => modal.querySelector('[aria-label="全屏预览 screen.png"]'));
  assert.equal(viewer.querySelector("img").src, `data:image/png;base64,${bytes.toString("base64")}`);
  env.fire(viewer, "keydown", { key: "Escape" });
  await waitFor("preview closed", () => !modal.querySelector('[aria-label="全屏预览 screen.png"]'));
  assert.equal(env.findByAttribute("data-task-publish-modal", "true"), modal);
  assert.match(modal.textContent, /1\/6/);
});
