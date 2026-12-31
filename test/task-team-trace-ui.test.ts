import assert from "node:assert/strict";
import test from "node:test";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { TaskDetailPage } from "@herdr-bots/board-ui/app/ui/TaskDetailPage";
import { readTask } from "@herdr-bots/collab/storage";
import { attachTestEnv, createController, fixture, waitFor } from "./support/board-server.ts";
import { installFakeHc } from "./support/fake-hc.mjs";
import { createBrowserEnv } from "./support/minimal-dom.mjs";
import { waitFor as waitForUi } from "./support/offline-ui-harness.mjs";
import { seedTaskTrace } from "./support/task-trace.ts";

test("a finished leader transcript folds the open team before the running task snapshot updates", async t => {
  const { home, root } = fixture(t);
  const fake = installFakeHc(root);
  const { task, lead } = seedTaskTrace(home, fake);
  fake.update(state => {
    state.terminals.find(entry => entry.address === "t-review").status.state = "error";
    state.terminals.push({
      address: "t-check", state: "finished", labels: { kind: "job", job: "check", owner: "t-lead", run: lead.terminal.labels.run },
    });
  });
  const controller = createController(t, { home, hcEnabled: true, env: attachTestEnv(fake) });
  controller.refreshTerminals();
  const snapshot = await waitFor(async () => readTask(home, task.id), record => record.roles[1].trace?.length === 5);
  const env = createBrowserEnv({ baseUrl: "http://localhost", token: "demo", appJs: "" });
  const globals = { window: env.window, document: env.document, ResizeObserver: env.ResizeObserver };
  Object.assign(globalThis, globals);
  t.after(async () => {
    await act(() => render(null, env.root));
    env.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  const leader = Promise.withResolvers<Response>();
  const opened: (string | null)[] = [];
  t.mock.method(globalThis, "fetch", async (path: string) => {
    if (new URL(path, env.location.origin).searchParams.get("id") === "t-lead") return leader.promise;
    return Response.json({ available: false, entries: [], finished: false });
  });
  await act(() => render(h(TaskDetailPage, {
    task: snapshot, items: [], terminals: [], sseConnected: true, staleBuild: false,
    onBack() {}, onTaskUpdated: updated => updated, onItemUpdated() {}, onToast() {},
    onOpenTerminal: id => opened.push(id),
  }), env.root));
  const floor = env.querySelector('[data-task-floor-terminal="t-lead"]');
  assert.equal(floor.getAttribute("data-task-floor-live"), "true");
  const member = floor.querySelector('[data-team-node="t-review"]');
  assert.match(member.textContent, /出错/);
  await act(() => env.click(floor.querySelector('[data-team-summary="ended"]')));
  assert.ok(floor.querySelector('[data-team-node="t-check"]'));
  env.click(floor.querySelector('[data-task-participant-terminal="t-check"]'));
  assert.deepEqual(opened, ["t-check"]);
  await act(() => env.click(member.querySelector('[data-team-toggle]')));
  assert.ok(member.querySelector('[data-team-node="t-child"]'));

  leader.resolve(Response.json({ available: false, cli: null, entries: [], finished: true }));
  await waitForUi("leader ended", () => floor.getAttribute("data-task-floor-live") === "false");
  assert.equal(floor.querySelectorAll("[data-team-node]").length, 0);
  const summary = floor.querySelector('[data-team-summary="archive"]');
  assert.equal(summary.textContent, "含 2 个子 Agent · 2 个作业");
  assert.equal(summary.getAttribute("aria-expanded"), "false");
});
