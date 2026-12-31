import assert from "node:assert/strict";
import { useTaskContext } from "@herdr-bots/collab/task-context";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import type { TaskMessageEvent, TaskTimelineEvent } from "@herdr-bots/protocol/tasks";
import { api, setupHandlers, writeBot } from "./support/task-feed-ui.ts";
import { createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";

const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("task-feed-ui-png"),
]);

function uploadFile(name: string, type: string, bytes: Buffer) {
  return {
    name,
    type,
    size: bytes.length,
    async arrayBuffer() {
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
  };
}

async function openTasks(fixture: Awaited<ReturnType<typeof createOfflineUi>>) {
  const { env } = fixture;
  await waitFor("tasks nav", () => env.findAll(env.root, element =>
    element.getAttribute("data-nav-label") === "任务")[0]);
  env.click(env.findAll(env.root, element => element.getAttribute("data-nav-label") === "任务")[0]);
  await waitFor("tasks workspace", () => env.findByAttribute("data-tasks-workspace", "true"));
  return env.findByAttribute("data-task-feed", "true");
}

async function openPublish(fixture: Awaited<ReturnType<typeof createOfflineUi>>) {
  const { env } = fixture;
  const button = await waitFor("publish button", () => env.findByAttribute("data-task-publish-open", "true"));
  env.click(button);
  const modal = await waitFor("publish modal", () => env.findByAttribute("data-task-publish-modal", "true"));
  return modal;
}

async function setInput(env: Awaited<ReturnType<typeof createOfflineUi>>["env"], element: Element, value: string) {
  Object.assign(element, { value });
  env.fire(element, "input", { bubbles: true });
  await new Promise(resolve => setTimeout(resolve, 0));
}

async function createTask(fixture: Awaited<ReturnType<typeof createOfflineUi>>, body: Record<string, unknown>) {
  const response = await api(fixture, "/api/tasks", { method: "POST", body });
  assert.equal(response.status, 200, response.text);
  return response.task;
}

test("publish modal explains an empty catalog and blocks task creation", async t => {
  const fixture = await createOfflineUi(t);
  const { env } = fixture;
  await openTasks(fixture);
  const modal = await openPublish(fixture);
  await waitFor("scan completed", () => modal.textContent.includes("没有可用的 Handler"));
  assert.equal(env.findByAttribute("data-task-handler-select", "true")!.disabled, true);
  assert.match(modal.textContent, /没有可用的 Handler/);
  await setInput(env, env.findByAttribute("data-task-title-input", "true")!, "无处理器任务");
  const submit = env.findByAttribute("data-task-publish-submit", "true")!;
  assert.equal(submit.disabled, true);
  env.click(submit);
  assert.deepEqual((await api(fixture, "/api/tasks")).tasks, []);
  assert.equal(fixture.launchCalls.length, 0);
});

test("keyboard selection distinguishes same-name workspaces and handlers and restores the chosen source", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work: home } = fixture;
  const { second } = await setupHandlers(fixture, join("archive", "work"));
  await openTasks(fixture);
  const modal = await openPublish(fixture);
  const trigger = modal.querySelector('[role="combobox"]')!;
  const hint = modal.querySelector('[data-task-handler-hint]')!;
  await waitFor("default selection", () => trigger.value === `${home}::router`);
  assert.equal(hint.textContent, `work默认(${home}) · 默认路由 · routing`);
  const press = (key: string) => env.fire(trigger, "keydown", { key, bubbles: true, cancelable: true });
  const active = () => env.findById(trigger.getAttribute("aria-activedescendant"))?.getAttribute("data-handler-option");
  press("Enter");
  await waitFor("default highlighted", () => active() === `${home}::router`);
  const groups = modal.querySelectorAll('[role="group"]');
  assert.deepEqual(groups.map(group => env.findById(group.getAttribute("aria-labelledby")).textContent), [
    `work默认(${home})`, `work(${second})`,
  ]);
  press("End");
  await waitFor("last borrowed option highlighted", () => active() === `${home}::supervisor::${second}`);
  press("Escape");
  await waitFor("picker dismissed", () => trigger.getAttribute("aria-expanded") === "false");
  assert.equal(trigger.value, `${home}::router`);
  assert.equal(env.findByAttribute("data-task-publish-modal", "true"), modal);
  press("ArrowDown");
  await waitFor("next option highlighted", () => active() === `${home}::supervisor`);
  press("ArrowDown");
  await waitFor("other workspace highlighted", () => active() === `${second}::router`);
  press(" ");
  await waitFor("second router selected", () => trigger.value === `${second}::router`);
  assert.equal(hint.textContent, `work(${second}) · 第二工作区路由 · routing`);
  press("Escape");
  await waitFor("publish modal dismissed", () => !env.findByAttribute("data-task-publish-modal", "true"));
  const reopened = await openPublish(fixture);
  await waitFor("second router restored", () => reopened.querySelector('[role="combobox"]')?.value === `${second}::router`);
  await setInput(env, reopened.querySelector('[data-task-title-input]')!, "同名工作区");
  env.click(reopened.querySelector('[data-task-publish-submit]')!);
  await waitFor("task submitted", () => !env.findByAttribute("data-task-publish-modal", "true"));
  const [task] = (await api(fixture, "/api/tasks")).tasks;
  const owner = task.roles.find(role => role.role === "owner" && role.active);
  assert.deepEqual([owner.name, owner.workspace], ["router", second]);
});

