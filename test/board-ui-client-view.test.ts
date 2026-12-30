import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import test from "node:test";
import { buildSync } from "esbuild";
import { createBrowserEnv, mountApp } from "./support/minimal-dom.mjs";

test("the hosted task view only exposes local image previews and download controls and releases previews on unmount", async t => {
  const appJs = buildSync({
    stdin: {
      resolveDir: import.meta.dirname,
      contents: `
        import { h, render } from 'preact';
        import { MessageAttachments } from '@herdr-bots/board-ui/features/task-detail/TaskAttachments';
        const root = document.getElementById('app-root');
        window.__HERDR_BOARD__ = { apiBase: 'https://board.example/proxy/', token: 'media-key' };
        const event = { taskId: 'task1', attachments: [
          { name: 'notes.md', storageName: 'notes.md' }, { name: 'example.png', storageName: 'example.png' },
        ] };
        render(h(MessageAttachments, { event }), root);
        window.unmount = () => render(null, root);
      `,
    },
    jsx: "automatic", jsxImportSource: "preact", bundle: true, write: false,
  }).outputFiles[0].text;
  const env = createBrowserEnv({ baseUrl: "https://ui.example", token: "", appJs, storage: undefined, beforeRequest: undefined });
  const document: { querySelector(selector: string): Pick<HTMLElement, "getAttribute" | "click"> | null } = env.document;
  t.after(() => {
    if ("close" in env && typeof env.close === "function") env.close();
  });
  const reads: string[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer media-key");
    reads.push(url);
    return new Response("image bytes", { headers: { "Content-Type": "image/png" } });
  };
  const { unmount } = await mountApp(Object.assign(env, { fetch }));
  const download = document.querySelector('[data-task-attachment="notes.md"]');
  assert.ok(download);
  assert.equal(download.getAttribute("href"), null);
  await t.waitFor(() => assert.match(document.querySelector("img")?.getAttribute("src") ?? "", /^blob:/));
  const preview = document.querySelector("img")?.getAttribute("src");
  assert.ok(preview);
  assert.equal(resolveObjectURL(preview)?.type, "image/png");
  download.click();
  await t.waitFor(() => assert.equal(reads.length, 2));
  assert.deepEqual(reads, [
    "https://board.example/proxy/api/tasks/task1/files/example.png",
    "https://board.example/proxy/api/tasks/task1/files/notes.md",
  ]);
  const thumbnail = document.querySelector('[title="放大查看 example.png"]');
  assert.ok(thumbnail);
  thumbnail.click();
  await t.waitFor(() => assert.match(document.querySelector('[role="dialog"] img')?.getAttribute("src") ?? "", /^blob:/));
  assert.equal(document.querySelector('[role="dialog"] a'), null);
  const original = document.querySelector('[aria-label="下载原图"]');
  assert.ok(original);
  original.click();
  await t.waitFor(() => assert.equal(reads.length, 4));
  assert.equal(reads[3], "https://board.example/proxy/api/tasks/task1/files/example.png");
  unmount();
  await t.waitFor(() => assert.equal(resolveObjectURL(preview), undefined));
});
