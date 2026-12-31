import assert from "node:assert/strict";
import test from "node:test";
import { createBoardItem, writeBoardItem } from "@herdr-bots/collab/asks";
import { createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";

test("delivering cards mark the board offline while SSE is down and clear the notice after reconnect", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work, info, fake } = fixture;
  await waitFor("connected SSE", () => env.findByAttribute("data-sse-status", "connected"));
  fake.update(state => {
    const target = state.terminals.find((entry: { address: string }) => entry.address === "t9911");
    if (target) target.status = { app: "pi", state: "working" };
  });

  const created = createBoardItem({ home: work, title: "离线投递卡片", replyTo: "t9922" });
  const item = writeBoardItem(work, {
    ...created,
    status: "answered",
    answers: {},
    answeredAt: new Date().toISOString(),
    delivery: { status: "delivering", target: "t9911", attempts: 0 },
  });
  const registered = await fetch(`${info.url}/api/workspaces/register`, {
    method: "POST",
    headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ home: work }),
  });
  assert.equal(registered.status, 200);

  const rowKey = `${work}|${item.id}`;
  await waitFor("answered item counted", () => env.findByAttribute("data-nav-label", "全部")?.textContent === "全部1");
  assert.equal(env.findByAttribute("data-nav-label", "待处理")?.textContent, "待处理");
  assert.equal(env.findByAttribute("data-nav-label", "投递异常")?.textContent, "投递异常");
  assert.equal(env.findByAttribute("data-nav-label", "已归档")?.textContent, "已归档1");
  assert.equal(env.findByAttribute("data-item-key", rowKey), null);
  env.window.location.hash = `#item=${item.id}`;
  env.fire(env.window, "hashchange", {});
  const row = await waitFor("archived delivering row via deep link", () =>
    env.findAll(env.root, element => element.getAttribute("data-item-key") === rowKey && element.localName === "button")[0]);
  await waitFor("normal delivering label", () => row.textContent.includes("投递中"));
  assert.equal(row.querySelector('[data-delivery-offline="true"]'), null);
  assert.doesNotMatch(env.root.textContent, /尝试 0 次/);
  const waiting = "排队等待 t9911 空闲后自动投递（当前 working）";
  await waitFor("detail follows the delivery target instead of the original recipient", () => env.root.textContent.includes(waiting));
  assert.equal(env.root.textContent.includes("看板离线"), false);

  env.setReconnectDelay(350);
  env.dropConnections();
  const offlineRow = await waitFor("offline row marker", () => row.querySelector('[data-delivery-offline="true"]'));
  assert.match(offlineRow.textContent, /看板离线/);
  assert.match(offlineRow.textContent, /重连中/);
  const detail = await waitFor("offline detail marker", () =>
    env.findAll(env.root, element => element.getAttribute("data-delivery-offline") === "true")
      .find(element => !row.contains(element)));
  assert.match(detail.textContent, /看板离线/);
  assert.match(detail.textContent, /重连中/);
  assert.match(env.root.textContent, /终端状态暂不可用/);
  assert.doesNotMatch(env.root.textContent, /当前 working/);

  await waitFor("SSE reconnected", () => env.findByAttribute("data-sse-status", "connected"), 4000);
  await waitFor("offline notice cleared", () => env.findAll(env.root, element =>
    element.getAttribute("data-delivery-offline") === "true").length === 0, 4000);
  await waitFor("delivering label remains", () => row.textContent.includes("投递中"));
  await waitFor("target status restored", () => env.root.textContent.includes(waiting));
  assert.equal(env.root.textContent.includes("看板离线"), false);
});
