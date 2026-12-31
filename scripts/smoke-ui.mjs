import "../test/support/isolated-env.mjs";
import { recordTaskWorkerReply } from "@herdr-bots/collab/task-workers";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import test from "node:test";
import { parseArgs } from "node:util";
import { createSessionProvider } from "@herdr-bots/board/runner";
import { chromium } from "playwright-core";
import { attachTestEnv, onBoardCleanup, startController } from "../test/support/board-server.ts";
import { callJson, localFixture } from "../test/support/task-handoff.ts";
import { seedTaskTrace } from "../test/support/task-trace.ts";

const { values } = parseArgs({ options: { "shots-dir": { type: "string" } } });
const shotsDir = values["shots-dir"];

async function shot(page, name) {
  if (shotsDir) await page.screenshot({ path: join(shotsDir, `${name}.png`), animations: "disabled" });
}

async function openBoard(t, browser, { home, fake }) {
  const { info } = await startController(t, {
    home, hcEnabled: true, livenessEnabled: false, sessionProvider: createSessionProvider(),
    env: attachTestEnv(fake, {
      FAKE_HC_CONNECT_EVENTS: "1", FAKE_HC_RUN_SKIP_EXEC: "1",
      // Use fake-hc's finite CLI observer so the drawer can reach its final snapshot.
      FAKE_HC_CONNECT_ATTACH_ERROR: "finished",
    }),
    catalogExecutor: () => ({ status: 0, stdout: "[]", stderr: "" }),
    launchExecutor: () => assert.fail("Unexpected agent launch"),
  });
  assert.notEqual(new URL(info.url).port, "4317");
  t.diagnostic(`Board ${info.url}`);
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, serviceWorkers: "block" });
  page.setDefaultTimeout(10000);
  const errors = { console: [], page: [], requests: [] };
  page.on("console", message => {
    if (message.type() === "error") errors.console.push(message.text().split("?")[0]);
  });
  page.on("pageerror", error => errors.page.push(error.message));
  page.on("requestfailed", request => errors.requests.push([new URL(request.url()).pathname, request.failure()?.errorText]));
  page.on("response", response => {
    if (response.status() >= 400) errors.requests.push([new URL(response.url()).pathname, response.status()]);
  });
  onBoardCleanup(t, () => {
    t.diagnostic(`console errors=${errors.console.length}, page errors=${errors.page.length}, request failures=${errors.requests.length}`);
    assert.deepEqual(errors, { console: [], page: [], requests: [] });
  });
  onBoardCleanup(t, () => page.close());
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== info.url) return route.abort();
    if (url.pathname === "/api/terminals/stream" && url.searchParams.get("id") === "t-review") {
      // Buffer the real response so EventSource.close() on the end event cannot race HTTP EOF.
      const response = await route.fetch({ maxRedirects: 0, timeout: 10000 });
      return route.fulfill({ response });
    }
    return route.continue();
  });
  await page.goto(`${info.url}/?token=${encodeURIComponent(info.token)}`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-sse-status="connected"]').waitFor();
  await page.locator('[data-nav-label="任务"]').click();
  return { page, info };
}

function seedBoard({ home, second, fake }) {
  const { task, member } = seedTaskTrace(home, fake);
  const { terminal } = member;
  const { run } = terminal.labels;
  fake.update(state => {
    for (const scope of ["layout", "tests", "bundle"]) {
      const id = randomUUID();
      state.terminals.push({
        ...terminal, address: `t-${scope}`, state: "finished",
        labels: { ...terminal.labels, scope, "bots.launch_id": id },
        argv: terminal.argv.map(arg => arg === terminal.labels["bots.launch_id"] ? id : arg),
      });
    }
    for (const owner of ["t-lead", "t-review"]) {
      for (const job of ["lint", "types", "unit", "audit", "build", "smoke"]) {
        state.terminals.push({
          address: `${owner}-${job}`, state: job === "smoke" ? "live" : "finished",
          labels: { kind: "job", job, owner, run },
        });
      }
    }
    for (const [address, cwd] of [["t9911", home], ["t9912", second]]) {
      state.terminals.push({
        address, cwd, state: "live", status: { app: "pi", state: "idle" },
        labels: { kind: "agent", bot: "supervisor", role: "supervisor", "bots.home": home, mode: "rw" },
      });
    }
  });
  return task;
}

async function checkSidebar(page) {
  const sidebar = page.getByRole("complementary", { name: "导航与工作区" });
  const toggle = sidebar.locator('[data-accordion="workspaces"]');
  const workspaces = sidebar.locator("[data-workspace-nav]");
  await workspaces.first().waitFor();
  assert.equal(await workspaces.count(), 2);
  await toggle.click();
  await workspaces.first().waitFor({ state: "hidden" });
  await shot(page, "sidebar");
  await toggle.click();
  await workspaces.first().waitFor();
}