test("publish modal discovers live handlers, uploads and pastes attachments and launches the chosen handler", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400 });
  const { env, work: home } = fixture;
  const { second } = await setupHandlers(fixture);
  await openTasks(fixture);

  for (const key of ["all", "waiting", "live", "done"]) {
    assert.ok(env.findByAttribute("data-task-filter", key), `missing task filter ${key}`);
  }
  const tabLabels = ["all", "waiting", "live", "done"].map(key =>
    env.findByAttribute("data-task-filter", key)!.textContent.trim());
  assert.deepEqual(tabLabels, ["全部", "待审批", "进行中", "已完成"]);

  let modal = await openPublish(fixture);
  assert.match(modal.textContent, /Ctrl\+V/);
  const handlerSelect = await waitFor("handler selected", () => {
    const trigger = env.findByAttribute("data-task-handler-select", "true");
    return trigger?.value === `${home}::router` ? trigger : null;
  });
  assert.match(handlerSelect.textContent, /\+ 启动新 Handler.*router \(ro · 按任务\)/);
  env.click(handlerSelect);
  const defaultGroup = await waitFor("default handler group", () => env.findByAttribute("data-task-handler-group", "default"));
  const otherGroup = await waitFor("other handler group", () => env.findByAttribute("data-task-handler-group", "other"));
  const defaultLabel = env.findById(defaultGroup.getAttribute("aria-labelledby")!);
  assert.equal(defaultLabel.textContent, "work默认");
  assert.equal(defaultLabel.querySelector("span")!.textContent, "默认");
  assert.equal(env.findById(otherGroup.getAttribute("aria-labelledby")!).textContent, "herdr-second");
  assert.equal(otherGroup.querySelector('[role="option"]')!.textContent, "router (ro · 常驻)");
  assert.ok(defaultGroup.querySelector(`[data-handler-option="${home}::router"]`));
  assert.ok(defaultGroup.querySelector(`[data-handler-option="${home}::supervisor"]`), "default supervisor option is grouped");
  assert.ok(otherGroup.querySelector(`[data-handler-option="${second}::worker"]`), "second workspace handler is grouped");
  assert.ok(otherGroup.querySelector(`[data-handler-option="${second}::router"]`), "same-name router keeps workspace identity");
  assert.match(modal.textContent, /选择已注册工作区的 Handler 处理此任务/);
  assert.doesNotMatch(modal.textContent, /自动路由/);
  assert.equal(handlerSelect.value, `${home}::router`, "first available handler selected");
  assert.equal(modal.querySelectorAll('[role="option"]').length, 6, "four own and two borrowed options");
  env.click(env.findByAttribute("data-task-publish-close", "true")!);
  await waitFor("publish modal closed", () => env.findByAttribute("data-task-publish-modal", "true") === null);

  writeBot(second, "fresh", {
    description: "实时扫描处理器",
    taskHandler: { session: "per-task", capabilities: ["release"] },
  });
  modal = await openPublish(fixture);
  const reopenedSelect = await waitFor("reopened handler", () => {
    const trigger = env.findByAttribute("data-task-handler-select", "true");
    return trigger?.value === `${home}::router` ? trigger : null;
  });
  env.click(reopenedSelect);
  await waitFor("fresh handler discovered on reopen", () =>
    modal.querySelector(`[data-handler-option="${second}::fresh"]`));

  env.click(modal.querySelector(`[data-handler-option="${second}::worker"]`)!);
  await waitFor("worker handler selected", () => reopenedSelect.value === `${second}::worker`);
  await setInput(env, env.findByAttribute("data-task-title-input", "true")!, "带附件任务");
  const promptInput = env.findByAttribute("data-task-prompt-input", "true")!;
  await setInput(env, promptInput, "请检查上传文件与截图");

  const fileInput = env.findByAttribute("data-task-attachment-input", "true")!;
  assert.ok(fileInput, "publish modal exposes a file input");
  const reportText = "hello attachment\n";
  Object.assign(fileInput, { files: [uploadFile("report.txt", "text/plain", Buffer.from(reportText, "utf8"))] });
  env.fire(fileInput, "change", { bubbles: true });
  await waitFor("uploaded attachment staged", () => env.findAll(
    env.root, element => element.hasAttribute("data-task-staged-attachment"),
  ).length === 1);

  env.fire(promptInput, "paste", {
    bubbles: true,
    cancelable: true,
    clipboardData: { files: [uploadFile("screenshot.png", "image/png", PNG_BYTES)], items: [] },
  });
  await waitFor("pasted screenshot staged", () => env.findAll(
    env.root, element => element.hasAttribute("data-task-staged-attachment"),
  ).length === 2);
  const stagedNames = env.findAll(env.root, element => element.hasAttribute("data-task-staged-attachment"))
    .map(element => element.getAttribute("data-task-staged-attachment"));
  assert.deepEqual(stagedNames, ["report.txt", "screenshot.png"]);
  assert.ok(modal.querySelector('[data-task-staged-thumb="true"]'), "staged image shows a thumbnail preview");

  env.click(env.findByAttribute("data-task-publish-submit", "true")!);
  await waitFor("publish modal closed after submit", () => env.findByAttribute("data-task-publish-modal", "true") === null);
  const cardTitle = await waitFor("uploaded task card", () => env.findAll(
    env.root, element => element.getAttribute("data-task-card-title") === "true"
      && element.textContent?.trim() === "带附件任务",
  )[0]);
  const card = cardTitle.closest("[data-task-card]")!;

  const list = await api(fixture, "/api/tasks");
  const created = list.tasks.find(entry => entry.title === "带附件任务")!;
  assert.ok(created);
  assert.equal(created.source, "board");
  assert.equal(created.status, "working");
  assert.deepEqual(created.files, ["att1-report.txt", "att2-screenshot.png"]);
  const owner = created.roles.find(role => role.role === "owner" && role.active);
  assert.equal(owner.name, "worker");
  assert.equal(owner.workspace, second);
  assert.equal(created.timeline.some(event => event.kind === "owner" && event.name === "router"), false);
  const launch = fixture.launchCalls.at(-1)!;
  assert.equal(launch.target, "worker");
  assert.ok(launch.args.includes("--task-id"));
  assert.ok(launch.args.includes(created.id));

  const filesDir = join(home, ".herdr-bots", "runtime", "board", "tasks", created.id, "files");
  assert.equal(readFileSync(join(filesDir, "att1-report.txt"), "utf8"), reportText);
  assert.deepEqual(readFileSync(join(filesDir, "att2-screenshot.png")), PNG_BYTES);

  const image = card.querySelector("img");
  assert.ok(image, "card shows the first uploaded image as cover");
  const src = image.getAttribute("src") ?? "";
  assert.equal(src, `/api/tasks/${created.id}/files/att2-screenshot.png`);
  const served = await env.fetch(src);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), PNG_BYTES);

  modal = await openPublish(fixture);
  const select = env.findByAttribute("data-task-handler-select", "true") as HTMLButtonElement;
  await waitFor("last selection restored", () => select.value === `${second}::worker`);
  writeBot(second, "worker", { description: "No longer a handler" });
  env.click(modal.querySelector('[title="重新扫描已注册工作区"]')!);
  await waitFor("stale selection replaced", () => select.value === `${home}::router`);
  env.localStorage.setItem = () => { throw new Error("Storage full"); };
  await setInput(env, env.findByAttribute("data-task-title-input", "true")!, "指定路由任务");
  env.click(env.findByAttribute("data-task-publish-submit", "true")!);
  await waitFor("router task card", () => env.findAll(
    env.root, element => element.getAttribute("data-task-card-title") === "true"
      && element.textContent?.trim() === "指定路由任务",
  )[0]);
  const afterRouter = await api(fixture, "/api/tasks");
  const routed = afterRouter.tasks.find(entry => entry.title === "指定路由任务")!;
  assert.equal(routed.status, "working");
  assert.ok(!("route" in routed.timeline[0]));
  const router = routed.roles.find(role => role.role === "owner" && role.active);
  assert.deepEqual([router.name, router.workspace], ["router", home]);
  assert.equal(fixture.launchCalls.at(-1)!.target, "router");

  // Client and server attachment rejections stay visible in the modal and never create a task.
  env.localStorage.getItem = () => { throw new Error("Storage blocked"); };
  modal = await openPublish(fixture);
  const badInput = env.findByAttribute("data-task-attachment-input", "true")!;
  Object.assign(badInput, { files: [uploadFile("page.html", "text/html", Buffer.from("<script></script>"))] });
  env.fire(badInput, "change", { bubbles: true });
  const clientError = await waitFor("client attachment error", () => env.findByAttribute("data-task-publish-error", "true"));
  assert.match(clientError.textContent, /不支持|类型/);
  assert.equal(env.findAll(env.root, element => element.hasAttribute("data-task-staged-attachment")).length, 0);

  const huge = {
    name: "huge.txt",
    type: "text/plain",
    size: 5 * 1024 * 1024 + 1,
    async arrayBuffer() {
      throw new Error("oversized file must be rejected before reading");
    },
  };
  Object.assign(badInput, { files: [huge] });
  env.fire(badInput, "change", { bubbles: true });
  await waitFor("oversized error", () => /5 MiB|大小|限制/.test(
    env.findByAttribute("data-task-publish-error", "true")?.textContent ?? "",
  ));

  Object.assign(badInput, { files: [uploadFile("spoof.png", "image/png", Buffer.from("not a png"))] });
  env.fire(badInput, "change", { bubbles: true });
  await waitFor("spoof staged", () => env.findAll(
    env.root, element => element.hasAttribute("data-task-staged-attachment"),
  ).length === 1);
  await setInput(env, env.findByAttribute("data-task-title-input", "true")!, "坏图片任务");
  env.click(env.findByAttribute("data-task-publish-submit", "true")!);
  const serverError = await waitFor("server attachment error", () => {
    const node = env.findByAttribute("data-task-publish-error", "true");
    return node && /png|type|match/i.test(node.textContent ?? "") ? node : null;
  });
  assert.match(serverError.textContent, /png|type|match/i);
  assert.ok(env.findByAttribute("data-task-publish-modal", "true"), "failed publish keeps the modal open");
  const check = await api(fixture, "/api/tasks");
  assert.equal(check.tasks.some(entry => entry.title === "坏图片任务"), false);
  env.click(env.findByAttribute("data-task-publish-close", "true")!);
  await waitFor("publish modal closed after rejection", () => env.findByAttribute("data-task-publish-modal", "true") === null);
});

