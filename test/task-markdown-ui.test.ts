import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { buildSync } from "esbuild";
import { createBrowserEnv, mountApp } from "./support/minimal-dom.mjs";

const appJs = buildSync({
  stdin: {
    resolveDir: import.meta.dirname,
    contents: `
      import { h, render } from 'preact';
      import { TaskDetailPage } from '@herdr-bots/board-ui/app/ui/TaskDetailPage';
      window.showTask = task => render(h(TaskDetailPage, { task, items: [] }), document.getElementById('app-root'));
    `,
  },
  jsx: "automatic", jsxImportSource: "preact", bundle: true, write: false,
}).outputFiles[0].text;

const at = "2026-01-01T00:00:00Z";
const task = {
  id: "task-demo", title: "Demo", status: "done", createdAt: at, cwd: "/demo",
  roles: [], timeline: [], files: [],
};

function browser(t: TestContext) {
  const env = createBrowserEnv({ baseUrl: "http://localhost", token: "demo", appJs });
  t.after(() => env.close());
  return env;
}

test("task details render safe Markdown in the prompt, messages, reports, closure and floor conclusion without layout", async t => {
  const env = browser(t);
  const { showTask } = await mountApp(env);
  const events = [
    { kind: "message", channel: "user", text: "**follow-up**", attachments: [{ name: "notes.md", storageName: "notes.md" }] },
    { kind: "message", channel: "owner", text: "**progress**" },
    { kind: "message", channel: "worker", text: "**worker**" },
    { kind: "reply", outcome: "blocked", text: "**blocked**" },
    { kind: "reply", outcome: "result", text: "**report**" },
    { kind: "done", text: "**closed**" },
  ];
  showTask({
    ...task,
    prompt: "# Prompt\n\n- `code` [docs](https://example.org) [bad](javascript:alert)\n\n<img onerror=alert(1)>",
    roles: [{ role: "owner", active: true, name: "router", epoch: 1, session: "per-task", terminalId: null, workspace: "/demo" }],
    timeline: events.map((event, i) => ({ ...event, at, id: `ev-${i}`, taskId: task.id, epoch: 1, name: "router" })),
  });
  const prompt = env.querySelector("section .md-doc");
  assert.equal(prompt?.querySelector("h1")?.textContent, "Prompt");
  assert.equal(prompt.querySelector("li code")?.textContent, "code");
  assert.equal(prompt.querySelector("img"), null);
  assert.equal(prompt.querySelectorAll("a").length, 1);
  assert.equal(prompt.querySelector("a").getAttribute("rel"), "noopener noreferrer");
  assert.deepEqual(env.queryAll("[data-task-event] strong").map(node => node.textContent),
    ["follow-up", "progress", "worker", "blocked", "report", "closed"]);
  assert.equal(env.querySelector("[data-task-floor-conclusion] strong")?.textContent, "closed");
  assert.ok(env.querySelector('[data-task-attachment="notes.md"]'));
  assert.equal(env.queryAll("[data-task-timeline] button[aria-expanded]").length, 0);
});

test("task Markdown clips at three rendered lines, toggles and remeasures on resize or replacement", async t => {
  const env = browser(t);
  const computed = env.globals.getComputedStyle;
  env.globals.getComputedStyle = element => ({ ...computed(element), lineHeight: "20.5px" });
  type Box = { clientHeight: number };
  const observers = new Map<Box, () => void>();
  const resize = (height: number) => {
    for (const [element, notify] of observers) {
      element.clientHeight = height;
      notify();
    }
  };
  env.ResizeObserver = class {
    callback: () => void;
    targets = new Set<Box>();
    constructor(callback: () => void) { this.callback = callback; }
    observe(target: Box) {
      this.targets.add(target);
      observers.set(target, this.callback);
    }
    disconnect() { for (const target of this.targets) observers.delete(target); }
  };
  const { showTask } = await mountApp(env);
  showTask({ ...task, prompt: "Long wrapped paragraph" });
  const toggle = () => env.querySelector("section button[aria-expanded]");
  const limit = () => env.querySelector("section .md-compact").style.maxHeight;
  for (const height of [21, 62]) {
    resize(height);
    await Promise.resolve();
    assert.equal(toggle(), null);
    assert.equal(limit(), "");
  }
  resize(82);
  await Promise.resolve();
  assert.equal(toggle()?.textContent, "展开全文");
  assert.equal(toggle().getAttribute("aria-expanded"), "false");
  assert.equal(limit(), "61.5px");
  env.click(toggle());
  await Promise.resolve();
  assert.equal(toggle().textContent, "收起");
  assert.equal(toggle().getAttribute("aria-expanded"), "true");
  assert.equal(limit(), "");
  env.click(toggle());
  await Promise.resolve();
  assert.equal(limit(), "61.5px");
  env.click(toggle());
  await Promise.resolve();
  showTask({ ...task, prompt: "1\n2\n3\n[more](https://example.org)" });
  await Promise.resolve();
  assert.equal(toggle().getAttribute("aria-expanded"), "false");
  const link = env.querySelector("section a");
  link.getBoundingClientRect = () => ({ bottom: 80 });
  env.querySelector("section .md-compact").getBoundingClientRect = () => ({ bottom: 61.5 });
  env.fire(link, "focusin");
  await Promise.resolve();
  assert.equal(toggle().getAttribute("aria-expanded"), "true", "keyboard focus reveals a clipped link");
  resize(62);
  await Promise.resolve();
  assert.equal(toggle(), null);
});
