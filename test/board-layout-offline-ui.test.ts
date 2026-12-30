import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { createOfflineUi, openFilesView, sleep, waitFor } from "./support/offline-ui-harness.mjs";

test("offline UI closes the remounted browser before Board stops and removes the workspace last", async t => {
  const fixture = await createOfflineUi(t);
  const previous = fixture.env;
  const env = await fixture.remount();
  const late: string[] = [];
  previous.window.setTimeout(() => late.push("poll"), 0);
  previous.setReconnectDelay(0);
  previous.scheduleReconnect(() => late.push("reconnect"));
  await sleep(0);
  assert.deepEqual(late, []);

  let atStop: { browserClosed: boolean; workspaceExists: boolean } | undefined;
  fixture.controller.addStopHook(() => {
    atStop = { browserClosed: env.document.defaultView === null, workspaceExists: existsSync(fixture.work) };
  });
  t.after(() => {
    assert.deepEqual(atStop, { browserClosed: true, workspaceExists: true });
    assert.equal(existsSync(fixture.root), false);
  });
});

function paddingClasses(element: Element) {
  return element.classList.value.split(/\s+/).filter(token => /(?:^|:)p[xytrbl]?-/.test(token)).sort();
}

function assertFlushPane(list: Element) {
  const label = list.getAttribute("aria-label");
  const content = list.closest('[data-page-content="true"]');
  assert.ok(content?.classList.contains("w-full"), `${label} fills the available width`);
  let wrapper = list.parentElement;
  while (wrapper && wrapper.parentElement?.localName !== "main") {
    assert.doesNotMatch(wrapper.classList.value, /(?:^|\s|:)(?:max-w-|m[xytrbl]?-|p[xytrbl]?-|rounded|border\b)/, `${label} reaches the page edges`);
    wrapper = wrapper.parentElement;
  }
  assert.ok(wrapper, `${label} is inside the main page`);
  assert.deepEqual(paddingClasses(wrapper), ["p-0"], `${label} has zero outer padding at every breakpoint`);
  assert.ok(wrapper.classList.contains("h-full"), `${label} fills the available height`);
}

test("inbox, artifacts and workspace files fill the page up to the sidebar and header", async t => {
  const { env } = await createOfflineUi(t);
  const list = (label: string) => waitFor(label, () => env.findByAttribute("aria-label", label));
  assertFlushPane(await list("待决收件箱"));
  env.click(env.findByAttribute("data-nav-label", "制品"));
  assertFlushPane(await list("制品列表"));
  await openFilesView(env);
  assertFlushPane(await list("工作区文件树"));
});

test("terminal header offers all labels on hover and focus only for labeled terminals", async t => {
  const fixture = await createOfflineUi(t);
  fixture.fake.update(state => {
    state.terminals.find(entry => entry.address === "t9933").labels = {};
  });
  const env = await fixture.remount();
  env.click(await waitFor("terminals", () => env.findByAttribute("data-nav-label", "终端")));
  const open = async (name: string) => {
    env.click(await waitFor(name, () => env.findByAttribute("aria-label", `查看终端 ${name}`)));
    return waitFor("drawer", () => env.findByAttribute("data-terminal-drawer", "true"));
  };
  const drawer = await open("ql-beta");
  const button = drawer.querySelector('header button[aria-label="终端标签"]');
  assert.ok(button);
  const tooltip = drawer.querySelector('[role="tooltip"]');
  assert.ok(tooltip?.id);
  assert.equal(button.getAttribute("aria-describedby"), tooltip.id);
  assert.ok(button.closest(".group")?.contains(tooltip));
  for (const token of ["hidden", "group-hover:grid", "group-focus-within:grid"]) {
    assert.ok(tooltip.classList.contains(token), token);
  }
  assert.deepEqual(tooltip.querySelectorAll("dt").map(node => node.textContent), ["kind", "bot", "mode"]);
  assert.deepEqual(tooltip.querySelectorAll("dd").map(node => node.textContent), ["agent", "beta", "rw"]);
  env.click(env.findByAttribute("aria-label", "关闭终端检视器"));
  await waitFor("drawer closes", () => !env.root.contains(drawer));
  const unlabeled = await open("ql-alpha");
  assert.equal(unlabeled.querySelector('[aria-label="终端标签"]'), null);
  assert.equal(unlabeled.querySelector('[role="tooltip"]'), null);
});

test("card pages and the terminal keep their centered content and responsive padding", async t => {
  const { env } = await createOfflineUi(t);
  const checkPage = (top: string, bottom: string) => {
    const content = env.findByAttribute("data-page-content", "true");
    assert.ok(content.classList.contains("mx-auto"));
    assert.ok(content.classList.contains("max-w-[1240px]"));
    assert.deepEqual(paddingClasses(content.parentElement), ["px-[22px]", top, bottom, "max-[820px]:px-[14px]"].sort());
  };

  await openFilesView(env);
  for (const tab of ["assets", "runs"]) {
    env.click(env.findByAttribute("data-workspace-tab", tab));
    await waitFor(tab, () => env.findByAttribute("data-workspace-panel", tab));
    checkPage("pt-1.5", "pb-6");
  }
  env.click(env.findByAttribute("data-nav-label", "任务"));
  await waitFor("tasks", () => env.findByAttribute("data-tasks-viewport", "true"));
  checkPage("pt-4", "pb-20");
  env.click(env.findByAttribute("data-nav-label", "终端"));
  await waitFor("terminal tree", () => env.findByAttribute("data-terminal-view-mode", "tree"));
  checkPage("pt-5", "pb-[72px]");
});
