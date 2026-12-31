import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import test, { type TestContext } from "node:test";
import { cleanEnv, fixture, openSse, startController } from "./support/board-server.ts";
import { localFixture, startServer } from "./support/task-handoff.ts";

// Replay the registered hooks in node:test order so the expected failure can be inspected.
function captureTeardown(t: TestContext) {
  const hooks: Array<() => void | Promise<void>> = [];
  t.mock.method(t, "after", (hook: () => void | Promise<void>) => hooks.push(hook));
  return async () => {
    for (const hook of hooks) await hook();
  };
}

test("board teardown stops every controller before removing roots and reports ENOTEMPTY", async t => {
  const teardown = captureTeardown(t);
  const events: string[] = [];
  const roots: string[] = [];
  const stops: Array<() => Promise<void>> = [];
  const failure = Object.assign(new Error("directory not empty"), { code: "ENOTEMPTY" });
  const remove = fs.rmSync;
  try {
    for (const [name, setup, start] of [["first", fixture, startController], ["second", localFixture, startServer]] as const) {
      const { root, home } = setup(t);
      roots.push(root);
      const { controller } = await start(t, { home, hcEnabled: false, env: cleanEnv() });
      stops.push(() => controller.stop());
      controller.addStopHook(() => events.push(`stopped ${name}`));
    }
    t.mock.method(fs, "rmSync", (path: fs.PathLike, options: fs.RmOptions) => {
      if (path === roots[1]) {
        events.push("remove second");
        throw failure;
      }
      if (path === roots[0]) events.push("remove first");
      remove(path, options);
    });
    syncBuiltinESMExports();
    await assert.rejects(teardown, failure);
    assert.deepEqual(events, ["stopped second", "stopped first", "remove second", "remove first"]);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    await Promise.all(stops.map(stop => stop()));
    for (const root of roots) remove(root, { recursive: true, force: true });
  }
});

test("board teardown closes the stream and continues after a controller stop error", async t => {
  const teardown = captureTeardown(t);
  const { root, home } = fixture(t);
  const stops: Array<() => Promise<void>> = [];
  const events: string[] = [];
  const streamFailure = new Error("stream close failed");
  const stopFailure = new Error("controller stop failed");
  try {
    const first = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
    stops.push(() => first.controller.stop());
    const second = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
    const stop = second.controller.stop.bind(second.controller);
    stops.push(stop);
    const stream = await openSse(second.info, "/api/events", t);
    const close = stream.close;
    t.mock.method(stream, "close", () => {
      close();
      events.push("stream");
      throw streamFailure;
    });
    first.controller.addStopHook(() => events.push("first"));
    t.mock.method(second.controller, "stop", async () => {
      await stop();
      events.push("second");
      throw stopFailure;
    });
    await assert.rejects(teardown, { name: "AggregateError", errors: [streamFailure, stopFailure] });
    assert.deepEqual(events, ["stream", "second", "first"]);
    assert.equal(fs.existsSync(root), false);
  } finally {
    await Promise.all(stops.map(stop => stop()));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