test("task feed filters, live SSE updates, masonry columns, page attachments, follow-up and close actions", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400 });
  const { env } = fixture;
  await setupHandlers(fixture);
  await openTasks(fixture);

  const imageTask = await createTask(fixture, {
    title: "图片任务", prompt: "检查截图", handler: "supervisor", workspace: fixture.work,
    attachments: [
      { name: "shot.png", mime: "image/png", data: PNG_BYTES.toString("base64") },
      { name: "notes.md", mime: "text/markdown", data: Buffer.from("Evidence").toString("base64") },
      { name: "after.png", mime: "image/png", data: PNG_BYTES.toString("base64") },
    ],
  });
  const card = await waitFor("image task arrived via SSE", () => env.findAll(
    env.root, element => element.getAttribute("data-task-card") === imageTask.id,
  )[0]);
  assert.ok(card.querySelector("img"));

  const plainTask = await createTask(fixture, {
    title: "纯文本任务", prompt: "只需要文字\n".repeat(250) + "说明末尾", handler: "supervisor", workspace: fixture.work,
  });
  await waitFor("plain task card", () => env.findByAttribute("data-task-card", plainTask.id));

  const waitingTask = await createTask(fixture, {
    title: "待审批任务", prompt: "等待确认", handler: "supervisor", workspace: fixture.work,
  });
  const waitingReply = await api(fixture, `/api/tasks/${waitingTask.id}/reply`, {
    method: "POST", body: { blocked: "需要用户确认", actor: { human: true } },
  });
  assert.equal(waitingReply.status, 200, waitingReply.text);

  const doneTask = await createTask(fixture, {
    title: "已完成任务", prompt: "已经做完", handler: "supervisor", workspace: fixture.work,
  });
  const doneResponse = await api(fixture, `/api/tasks/${doneTask.id}/done`, {
    method: "POST", body: { result: "完成", actor: { human: true } },
  });
  assert.equal(doneResponse.status, 200, doneResponse.text);

  const routerTask = await createTask(fixture, { title: "指定路由任务", handler: "router", workspace: fixture.work });
  for (const id of [waitingTask.id, doneTask.id, routerTask.id]) {
    await waitFor(`task ${id} appears`, () => env.findByAttribute("data-task-card", id), 8000);
  }

  const visibleIds = () => env.findAll(env.root, element => element.hasAttribute("data-task-card"))
    .map(element => element.getAttribute("data-task-card"));
  assert.deepEqual(new Set(visibleIds()), new Set([
    imageTask.id, plainTask.id, waitingTask.id, doneTask.id, routerTask.id,
  ]));

  const clickFilter = async (key: string) => {
    env.click(env.findByAttribute("data-task-filter", key)!);
    await waitFor(`filter ${key} active`, () =>
      env.findByAttribute("data-task-filter", key)!.getAttribute("aria-pressed") === "true");
  };
  await clickFilter("waiting");
  assert.deepEqual(visibleIds(), [waitingTask.id]);
  await clickFilter("live");
  assert.deepEqual(new Set(visibleIds()), new Set([imageTask.id, plainTask.id, routerTask.id]));
  await clickFilter("done");
  assert.deepEqual(visibleIds(), [doneTask.id]);
  await clickFilter("all");

  const columns = env.findAll(env.root, element => element.hasAttribute("data-task-column"));
  assert.equal(columns.length, 4, "wide viewport uses four masonry columns");
  for (const column of columns) {
    assert.ok(column.classList.value.split(/\s+/).includes("flex-col"), "masonry column is a vertical flex stack");
  }
  const columnIds = columns.map(column => column.querySelectorAll("[data-task-card]")
    .map(element => element.getAttribute("data-task-card")));
  assert.equal(columnIds.flat().length, 5);
  assert.ok(columnIds.some(list => list.length > 1), "shortest-column packing fills more than one card per column when possible");

  env.click(env.findByAttribute("data-task-card", imageTask.id)!);
  const detail = await waitFor("image task page", () => env.findByAttribute("data-task-detail-page", "true"));
  const scroll = env.findByAttribute("data-task-detail-scroll", "true")!;
  assert.ok(scroll.contains(env.findByAttribute("data-task-timeline", "true")));
  assert.ok(scroll.contains(env.findByAttribute("data-task-followup-input", "true")));
  assert.equal(detail.querySelector("footer"), null);
  const images = scroll.querySelectorAll('[data-task-detail-image="true"]');
  assert.equal(images.length, 2);
  assert.equal(images[0].getAttribute("src"), `/api/tasks/${imageTask.id}/files/att1-shot.png`);
  assert.equal(scroll.querySelector('[data-task-attachment="att2-notes.md"]')?.getAttribute("href"),
    `/api/tasks/${imageTask.id}/files/att2-notes.md`);
  const owner = detail.querySelector('[data-task-owner-terminal="t9911"]')!;
  assert.ok(owner.querySelector('[data-bot-avatar="supervisor"] svg path'));
  assert.equal(owner.getAttribute("title"), "点击查看终端 t9911");
  assert.equal(owner.querySelector("[data-bot-avatar]")?.getAttribute("title"), "点击查看终端 t9911");
  env.click(detail.querySelector("[data-task-handoff-open]")!);
  await Promise.resolve();
  assert.ok(detail.querySelector("[data-task-handoff-panel]"));
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("Escape closes a newly opened handoff panel", () => !detail.querySelector("[data-task-handoff-panel]"));
  env.click(images[1]);
  await waitFor("second attachment enlarged", () =>
    detail.querySelector('[role="dialog"] img')?.getAttribute("src") === `/api/tasks/${imageTask.id}/files/att3-after.png`);
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("lightbox closed on Escape", () => detail.querySelector('[role="dialog"]') === null);
  assert.ok(env.findByAttribute("data-task-detail-page", "true"));
  assert.match(detail.textContent, /检查截图/);
  assert.doesNotMatch(detail.textContent, /自动路由|跳过 Router|路由中/);
  assert.ok(detail.querySelector('[data-task-event="owner"]'));
  assert.ok(detail.querySelector('[data-task-owner-terminal="t9911"]'), "owner name opens the terminal drawer");

  await useTaskContext(fixture.work, "t9911", imageTask.id);
  await setInput(env, env.findByAttribute("data-task-followup-input", "true")!, "请补充说明");
  env.click(env.findByAttribute("data-task-followup-submit", "true")!);
  const followup = await waitFor("followup timeline message", () => {
    const node = env.findAll(detail, element => element.getAttribute("data-task-event") === "message")[0];
    return node?.textContent.includes("请补充说明") && node.textContent.includes("已投递") ? node : null;
  });
  assert.match(followup.textContent, /已投递|送达|delivered/);
  const afterFollowup = await api(fixture, `/api/tasks/${imageTask.id}`);
  const sentEvent = afterFollowup.task.timeline.filter(event => event.kind === "message").find(event =>
    event.channel === "user" && event.text === "请补充说明");
  assert.equal(sentEvent?.delivery, "delivered");
  const sentLogs = fixture.fake.logs().filter((entry: { cmd: string; text: string; target: string }) => entry.cmd === "send-delivered");
  assert.ok(sentLogs.some((entry: { cmd: string; text: string; target: string }) => String(entry.text).includes("请补充说明")));

  env.click(env.findByAttribute("data-task-back", "true")!);
  env.click(await waitFor("text card", () => env.findByAttribute("data-task-card", plainTask.id)));
  const textDetail = await waitFor("text task page", () => env.findByAttribute("data-task-detail-page", "true"));
  const textScroll = env.findByAttribute("data-task-detail-scroll", "true")!;
  assert.match(textScroll.textContent, /说明末尾/);
  assert.match(textScroll.classList.value, /min-h-0[\s\S]*flex-1[\s\S]*overflow-y-auto/);
  assert.ok(textScroll.contains(env.findByAttribute("data-task-timeline", "true")));
  assert.ok(textScroll.contains(env.findByAttribute("data-task-followup-submit", "true")));
  assert.equal(env.findByAttribute("data-task-detail-image", "true"), null);
  env.click(env.findByAttribute("data-task-done-button", "true")!);
  await waitFor("done event in timeline", () => textDetail.querySelector('[data-task-event="done"]'));
  const closed = await api(fixture, `/api/tasks/${plainTask.id}`);
  assert.equal(closed.task.status, "done");
  assert.match(env.findByAttribute("data-task-followup-submit", "true")!.textContent, /重新打开/);
  await setInput(env, env.findByAttribute("data-task-followup-input", "true")!, "重新打开继续查");
  env.click(env.findByAttribute("data-task-followup-submit", "true")!);
  await waitFor("reopened task returns to working", async () => {
    const res = await api(fixture, `/api/tasks/${plainTask.id}`);
    return res.task.status === "working" ? res.task : null;
  });
  env.click(env.findByAttribute("data-task-back", "true")!);
  await waitFor("feed restored", () => env.findByAttribute("data-task-feed", "true"));
});

