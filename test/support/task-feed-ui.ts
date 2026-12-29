import assert from "node:assert/strict";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setupHome } from "../../dist/runner/index.js";
import type { createOfflineUi } from "./offline-ui-harness.mjs";

type Fixture = Awaited<ReturnType<typeof createOfflineUi>>;

export function writeBot(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: false, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

export async function api(
  fixture: Fixture,
  path: string,
  init: { method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { Authorization: `Bearer ${fixture.info.token}` };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const response = await fetch(`${fixture.info.url}${path}`, {
    method: init.method ?? "GET",
    headers,
    ...(body !== undefined ? { body } : {}),
  });
  const text = await response.text();
  let json: Record<string, any> = {};
  try { json = JSON.parse(text) as Record<string, any>; } catch { /* raw */ }
  return { status: response.status, json, text };
}

export async function setupHandlers(fixture: Fixture, secondName = "herdr-second") {
  const { work: home, root } = fixture;
  const secondPath = join(root, secondName);
  mkdirSync(secondPath, { recursive: true });
  const second = realpathSync(secondPath);
  setupHome({ homeDir: second });
  writeBot(home, "router", {
    description: "默认路由", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "项目主管",
    taskHandler: { session: "resident", capabilities: ["software-dev", "code-review"] },
  });
  writeBot(second, "router", {
    description: "第二工作区路由", mode: "ro",
    taskHandler: { session: "resident", capabilities: ["routing"] },
  });
  writeBot(second, "worker", {
    description: "第二工作区执行者", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["code-review"] },
  });
  const registered = await api(fixture, "/api/workspaces/register", { method: "POST", body: { home: second } });
  assert.equal(registered.status, 200);
  return { second };
}
