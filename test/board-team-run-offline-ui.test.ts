import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";

const run = "7d0a8ad2-6351-4b4e-93b3-46ec08e45d22";
const team = { kind: "agent", team: "iteration", run };

async function openRuns(t: TestContext, nested = false) {
  const fixture = await createOfflineUi(t);
  const live = { agent: "pi", cwd: fixture.work, state: "live", status: "working", cols: 80, rows: 24 };
  const done = { ...live, state: "finished", status: null, exit_code: 0 };
  fixture.fake.update(state => {
    state.terminals.push(
      { ...live, address: "t110", parent: "t120", name: "build-ui", labels: { ...team, role: "developer" } },
      { ...live, address: "t120", name: "release-lead", status: "idle", labels: { ...team, role: "leader", scope: "layout-review" } },
      { ...done, address: "t130", parent: "t110", name: "inspect", labels: { ...team, role: "worker" } },
      { ...done, address: "t140", name: "yesterday", labels: { ...team, role: "leader", run: "older" } },
      { ...live, address: "t150", labels: { ...team, kind: "job" } },
      { ...live, address: "t160", cwd: fixture.home, labels: { ...team, role: "worker" } },
    );
    if (nested) {
      const child = { kind: "agent", team: "audit", run: "audit-run" };
      const grandchild = { kind: "agent", team: "report", run: "report-run" };
      state.terminals.push(
        { ...live, address: "t101", parent: "t110", name: "audit-lead", labels: { ...child, role: "leader", parent_run: run } },
        { ...done, address: "t102", parent: "t101", name: "audit-check", labels: { ...child, role: "worker" } },
        { ...live, address: "t103", name: "report-lead", labels: { ...grandchild, role: "lead", parent_run: child.run } },
        { ...live, address: "t104", parent: "t103", name: "report-write", labels: { ...grandchild, role: "writer" } },
        { ...live, address: "t105", parent: "t110", labels: { ...child, kind: "watcher", parent_run: run } },
        { ...live, address: "t106", cwd: fixture.home, labels: { ...child, role: "leader", parent_run: run } },
      );
    }
  });
  const env = await fixture.remount();
  env.click(await waitFor("workspace", () => env.findByAttribute("data-workspace-nav", fixture.work)));
  env.click(await waitFor("runs tab", () => env.findByAttribute("data-workspace-tab", "runs")));
  const card = await waitFor("iteration run", () => env.findByAttribute("data-workspace-run", `iteration::${run}`));
  return { env, card };
}

test("workspace compares live and completed runs in compact cards above standalone sessions", async t => {
  const { env, card } = await openRuns(t);
  assert.equal(card.localName, "button");
  assert.match(card.parentElement.getAttribute("class"), /repeat\(auto-fill,minmax/);
  assert.doesNotMatch(card.getAttribute("class"), /col-span-full/);
  assert.match(card.textContent, /iteration运行中/);
  assert.match(card.textContent, /3 成员 · 2 运行中/);
  assert.match(card.textContent, /release-lead/);
  assert.match(card.textContent, /layout-review/);
  assert.match(card.textContent, /7d0a8ad2/);
  assert.doesNotMatch(card.textContent, /6351|build-ui|inspect/);
  assert.equal(env.root.querySelector("[data-run-member]"), null);
  const older = env.findByAttribute("data-workspace-run", "iteration::older");
  assert.match(older.textContent, /已完成/);
  assert.match(older.textContent, /1 成员 · 0 运行中/);
  const tab = env.findByAttribute("data-workspace-runs", "true");
  assert.match(tab.textContent, /Team Runs[\s\S]+独立会话终端/);
  assert.ok(tab.querySelector('[data-standalone-terminal="t9911"]'));
});

test("run dialog shows the hc hierarchy, closes three ways and opens the selected member's terminal", async t => {
  const { env, card } = await openRuns(t);
  const dialog = () => env.findByAttribute("role", "dialog");
  const open = async () => {
    env.click(card);
    return waitFor("run dialog", dialog);
  };
  const modal = await open();
  assert.match(modal.parentElement.getAttribute("class"), /fixed inset-0.*items-center justify-center/);
  assert.ok(modal.textContent.includes(run));
  const leader = modal.querySelector('[data-run-member="t120"]');
  const developer = modal.querySelector('[data-run-member="t110"]');
  const worker = modal.querySelector('[data-run-member="t130"]');
  assert.match(leader.textContent, /leader.*空闲.*t120/);
  assert.match(developer.textContent, /developer.*运行中.*t110/);
  assert.match(worker.textContent, /worker.*已完成.*t130/);
  assert.ok(leader.closest("li").contains(developer));
  assert.ok(developer.closest("li").contains(worker));
  assert.match(worker.closest("ul").getAttribute("class"), /pl-/);
  assert.equal(modal.querySelectorAll("[data-run-member]").length, 3);
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("Escape closes the dialog", () => !dialog());
  env.click((await open()).parentElement);
  await waitFor("backdrop closes the dialog", () => !dialog());
  env.click((await open()).querySelector('[aria-label="关闭成员树"]'));
  await waitFor("button closes the dialog", () => !dialog());
  env.click((await open()).querySelector('[data-run-member="t110"]'));
  await waitFor("developer terminal stream", () => env.requests.some(entry =>
    entry.url.includes("/api/terminals/stream?id=t110")));
  assert.ok(env.findByAttribute("aria-label", "终端检视器"));
  assert.equal(env.findByAttribute("aria-label", "关闭成员树"), null);
});

test("parent_run includes nested teams in the parent summary and respects hc parents before falling back to the team leader", async t => {
  const { env, card } = await openRuns(t, true);
  assert.match(card.textContent, /7 成员 · 5 运行中/);
  assert.match(card.textContent, /release-lead/);
  assert.equal(env.findByAttribute("data-workspace-run-team", "audit"), null);
  env.click(card);
  const modal = await waitFor("nested run dialog", () => env.findByAttribute("role", "dialog"));
  const member = (id: string) => modal.querySelector(`[data-run-member="${id}"]`);
  assert.equal(modal.querySelectorAll("[data-run-member]").length, 7);
  assert.ok(member("t110").closest("li").contains(member("t101")));
  assert.match(member("t101").textContent, /leader · audit/);
  assert.ok(member("t101").closest("li").contains(member("t102")));
  assert.ok(member("t101").closest("li").contains(member("t103")));
  assert.match(member("t103").textContent, /lead · report/);
  assert.ok(member("t103").closest("li").contains(member("t104")));
  assert.equal(member("t105"), null);
  assert.equal(member("t106"), null);
});