test("shared resident follow-ups stay queued until the Owner selects their task", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work, fake } = fixture;
  await setupHandlers(fixture);
  await openTasks(fixture);
  const first = await createTask(fixture, { title: "First", handler: "supervisor", workspace: work });
  const second = await createTask(fixture, { title: "Second", handler: "supervisor", workspace: work });
  env.click(await waitFor("second task card", () => env.findByAttribute("data-task-card", second.id)));
  const detail = await waitFor("second task page", () => env.findByAttribute("data-task-detail-page", "true"));
  const message = (text: string) => env.findAll(detail, node =>
    node.getAttribute("data-task-event") === "message" && node.textContent.includes(text))[0];
  const followups = async () => {
    const response = await api(fixture, `/api/tasks/${second.id}`);
    assert.equal(response.status, 200, response.text);
    const timeline: readonly TaskTimelineEvent[] = response.task.timeline;
    return timeline.filter((event): event is TaskMessageEvent => event.kind === "message" && event.channel === "user");
  };
  const sendFollowup = async (text: string) => {
    await setInput(env, env.findByAttribute("data-task-followup-input", "true")!, text);
    env.click(env.findByAttribute("data-task-followup-submit", "true")!);
    await waitFor(`queued follow-up: ${text}`, () => message(text)?.textContent.includes("排队中"));
    assert.doesNotMatch(message(text).textContent, /已投递/);
  };

  const beforeSelection = "Before selection";
  const otherTask = "While working on First";
  await sendFollowup(beforeSelection);
  const selected = await useTaskContext(work, "t9911", first.id);
  assert.deepEqual(selected.unread.filter(input => input.kind === "TASK_FOLLOWUP"), []);
  await sendFollowup(otherTask);
  const queued = await followups();
  assert.deepEqual(queued.map(event => event.text), [beforeSelection, otherTask]);
  for (const event of queued) {
    assert.equal(event.delivery, "queued");
    assert.equal(event.deliveredAt, undefined);
  }
  const { unread } = await useTaskContext(work, "t9911", second.id);
  assert.deepEqual(unread.filter(input => input.kind === "TASK_FOLLOWUP").map(input => [input.eventId, input.text]),
    queued.map(event => [event.id, event.text]));
  assert.deepEqual((await useTaskContext(work, "t9911", second.id)).unread, []);
  const received = await followups();
  assert.deepEqual(received.map(event => event.id), queued.map(event => event.id));
  const sent = fake.logs().filter(entry => entry.cmd === "send-delivered");
  for (const event of received) {
    assert.equal(event.delivery, "delivered");
    assert.ok(event.deliveredAt);
    assert.ok(!sent.some(entry => entry.text.includes(event.text)));
    await waitFor(`received follow-up: ${event.text}`, () => message(event.text)?.textContent.includes("已投递"));
  }
});

