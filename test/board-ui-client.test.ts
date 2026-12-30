import assert from "node:assert/strict";
import { once } from "node:events";
import { resolveObjectURL } from "node:buffer";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import * as client from "@herdr-bots/board-ui";
import { artifactEntryUrl, artifactOpenHref } from "@herdr-bots/board-ui/entities/artifact/model";
import { taskAttachmentView } from "@herdr-bots/board-ui/entities/task/model";
import { fetchBoardFile, fetchFsFile, fetchFsTree, fetchTasks, requestInterruptTerminal, requestTerminalInput, requestTerminalResize } from "@herdr-bots/board-ui/shared/api/endpoints";

function injectBoard(t: TestContext, apiBase: string, token: string) {
  Object.defineProperty(globalThis, "window", { configurable: true, value: { __HERDR_BOARD__: { apiBase, token } } });
  t.after(() => { Reflect.deleteProperty(globalThis, "window"); });
}

test("the bundled UI uses relative requests with same-origin credentials by default", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => Response.json({ tasks: [] }));
  assert.deepEqual(await fetchTasks(), { tasks: [] });
  const [url, init] = request.mock.calls[0].arguments;
  assert.equal(url, "/api/tasks");
  assert.ok(init);
  assert.equal(init.credentials, "same-origin");
  assert.equal(new Headers(init.headers).has("authorization"), false);
});

test("the bundled UI keeps native EventSource for same-origin streams", t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "EventSource");
  class EventSource {
    constructor(url: string) { this.url = url; }
    readonly url: string;
  }
  Object.defineProperty(globalThis, "EventSource", { value: EventSource, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "EventSource", original);
    else Reflect.deleteProperty(globalThis, "EventSource");
  });
  assert.equal(client.boardEvents("/api/events").url, "/api/events");
});

test("authenticated streams preserve split UTF-8, line boundaries and cancel on close", { timeout: 3000 }, async t => {
  injectBoard(t, "https://board.example/proxy", "stream-key");
  const cancelled = Promise.withResolvers<void>();
  const received = Promise.withResolvers<string>();
  const bytes = new TextEncoder().encode(": ping\r\nevent: chunk\r\ndata: 中\r\ndata: next\r\n\r\n");
  const request = t.mock.method(globalThis, "fetch", async () => new Response(new ReadableStream({
    start(controller) { for (const byte of bytes) controller.enqueue(Uint8Array.of(byte)); },
    cancel() { cancelled.resolve(); },
  }), { headers: { "Content-Type": "text/event-stream; charset=utf-8" } }));
  const source = client.boardEvents("/api/terminals/stream?id=t%2F1&history=200");
  t.after(() => source.close());
  source.addEventListener("chunk", event => received.resolve((event as MessageEvent).data));
  assert.equal(await received.promise, "中\nnext");
  const [url, init] = request.mock.calls[0].arguments;
  assert.equal(url, "https://board.example/proxy/api/terminals/stream?id=t%2F1&history=200");
  assert.equal(new Headers(init?.headers).get("authorization"), "Bearer stream-key");
  assert.equal(source.readyState, 1);
  source.close();
  await cancelled.promise;
  assert.equal(init?.signal?.aborted, true);
  assert.equal(source.readyState, 2);
});

test("interrupted Board streams reconnect with a fresh parser and stop retrying after close", async t => {
  injectBoard(t, "https://board.example/proxy/", "stream-key");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const requests = t.mock.method(globalThis, "fetch", async () => new Response("event: ready\ndata: 1\n\ndata: partial", {
    headers: { "Content-Type": "text/event-stream" },
  }));
  const source = client.boardEvents("/api/events");
  t.after(() => source.close());
  const frames: string[] = [];
  source.addEventListener("ready", event => frames.push((event as MessageEvent).data));
  const errors = Promise.withResolvers<void>();
  source.onerror = () => errors.resolve();
  await errors.promise;
  assert.equal(source.readyState, 0);
  t.mock.timers.tick(5000);
  assert.equal(requests.mock.callCount(), 2);
  const reconnected = Promise.withResolvers<void>();
  source.onerror = () => reconnected.resolve();
  await reconnected.promise;
  assert.deepEqual(frames, ["1", "1"]);
  for (const { arguments: [url, init] } of requests.mock.calls) {
    assert.equal(url, "https://board.example/proxy/api/events");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer stream-key");
  }
  source.close();
  t.mock.timers.tick(10000);
  assert.equal(requests.mock.callCount(), 2);
});

