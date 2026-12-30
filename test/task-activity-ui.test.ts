import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { buildSync } from "esbuild";
import { createBrowserEnv, mountApp } from "./support/minimal-dom.mjs";

const appJs = buildSync({
  stdin: {
    resolveDir: import.meta.dirname,
    contents: `
      import { h, render } from 'preact';
      import { act } from 'preact/test-utils';
      import { useTaskActivity } from '@herdr-bots/board-ui/app/providers/useTaskActivity';
      const task = { id: 'demo', status: 'working', roles: [{ role: 'owner', active: true, terminalId: 't1' }] };
      function View({ status }) {
        const activity = useTaskActivity([task], [{ address: 't1', state: 'live', status }]);
        return h('output', null, activity.demo);
      }
      window.show = status => act(() => render(h(View, { status }), document.getElementById('app-root')));
    `,
  },
  bundle: true, write: false,
}).outputFiles[0].text;

test("task activity coalesces terminal updates during a slow request and discards the superseded response", async t => {
  const env = createBrowserEnv({ baseUrl: "http://localhost", token: "demo", appJs });
  t.after(() => env.close());
  const requests: PromiseWithResolvers<Response>[] = [];
  const aborted: string[] = [];
  env.fetch = (path: string, init: RequestInit) => {
    assert.equal(path, "/api/task-activity");
    const request = Promise.withResolvers<Response>();
    requests.push(request);
    init.signal?.addEventListener("abort", () => aborted.push(path));
    return request.promise;
  };
  const { show } = await mountApp(env);
  await show("idle");
  await show("working");
  await show("idle"); // An older response can have the same key as the current view.
  assert.deepEqual(aborted, []);
  assert.equal(requests.length, 1);
  requests[0].resolve(Response.json({ demo: "working" }));
  await setImmediate();
  assert.equal(env.querySelector("output").textContent, "");
  assert.equal(requests.length, 2);
  requests[1].resolve(Response.json({ demo: "idle" }));
  await setImmediate();
  assert.equal(env.querySelector("output").textContent, "idle");
  await show("idle");
  assert.equal(requests.length, 2);

  await show("working");
  await show("idle");
  env.document.hidden = true;
  env.fire(env.document, "visibilitychange");
  requests[2].resolve(Response.json({ demo: "working" }));
  await setImmediate();
  assert.equal(requests.length, 3, "defer the queued refresh while hidden");
  env.document.hidden = false;
  env.fire(env.document, "visibilitychange");
  assert.equal(requests.length, 4);
  requests[3].resolve(Response.json({ demo: "shared" }));
  await setImmediate();
  assert.equal(env.querySelector("output").textContent, "shared");
  assert.deepEqual(aborted, []);
});

test("a late task activity failure cannot restart polling after the page closes", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const env = createBrowserEnv({ baseUrl: "http://localhost", token: "demo", appJs });
  const request = Promise.withResolvers<Response>();
  let calls = 0;
  env.fetch = () => {
    calls++;
    return request.promise;
  };
  const { show } = await mountApp(env);
  await show("working");
  assert.equal(calls, 1);
  env.close();
  request.reject(new Error("disconnected"));
  await setImmediate();
  t.mock.timers.tick(5000);
  assert.equal(calls, 1);
});
