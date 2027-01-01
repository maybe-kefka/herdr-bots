import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { hcBackgroundArgs } from "@herdr-bots/board/lifecycle";
import { createBoardServer } from "@herdr-bots/board/server";
import { addArtifact } from "@herdr-bots/collab/artifacts";
import { createBoardItem } from "@herdr-bots/collab/asks";
import { readBoardServerInfo } from "@herdr-bots/board/client/discovery";
import { resolveBoardTuiSource } from "@herdr-bots/board/tui/data";

function workspace() {
  const home = mkdtempSync(join(tmpdir(), "board-headless-"));
  mkdirSync(join(home, ".herdr-bots"));
  return home;
}

async function serve(t, { home, withAssets = false, ...options } = {}) {
  const root = home ?? workspace();
  const buildAssetsDir = join(root, "assets");
  if (withAssets) {
    mkdirSync(buildAssetsDir);
    for (const name of ["index.html", "styles.css", "app.js"]) writeFileSync(join(buildAssetsDir, name), name);
  }
  const server = createBoardServer({ home: root, buildAssetsDir, port: 0, hcEnabled: false, env: { PATH: "" }, ...options });
  const info = await server.start();
  t.after(async () => {
    try {
      await server.stop();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  return { ...info, home: root };
}

async function assertStream(url, headers) {
  const response = await fetch(`${url}/api/events`, { headers, signal: AbortSignal.timeout(5000) });
  const reader = response.body.getReader();
  try {
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /^text\/event-stream/);
    let frame = "";
    const decoder = new TextDecoder();
    while (!frame.includes("\n\n")) {
      const { done, value } = await reader.read();
      assert.equal(done, false);
      frame += decoder.decode(value, { stream: true });
    }
    assert.match(frame, /^event: ready/);
    return response.headers;
  } finally {
    await reader.cancel();
  }
}

for (const apiOnly of [false, true]) {
  test(`${apiOnly ? "explicit API mode" : "missing Web directory"} serves REST and SSE without a Web login`, async t => {
    const { home, url, token } = await serve(t, { apiOnly, withAssets: apiOnly });
    const health = await (await fetch(`${url}/api/health`)).json();
    assert.equal(health.protocolMajor, 2);
    assert.deepEqual(health.capabilities, ["rest", "sse", "scoped-assets"]);
    const headers = { Authorization: `Bearer ${token}` };
    for (const path of ["/", `/?token=${token}`, "/index.html", "/app.js", "/styles.css"]) {
      const response = await fetch(url + path, { headers, redirect: "manual" });
      assert.equal(response.status, 404);
      assert.equal(response.headers.has("set-cookie"), false);
    }
    const result = await (await fetch(`${url}/api/workspaces`, { headers })).json();
    assert.deepEqual(result.workspaces, [home]);
    await assertStream(url, headers);
  });
}

const origin = "https://app.example.test";

test("only the configured frontend can preflight supported API requests", async t => {
  const { url } = await serve(t, { allowOrigin: origin });
  const closed = await serve(t);
  const preflight = (base, from, method, headers) => fetch(`${base}/api/workspaces/register`, {
    method: "OPTIONS",
    headers: { Origin: from, "Access-Control-Request-Method": method, "Access-Control-Request-Headers": headers },
  });
  const allowed = await preflight(url, origin, "POST", "authorization, Content-Type");
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), origin);
  assert.equal(allowed.headers.has("access-control-allow-credentials"), false);
  assert.match(allowed.headers.get("vary"), /Origin/i);
  assert.match(allowed.headers.get("access-control-allow-methods"), /POST/);
  assert.match(allowed.headers.get("access-control-allow-headers"), /authorization/i);
  assert.equal((await preflight(url, origin, "GET", "Authorization, If-None-Match")).status, 204);
  for (const denied of [
    await preflight(closed.url, origin, "GET", "Authorization"),
    await preflight(url, "null", "GET", "Authorization"),
    await preflight(url, origin + ".invalid", "GET", "Authorization"),
    await preflight(url, origin, "PUT", "Authorization"),
    await preflight(url, origin, "POST", "Authorization, X-Unknown"),
  ]) {
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.has("access-control-allow-origin"), false);
  }
  for (const allowOrigin of ["*", "null", "ftp://app.example.test", origin + "/path", "https://user@example.test"]) {
    assert.throws(() => createBoardServer({ home: closed.home, allowOrigin }), /origin/i);
  }
});