async function checkPicker(page, kind) {
  await page.locator(`[data-task-${kind}-open]:visible`).first().click();
  const panel = page.locator(kind === "publish" ? "[data-task-publish-modal]" : "[data-task-handoff-panel]");
  const running = panel.locator('[data-handler-terminal="t9912"]');
  const launch = panel.getByRole("combobox");
  await running.waitFor();
  await launch.waitFor();
  assert.match(await running.innerText(), /supervisor[\s\S]*借用自/);
  assert.match(await launch.innerText(), /^\+ 启动新 Handler/);
  assert.equal(await launch.getAttribute("aria-expanded"), "false");
  assert.ok((await running.boundingBox()).y < (await launch.boundingBox()).y);
  await running.click();
  assert.equal(await running.getAttribute("aria-pressed"), "true");
  await shot(page, `${kind}-running`);
  await launch.click();
  const router = panel.locator('[data-task-handler-group="default"]').getByRole("option", { name: /router/ });
  await router.waitFor();
  await shot(page, `${kind}-new`);
  await router.click();
  assert.match(await launch.innerText(), /router/);
  assert.equal(await running.getAttribute("aria-pressed"), "false");
  await panel.locator(`[data-task-${kind}-close]`).click();
  await panel.waitFor({ state: "hidden" });
}

async function checkFollowup(page) {
  const input = page.getByRole("textbox", { name: "追信息" });
  const submit = page.locator("[data-task-followup-submit]");
  assert.match(await submit.getAttribute("title"), /Enter 发送.*Shift \+ Enter 换行/);
  const message = "Review the trace";
  await input.fill(message);
  await input.press("Shift+Enter");
  assert.equal(await input.inputValue(), `${message}\n`);
  assert.ok(await submit.isEnabled());
  await shot(page, "details");
  await input.press("Enter");
  await page.locator("[data-task-timeline]").getByText(message, { exact: true }).waitFor();
  await page.locator("[data-task-followup-input]:placeholder-shown").waitFor();
}

async function checkTrace(page, history) {
  const tree = page.locator('[data-task-floor-terminal="t-lead"]');
  const summary = tree.getByRole("button", {
    name: history ? "含 5 个子 Agent · 13 个作业" : "已结束 3 个子 Agent · 5 个作业", exact: true,
  });
  const member = tree.locator('[data-team-node="t-review"]');
  const toggle = member.getByRole("button", { name: /t-review 执行步骤和子项/ });
  const nodes = tree.locator("[data-team-node]");
  const topJob = tree.locator('[data-team-node="t-lead-smoke"]');
  await summary.waitFor();
  assert.equal(await summary.getAttribute("aria-expanded"), "false");
  assert.equal(await nodes.count(), history ? 0 : 2);
  if (!history) {
    await topJob.waitFor();
    await member.getByText(/1 个作业运行中/).waitFor();
  }
  await tree.scrollIntoViewIfNeeded();
  await shot(page, history ? "trace-archive" : "trace-live");
  await summary.click();
  await tree.locator('[data-team-node="t-layout"]').waitFor();
  assert.equal(await summary.getAttribute("aria-expanded"), "true");
  assert.equal(await nodes.count(), 10);
  assert.equal(await topJob.locator("[data-team-toggle]").count(), 0);
  assert.match(await toggle.innerText(), history ? /已结束/ : /执行中/);
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  await toggle.click();
  const step = member.getByText("Step from t-review", { exact: true });
  await step.waitFor();
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  const nested = member.getByRole("button", { name: history ? "已结束 1 个子 Agent · 6 个作业" : "已结束 5 个作业" });
  assert.equal(await nested.getAttribute("aria-expanded"), "false");
  if (!history) await member.locator('[data-team-node="t-review-smoke"]').waitFor();
  await tree.scrollIntoViewIfNeeded();
  await shot(page, history ? "trace-history" : "trace-expanded");
  if (!history) await summary.click();
  await nested.click();
  await member.locator('[data-team-node="t-review-lint"]').waitFor();
  assert.equal(await member.locator("[data-team-node]").count(), 7);
  await member.getByRole("button", { name: /展开 t-child 执行步骤/ }).click();
  await member.getByText("Step from t-child", { exact: true }).waitFor();
  if (history) await member.getByRole("button", { name: "已结束 1 个作业" }).click();
  const job = tree.locator('[data-team-node="t-job"]');
  await job.waitFor();
  assert.equal(await job.locator("[data-team-toggle]").count(), 0);
  await member.scrollIntoViewIfNeeded();
  await shot(page, history ? "trace-history-jobs" : "trace-live-jobs");
  await toggle.click();
  await step.waitFor({ state: "hidden" });
}