test("task detail offers a smooth return to the bottom only beyond the near-bottom threshold", async t => {
  const fixture = await createOfflineUi(t);
  const { env } = fixture;
  await setupHandlers(fixture);
  await openTasks(fixture);
  const task = await createTask(fixture, { title: "Reading history", handler: "supervisor", workspace: fixture.work });
  env.click(await waitFor("task card", () => env.findByAttribute("data-task-card", task.id)));
  const scroll = await waitFor("task detail", () => env.findByAttribute("data-task-detail-scroll", "true"));
  const button = () => scroll.querySelector('[aria-label="回到底部"]');
  const move = (top: number) => {
    scroll.scrollTop = top;
    env.fire(scroll, "scroll", { bubbles: false });
  };
  const calls: ScrollToOptions[] = [];
  Object.assign(scroll, {
    clientHeight: 400, scrollHeight: 1400,
    scrollTo(options: ScrollToOptions) { calls.push(options); },
  });
  move(1000);
  assert.equal(button(), null);
  move(919);
  const jump = await waitFor("return to bottom", button);
  assert.equal(jump.title, "回到底部");
  env.click(jump);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].behavior, "smooth");
  assert.ok(calls[0].top !== undefined && calls[0].top >= 1000);
  move(920);
  await waitFor("hide near bottom", () => !button());
});