test("cross-origin writes, protected resources, health and SSE require the allowed origin and a Bearer token", async t => {
  const { url, token } = await serve(t, { allowOrigin: origin });
  const headers = { Origin: origin, "Sec-Fetch-Site": "cross-site", Authorization: `Bearer ${token}` };
  const other = workspace();
  t.after(() => rmSync(other, { recursive: true, force: true }));
  const write = (headers) => fetch(url + "/api/workspaces/register", {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ home: other }),
  });
  assert.equal((await write({ ...headers, Origin: origin + ".invalid" })).status, 403);
  const cookie = { Origin: origin, Cookie: `bots_board_token=${token}` };
  assert.equal((await write(cookie)).status, 401);
  for (const path of ["/api/health", "/api/workspaces", "/api/events", "/api/items/file"]) {
    const unknown = await fetch(url + path, { headers: { ...headers, Origin: "null" }, signal: AbortSignal.timeout(3000) });
    assert.equal(unknown.status, 403);
    assert.equal(unknown.headers.has("access-control-allow-origin"), false);
    assert.equal((await fetch(url + path, { headers: cookie })).status, 401);
    assert.equal((await fetch(url + path + "?token=" + token, { headers: { Origin: origin } })).status, 401);
  }
  const result = await write(headers);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("access-control-allow-origin"), origin);
  assert.equal(result.headers.has("access-control-allow-credentials"), false);
  assert.match(result.headers.get("vary"), /Origin/);
  const list = await fetch(url + "/api/workspaces", { headers });
  assert.ok((await list.json()).workspaces.includes(other));
  assert.match(list.headers.get("access-control-expose-headers"), /etag/i);
  assert.equal((await assertStream(url, headers)).get("access-control-allow-origin"), origin);
});

test("board start --bg forwards API mode and origin, reuses the service and stops it explicitly", async t => {
  const cwd = workspace();
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const entry = join(import.meta.dirname, "../dist/entry.js");
  const env = { PATH: "", BOTS_BOARD_PORT: "0" };
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [entry, ...args, "--json"], {
    cwd, env, timeout: 20000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }));
  try {
    const report = run("start", "--bg", "--api-only", "--allow-origin", origin);
    assert.equal(report.started, true);
    assert.equal(report.openUrl, null);
    const info = readBoardServerInfo(cwd);
    assert.equal(info.pid, report.pid);
    assert.equal((await fetch(report.url + "/app.js")).status, 404);
    const headers = { Origin: origin, Authorization: `Bearer ${info.token}` };
    const health = await fetch(report.url + "/api/health", { headers });
    assert.equal(health.headers.get("access-control-allow-origin"), origin);
    assert.deepEqual((await health.json()).capabilities, ["rest", "sse", "scoped-assets"]);
    for (const flag of ["--internal-auto", "--internal-idle-grace-ms=10", "--internal-link"]) {
      assert.throws(() => run("status", flag), /unknown option/);
    }
    const reuse = run("start");
    assert.equal(reuse.reused, true);
    assert.equal(reuse.pid, report.pid);
    assert.equal(run("status").openUrl, null);
    assert.equal(run("stop").stopped, true);
    assert.equal(run("status").running, false);
  } finally {
    if (readBoardServerInfo(cwd)) run("stop");
  }
});

test("releasing the last session leaves an explicit service with no automatic shutdown lifecycle", async t => {
  const { home, url, token } = await serve(t);
  const post = path => fetch(url + path, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: "session", home, hcTerminal: "local" }),
  });
  const acquired = await (await post("/api/sessions/acquire")).json();
  assert.deepEqual(acquired, { ok: true, sessionId: "session", activeSessions: 1 });
  assert.equal((await (await post("/api/sessions/release")).json()).activeSessions, 0);
  assert.equal((await post("/api/lifecycle/persist")).status, 404);
  const health = await (await fetch(url + "/api/health")).json();
  assert.deepEqual(health.lifecycle, {
    activeSessions: 0, sessions: [], staleBuild: false, activeWork: { activeTasks: 0, deliveringAsks: 0 },
  });
});

