import assert from "node:assert/strict";
import test from "node:test";
import { createOfflineUi, openFilesView, waitFor } from "./support/offline-ui-harness.mjs";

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