test("protected task and file URLs are credential-free and only fetched with Bearer", async t => {
  assert.equal(taskAttachmentView("t1", "a b.png").url, "/api/tasks/t1/files/a%20b.png");
  injectBoard(t, "https://board.example/prefix/", "media-key");
  const request = t.mock.method(globalThis, "fetch", async (input: string) => {
    const { pathname, searchParams } = new URL(input);
    if (pathname.includes("/tasks/") || searchParams.has("raw")) {
      return new Response("image bytes", { headers: { "Content-Type": "image/png" } });
    }
    const path = pathname.endsWith("/fs/file") ? "fs" : "items";
    return Response.json({ kind: "image", rawUrl: `/api/${path}/file?path=a%20b.png&raw=1` });
  });
  const urls = [
    taskAttachmentView("t1", "a b.png").url,
    (await fetchBoardFile("/ws", "ask1", "a b.png")).rawUrl,
    (await fetchFsFile("/ws", "a b.png")).rawUrl,
  ];
  assert.deepEqual(urls, [
    "https://board.example/prefix/api/tasks/t1/files/a%20b.png",
    "https://board.example/prefix/api/items/file?path=a%20b.png&raw=1",
    "https://board.example/prefix/api/fs/file?path=a%20b.png&raw=1",
  ]);
  for (const url of urls) {
    assert.ok(url);
    const controller = new AbortController();
    const preview = await client.boardImageUrl(url, controller.signal);
    assert.match(preview, /^blob:/);
    const read = request.mock.calls.at(-1)?.arguments;
    assert.equal(read?.[0], url);
    assert.equal(new Headers(read?.[1]?.headers).get("authorization"), "Bearer media-key");
    assert.equal(read?.[1]?.signal, controller.signal);
    assert.equal(resolveObjectURL(preview)?.type, "image/png");
    controller.abort();
    assert.equal(resolveObjectURL(preview), undefined);
  }
  assert.throws(() => client.boardResourceUrl("//external.example/api/image"), /Board API path/);
  assert.equal(client.isProtectedResource("https://external.example/api/image"), false);
  assert.equal(client.isProtectedResource("https://board.example/prefix/a/read-id/"), false);
});

test("active content never gets a navigable same-origin preview and downloads are binary", async t => {
  injectBoard(t, "/proxy", "media-key");
  const url = "/proxy/api/tasks/t1/files/notes.html";
  const controller = new AbortController();
  let type = "image/svg+xml";
  const request = t.mock.method(globalThis, "fetch", async () => new Response("<svg><script/></svg>", {
    headers: { "Content-Type": type },
  }));
  const image = await client.boardImageUrl(url, controller.signal);
  assert.match(image, /^data:image\/svg\+xml,/);
  type = "text/html";
  await assert.rejects(client.boardImageUrl(url, controller.signal), /Unsupported image/);
  const downloads: string[] = [];
  Object.defineProperty(globalThis, "document", { configurable: true, value: {
    createElement: (tag: string) => {
      assert.equal(tag, "a");
      return { href: "", download: "", target: "", click() {
        assert.equal(this.target, "");
        assert.equal(this.download, "notes.html");
        assert.equal(resolveObjectURL(this.href)?.type, "application/octet-stream");
        downloads.push(this.href);
      } };
    },
  } });
  t.after(() => { Reflect.deleteProperty(globalThis, "document"); });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await client.downloadBoardFile(url, "notes.html", controller.signal);
  assert.equal(downloads.length, 1);
  const [input, init] = request.mock.calls[2].arguments;
  assert.equal(input, url);
  assert.equal(new Headers(init?.headers).get("authorization"), "Bearer media-key");
  t.mock.timers.tick(60000);
  assert.equal(resolveObjectURL(downloads[0]), undefined);
  await assert.rejects(client.downloadBoardFile("https://outside.example/", "x", controller.signal));
  assert.equal(request.mock.callCount(), 3);
});

test("artifact sandboxes use their own read path and external links stay independent of Board credentials", t => {
  const local = {
    id: "a1", name: null, title: "Gallery", scope: null, kind: "images", entry: null,
    sourceType: "local", source: "images", home: "/ws", workspace: "ws", isDirectory: true,
    sandboxPath: "/a/read-id/", exists: true, createdAt: "", updatedAt: "",
  } as const;
  assert.equal(artifactOpenHref(local), "/a/read-id/");
  injectBoard(t, "/proxy/", "sample");
  assert.equal(artifactOpenHref(local), "/proxy/a/read-id/");
  assert.equal(artifactEntryUrl(local, "img/a #1.png"), "/proxy/a/read-id/img/a%20%231.png");
  const external = { ...local, kind: "url", sourceType: "url", source: "https://example.org/doc", sandboxPath: null } as const;
  assert.equal(artifactOpenHref(external), "https://example.org/doc");
});

test("an injected Board prefix and bearer apply to terminal writes and conditional file reads", async t => {
  const requests: Record<string, string | undefined>[] = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push({ method: req.method, url: req.url, auth: req.headers.authorization,
      contentType: req.headers["content-type"], etag: req.headers["if-none-match"], body });
    if (req.headers["if-none-match"]) res.writeHead(304).end();
    else res.writeHead(200, { "Content-Type": "application/json" }).end('{"ok":true}');
  });
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  injectBoard(t, `http://127.0.0.1:${address.port}/proxy/board/`, "test-token");
  await requestTerminalInput("stream-1", "YWJj");
  await requestTerminalResize("stream-1", 100, 40);
  await requestInterruptTerminal("t42");
  assert.deepEqual(await fetchFsTree("/ws", "a b", { ifNoneMatch: '"rev1"' }), { status: 304, etag: '"rev1"' });
  assert.deepEqual(requests, [
    { method: "POST", url: "/proxy/board/api/terminals/input", auth: "Bearer test-token", contentType: "application/json",
      etag: undefined, body: '{"streamId":"stream-1","data":"YWJj"}' },
    { method: "POST", url: "/proxy/board/api/terminals/resize", auth: "Bearer test-token", contentType: "application/json",
      etag: undefined, body: '{"streamId":"stream-1","cols":100,"rows":40}' },
    { method: "POST", url: "/proxy/board/api/terminals/interrupt", auth: "Bearer test-token", contentType: "application/json",
      etag: undefined, body: '{"id":"t42"}' },
    { method: "GET", url: "/proxy/board/api/fs/tree?home=%2Fws&path=a%20b", auth: "Bearer test-token",
      contentType: undefined, etag: '"rev1"', body: "" },
  ]);
});