test("same-origin Web login and startup asset snapshot stay separate from external Bearer access", async t => {
  const { url, home, token } = await serve(t, { withAssets: true, allowOrigin: origin, buildCheckTtlMs: 0 });
  const health = await (await fetch(url + "/api/health")).json();
  assert.deepEqual(health.capabilities, ["rest", "sse", "web", "scoped-assets"]);
  const login = await fetch(url + "/?token=" + token, { redirect: "manual" });
  assert.equal(login.status, 302);
  const Cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await fetch(url + "/", { headers: { Cookie } })).status, 200);
  const headers = { Cookie, Origin: url, "Sec-Fetch-Site": "same-origin" };
  assert.equal((await fetch(url + "/api/workspaces/register", {
    method: "POST", headers, body: JSON.stringify({ home }),
  })).status, 200);
  assert.equal((await fetch(url + "/api/tasks", { headers: { Cookie, Origin: origin } })).status, 401);
  const external = await fetch(url + "/?token=" + token, { headers: { Origin: origin }, redirect: "manual" });
  assert.equal(external.headers.has("set-cookie"), false);
  writeFileSync(join(home, "assets/app.js"), "updated");
  assert.equal(await (await fetch(url + "/app.js")).text(), "app.js");
  assert.equal((await (await fetch(url + "/api/health")).json()).staleBuild, true);
});

test("headless artifact previews only accept their own read token", async t => {
  const home = workspace();
  const target = join(home, "preview.html");
  writeFileSync(target, "<p>preview</p>");
  const { artifact } = addArtifact({ home, target });
  const { url, token } = await serve(t, { home, apiOnly: true, allowOrigin: origin });
  const preview = await fetch(url + "/a/" + artifact.readToken, { headers: { Origin: "null" } });
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get("content-security-policy"), /sandbox/);
  assert.equal(await preview.text(), "<p>preview</p>");
  const bad = await fetch(url + "/a/" + token, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(bad.status, 404);
});

test("hc background startup forwards the same explicit server settings and caller PATH", () => {
  const args = hcBackgroundArgs({
    home: "workspace", host: "127.0.0.1", port: 0, publicUrl: null,
    apiOnly: true, allowOrigin: origin, env: { PATH: "tools" },
  });
  assert.ok(args.includes("--api-only"));
  assert.equal(args[args.indexOf("--allow-origin") + 1], origin);
  assert.equal(args[args.indexOf("--internal-path") + 1], "tools");
});

test("online TUI can read a headless service without offering broken Web URLs", async t => {
  const { home } = await serve(t);
  const source = await resolveBoardTuiSource({ home, env: { PATH: "", BOTS_BOARD_PORT: "0" } });
  try {
    assert.equal(source.kind, "online");
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Missing TUI ready event")), 15000);
      source.subscribe({
        onState() {},
        onEvent(event) {
          if (event !== "ready") return;
          clearTimeout(timer);
          resolve();
        },
      });
    });
    assert.equal(source.openUrl, null);
    assert.equal(source.itemUrl("example"), null);
    assert.deepEqual(await source.fetchItems(), []);
  } finally {
    source.close();
  }
});

test("cross-origin raw Ask attachments require Bearer even when a Board cookie is present", async t => {
  const { home, url, token } = await serve(t, { apiOnly: true, allowOrigin: origin });
  const path = join(home, "preview.png");
  const content = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ0sAAAAASUVORK5CYII=", "base64");
  writeFileSync(path, content);
  const { id } = createBoardItem({ home, title: "Preview", files: [path], env: { PATH: "" } });
  const raw = url + "/api/items/file?" + new URLSearchParams({ home, id, path, raw: "1" });
  const headers = { Origin: origin, Cookie: `bots_board_token=${token}` };
  assert.equal((await fetch(raw, { headers })).status, 401);
  const response = await fetch(raw, { headers: { ...headers, Authorization: `Bearer ${token}` } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), content);
});