test("task navigation replaces the feed, follows history and retains the filter", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 390 });
  const { env } = fixture;
  await setupHandlers(fixture);
  const task = await createTask(fixture, { title: "导航测试", handler: "supervisor", workspace: fixture.work });
  await openTasks(fixture);
  env.click(env.findByAttribute("data-task-filter", "live")!);
  const card = await waitFor("task card", () => env.findByAttribute("data-task-card", task.id));
  env.findByAttribute("data-tasks-viewport", "true")!.scrollTop = 380;
  env.click(card);
  const title = await waitFor("task title", () => env.findByAttribute("data-task-detail-title", "true"));
  assert.equal(env.window.location.hash, `#task=${task.id}`);
  assert.ok(title.closest("main"));
  assert.equal(title.closest('[role="dialog"]'), null);
  assert.equal(env.findByAttribute("data-task-feed", "true"), null);
  const header = env.findByAttribute("data-page-header", "true")!;
  const back = header.querySelector('[data-task-back="true"]')!;
  assert.ok(header.querySelector('[data-task-handoff-open="true"]'));
  assert.ok(header.querySelector('[data-task-done-button="true"]'));
  env.click(back);
  const retained = () => env.findByAttribute("data-task-filter", "live")?.getAttribute("aria-pressed") === "true";
  await waitFor("return to filtered task feed", retained);
  assert.equal(env.findByAttribute("data-tasks-viewport", "true")!.scrollTop, 380);
  assert.doesNotMatch(env.window.location.hash, /task=/);
  const feedHash = env.window.location.hash;
  const navigate = (hash: string) => {
    env.window.location.hash = hash;
    env.fire(env.window, "hashchange", {});
  };
  navigate(`#task=${task.id}`);
  await waitFor("history reopens task", () => env.findByAttribute("data-task-detail-title", "true"));
  navigate(feedHash);
  await waitFor("history restores feed", retained);
  navigate(`#task=${task.id}`);
  await waitFor("detail reopened", () => env.findByAttribute("data-task-detail-page", "true"));
  env.click(env.findByAttribute("data-nav-label", "任务")!);
  await waitFor("sidebar restores feed", retained);
  assert.doesNotMatch(env.window.location.hash, /task=/);
});

