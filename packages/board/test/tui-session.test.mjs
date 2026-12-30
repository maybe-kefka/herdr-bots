import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ProcessTerminal } from "@earendil-works/pi-tui/dist/terminal.js";
import { createBoardServer } from "@herdr-bots/board/server";
import { runTuiSession } from "../dist/lifecycle/tui-session.js";

for (const exit of ["quit", "SIGHUP", "start error"]) {
  test(`Board TUI releases its lease and signal listeners on ${exit}`, async t => {
    const home = mkdtempSync(join(tmpdir(), "board-tui-session-"));
    const server = createBoardServer({ home, host: "127.0.0.1", port: 0, hcEnabled: false, livenessEnabled: false });
    t.after(async () => {
      await server.stop();
      rmSync(home, { recursive: true, force: true });
    });
    const info = await server.start();
    const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
    const listeners = () => signals.map(signal => process.listeners(signal));
    const before = listeners();
    const write = process.stdout.write.bind(process.stdout);
    t.mock.method(process.stdout, "write", (data, ...args) => {
      if (typeof data === "string" && data.startsWith("\x1b")) return true;
      return write(data, ...args);
    });
    t.mock.method(ProcessTerminal.prototype, "start", input => {
      if (exit === "start error") throw new Error("terminal unavailable");
      setImmediate(() => exit === "quit" ? input("\x03") : process.emit(exit));
    });
    const stop = t.mock.method(ProcessTerminal.prototype, "stop", () => {});
    const session = runTuiSession({ home, hostHome: home, sessionId: "board-tui-test", env: {} });
    if (exit === "start error") await assert.rejects(session, /terminal unavailable/);
    else assert.equal(await session, 0);
    assert.deepEqual(listeners(), before);
    assert.equal(stop.mock.callCount(), 1);
    const health = await fetch(info.url + "/api/health");
    assert.equal((await health.json()).activeSessions, 0);
  });
}