async function checkDrawer(page) {
  await page.locator('[data-task-participant-terminal="t-review"]').click();
  const drawer = page.locator("[data-terminal-drawer]");
  const labels = drawer.getByRole("button", { name: "终端标签" });
  const tooltip = drawer.getByRole("tooltip", { includeHidden: true });
  await drawer.getByText(/hc read t-review · [1-9]\d* lines/).waitFor();
  await labels.waitFor();
  assert.ok(await tooltip.isHidden());
  await labels.hover();
  await tooltip.getByText("reviewer", { exact: true }).waitFor();
  await tooltip.getByText("crew", { exact: true }).waitFor();
  await shot(page, "terminal-labels");
  const close = drawer.getByRole("button", { name: "关闭终端检视器" });
  await close.hover();
  await tooltip.waitFor({ state: "hidden" });
  await close.click();
  await drawer.waitFor({ state: "hidden" });
}

async function checkQueuedAsk(page, info, task) {
  const response = await callJson(info, `/api/tasks/${task.id}/asks`, {
    method: "POST",
    body: {
      title: "确认发布方案", actor: { hcTerminalId: "t9911", agent: true },
      fields: [{ name: "decision", label: "发布意见", type: "text", required: true }],
    },
  });
  assert.equal(response.status, 200, response.text);
  const { id } = response.item;
  const nav = label => page.locator(`[data-nav-label="${label}"]`);
  const row = page.locator(`button[data-item-key$="|${id}"]`);
  await nav("待处理").click();
  await row.waitFor();
  assert.equal(await nav("待处理").textContent(), "待处理1");
  await page.locator(`#f-${id}-0`).fill("可以发布");
  await page.getByRole("button", { name: "提交回答并回传" }).click();
  await row.waitFor({ state: "detached" });
  assert.equal(await page.locator('[data-accordion="inbox"]').textContent(), "收件箱");
  assert.equal(await nav("待处理").textContent(), "待处理");
  assert.equal(await nav("投递异常").textContent(), "投递异常");
  assert.equal(await nav("已归档").textContent(), "已归档1");
  await shot(page, "ask-inbox");
  await nav("投递异常").click();
  assert.equal(await row.count(), 0);
  const waiting = "排队等待 t9911 空闲后自动投递（当前 working）";
  await nav("已归档").click();
  await row.getByText("投递中").waitFor();
  const detail = page.locator(`div[data-item-key$="|${id}"]`);
  await detail.getByText(waiting).waitFor();
  assert.doesNotMatch(await detail.innerText(), /尝试 0 次/);
  await shot(page, "ask-archive");
  await nav("全部").click();
  await row.getByText("投递中").waitFor();
  await detail.getByRole("button", { name: /查看任务/ }).click();
  const card = page.locator(`[data-task-timeline] [data-task-ask-card="${id}"]`);
  await card.getByText(waiting).waitFor();
  assert.doesNotMatch(await card.innerText(), /尝试 0 次/);
  await card.scrollIntoViewIfNeeded();
  await shot(page, "ask-timeline");
}

async function retireTeam(info, fixture, task) {
  recordTaskWorkerReply({ home: fixture.home, taskId: task.id, terminalId: "t-lead" }, "result", "Complete");
  const team = ["t-lead-smoke", "t-review-smoke", "t-job", "t-child", "t-review", "t-lead"];
  for (const id of team) {
    for (const action of ["kill", "rm"]) {
      const response = await callJson(info, `/api/terminals/${action}`, { method: "POST", body: { id } });
      assert.equal(response.status, 200, response.text);
    }
  }
  assert.ok(fixture.fake.readState().terminals.every(terminal => !team.includes(terminal.address)));
}

await test("Board UI in system Chrome", async t => {
  const fixture = localFixture(t);
  const task = seedBoard(fixture);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true,
    args: ["--no-proxy-server", "--disable-background-networking"],
  });
  t.after(() => browser.close());
  t.diagnostic(`Chrome ${browser.version()}`);
  let retired = false;
  await t.test("sidebar, tasks, publish, follow-up, handoff, team trace and terminal labels", async live => {
    const { page, info } = await openBoard(live, browser, fixture);
    const card = page.locator(`[data-task-card="${task.id}"]`);
    await card.waitFor();
    assert.equal(await card.locator("[data-task-card-title]").innerText(), task.title);
    await checkSidebar(page);
    await shot(page, "tasks");
    await checkPicker(page, "publish");
    await card.click();
    assert.equal(await page.locator("[data-task-detail-title]").innerText(), task.title);
    await checkFollowup(page);
    await checkPicker(page, "handoff");
    await checkTrace(page, false);
    await checkDrawer(page);
    await page.close();
    await retireTeam(info, fixture, task);
    retired = true;
  });
  if (!retired) return;
  await t.test("team history after restart and queued Ask for a busy Owner", async history => {
    fixture.fake.update(state => {
      state.terminals.find(entry => entry.address === "t9911").status = { app: "pi", state: "working" };
    });
    const { page, info } = await openBoard(history, browser, fixture);
    await page.locator(`[data-task-card="${task.id}"]`).click();
    await checkTrace(page, true);
    await checkQueuedAsk(page, info, task);
  });
});