test("narrow viewport reflows the task feed into fewer shortest-first columns", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 700 });
  await setupHandlers(fixture);
  for (const index of [1, 2, 3]) {
    const created = await createTask(fixture, {
      title: `窄屏任务 ${index}`, prompt: `内容 ${index}`, handler: "supervisor", workspace: fixture.work,
    });
    assert.ok(created.id);
  }
  await openTasks(fixture);
  await waitFor("three narrow tasks", () =>
    envCardCount(fixture.env) === 3, 8000);
  const columns = fixture.env.findAll(fixture.env.root, element => element.hasAttribute("data-task-column"));
  assert.equal(columns.length, 2, "narrow viewport uses two masonry columns");
  assert.equal(columns.flatMap(column => column.querySelectorAll("[data-task-card]")).length, 3);
});

test("failed task owner launch surfaces failure state on card and detail page and recovers via retry", async t => {
  let launches = 0;
  const fixture = await createOfflineUi(t, {
    viewportWidth: 1400,
    launchTerminal: () => {
      launches += 1;
      return { terminal: launches === 1 ? "t9951" : "t9911" };
    },
  });
  const { env } = fixture;
  await setupHandlers(fixture);
  fixture.fake.update(state => {
    state.terminals.push({
      address: "t9951",
      name: "task-failed-owner",
      agent: "pi",
      cwd: fixture.work,
      state: "finished",
      status: null,
      exit_code: 127,
      labels: { kind: "agent", bot: "supervisor", delivery: "failed" },
      output: "env: 'pi': No such file or directory\n",
    });
  });

  await openTasks(fixture);
  const task = await createTask(fixture, {
    title: "启动失败任务", prompt: "测试退出码 127 诊断与重试", handler: "supervisor", workspace: fixture.work,
  });
  // Trigger terminal snapshot sync via API refresh so task-terminal-sync picks up t9951 failure.
  const termRes = await api(fixture, "/api/terminals?scope=all");
  assert.equal(termRes.status, 200);

  const card = await waitFor("failed task card badge", () => {
    const node = env.findByAttribute("data-task-card", task.id);
    return node?.querySelector('[data-task-card-failure="true"]') ? node : null;
  }, 8000);
  assert.match(card.textContent, /启动失败/);

  env.click(card);
  const detail = await waitFor("detail failure banner", () =>
    env.findByAttribute("data-task-launch-failure", "true"), 8000);
  assert.match(detail.textContent, /t9951.*delivery=failed.*退出码 127/);
  assert.doesNotMatch(detail.textContent, /No such file or directory/);

  const retryBtn = env.findByAttribute("data-task-retry-button", "true")!;
  assert.ok(retryBtn);
  env.click(retryBtn);
  await waitFor("failure banner cleared after retry", () =>
    env.findByAttribute("data-task-launch-failure", "true") === null, 8000);

  const afterRetry = await api(fixture, `/api/tasks/${task.id}`);
  assert.equal(afterRetry.status, 200);
  const owner = afterRetry.task.roles.find(r => r.role === "owner" && r.active);
  assert.equal(owner?.terminalId, "t9911");
  assert.equal(launches, 2);
});

function envCardCount(env: Awaited<ReturnType<typeof createOfflineUi>>["env"]): number {
  return env.findAll(env.root, (element: Element) => element.hasAttribute("data-task-card")).length;
}
