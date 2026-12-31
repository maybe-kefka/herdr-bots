import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { HcFramedAttachSession } from "@herdr-bots/hc";
import { cleanEnv, fixture, onBoardCleanup, openSse, request, startController, waitFor, waitForProcessExit } from "./support/board-server.ts";

const hasRealHc = (() => {
  try {
    return spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).status === 0;
  } catch {
    return false;
  }
})();

function boardChildHcCount(): number {
  if (process.platform === "win32") return 0;
  const result = spawnSync("ps", ["-ww", "-eo", "pid=,ppid=,args="], { encoding: "utf8" });
  if (result.status !== 0) return 0;
  return result.stdout.split("\n").filter(line =>
    line.trim().split(/\s+/)[1] === String(process.pid) && /\bhc\b/.test(line) && /\b(connect|attach)\b/.test(line),
  ).length;
}

test("interactive stream integrates real hc connect through the board endpoints and detaches cleanly", { skip: !hasRealHc ? "hc is absent from PATH" : false }, async t => {
  const { home } = fixture(t);
  const env = cleanEnv();
  const name = `hb-srv-fr-${process.pid}-${Date.now().toString(36)}`.slice(0, 32).toLowerCase();
  const script = `let b="";process.stdin.setEncoding("utf8");process.stdin.on("data",d=>{b+=d;let i;while((i=b.indexOf("\\n"))>=0){const line=b.slice(0,i);b=b.slice(i+1);process.stdout.write("REAL_GOT:"+line+"\\r\\n");}});setInterval(()=>{},60000);`;
  const run = spawnSync("hc", ["run", "--bg", "--json", "--name", name, "--cwd", home, "--", process.execPath, "-e", script], {
    env, encoding: "utf8", timeout: 30000,
  });
  assert.equal(run.status, 0, `hc run failed: ${run.stderr}\n${run.stdout}`);
  const terminalId = JSON.parse(run.stdout).address as string;
  onBoardCleanup(t, () => {
    spawnSync("hc", ["kill", terminalId], { env, timeout: 15000 });
    spawnSync("hc", ["rm", terminalId], { env, timeout: 15000 });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 150, terminalObserverKillGraceMs: 250,
  });
  const stream = await openSse(info, `/api/terminals/stream?id=${encodeURIComponent(terminalId)}&mode=interactive&history=100&cols=100&rows=30`, t);
  const meta = await stream.nextEvent("meta");
  const metaJson = meta.json as { mode: string; streamId: string; cols: number; rows: number; state: string };
  assert.equal(metaJson.mode, "interactive");
  assert.match(metaJson.streamId, /^[A-Za-z0-9_-]{16,}$/);
  assert.equal(metaJson.cols, 100);
  assert.equal(metaJson.rows, 30);
  assert.equal(metaJson.state, "live");
  const streamId = metaJson.streamId;

  const post = (path: string, body: unknown) => request(info, path, {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify(body),
  });
  assert.equal((await post("/api/terminals/input", { streamId, data: Buffer.from("real 世界\n").toString("base64") })).status, 200);
  await stream.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("REAL_GOT:real 世界"));
  const read = await request(info, `/api/terminals/read?id=${encodeURIComponent(terminalId)}&lines=20`).then(response => response.json());
  assert.match(read.output, /REAL_GOT:real 世界/);

  assert.equal((await post("/api/terminals/resize", { streamId, cols: 120, rows: 40 })).status, 200);
  await waitFor(async () => {
    const got = spawnSync("hc", ["get", terminalId, "--json"], { env, encoding: "utf8", timeout: 15000 });
    if (got.status !== 0) return false;
    const terminal = JSON.parse(got.stdout) as { cols?: number; rows?: number };
    return terminal.cols === 120 && terminal.rows === 40;
  }, terminal => terminal === true, 15000);
  if (process.platform !== "win32") {
    assert.ok(boardChildHcCount() >= 1, "active interactive stream should own an hc connect child");
  }

  stream.close();
  await waitFor(async () => {
    const got = spawnSync("hc", ["get", terminalId, "--json"], { env, encoding: "utf8", timeout: 15000 });
    if (got.status !== 0) return null;
    return JSON.parse(got.stdout) as { state?: string };
  }, terminal => terminal?.state === "live", 15000);
  if (process.platform !== "win32") {
    assert.equal(boardChildHcCount(), 1, "the shared hc connect client stays alive for events.subscribe after a single stream closes");
  }
  await controller.stop();
  await waitFor(async () => boardChildHcCount(), count => count === 0, 15000);
});

test("real hc connect framed session echoes input, resizes the terminal and detaches cleanly", { skip: !hasRealHc ? "hc is absent from PATH" : false }, async t => {
  const { root } = fixture(t);
  const env = cleanEnv();
  const name = `hb-fr-${process.pid}-${Date.now().toString(36)}`.slice(0, 32).toLowerCase();
  const script = `let b="";process.stdin.setEncoding("utf8");process.stdin.on("data",d=>{b+=d;let i;while((i=b.indexOf("\\n"))>=0){const line=b.slice(0,i);b=b.slice(i+1);process.stdout.write("FRAMED_GOT:"+line+"\\r\\n");}});setInterval(()=>{},60000);`;
  const run = spawnSync("hc", ["run", "--bg", "--json", "--name", name, "--cwd", root, "--", process.execPath, "-e", script], {
    env, encoding: "utf8", timeout: 30000,
  });
  assert.equal(run.status, 0, `hc run failed: ${run.stderr}\n${run.stdout}`);
  const terminalId = JSON.parse(run.stdout).address as string;
  onBoardCleanup(t, () => {
    spawnSync("hc", ["kill", terminalId], { env, timeout: 15000 });
    spawnSync("hc", ["rm", terminalId], { env, timeout: 15000 });
  });

  const session = new HcFramedAttachSession({ env, handshakeTimeoutMs: 10000, requestTimeoutMs: 10000 });
  const data: Buffer[] = [];
  let closeEvent: unknown = null;
  try {
    const result = await session.attach({ terminal: terminalId, cols: 100, rows: 30, history: 200, observe: false, resizeNotifications: true });
    assert.ok(result.channel >= 1);
    assert.equal(result.cols, 100);
    assert.equal(result.rows, 30);
    session.on("data", (chunk: Buffer) => data.push(chunk));
    session.on("close", (info: unknown) => { closeEvent = info; });
    session.on("error", () => { /* covered by assertions */ });

    assert.equal(session.sendInput(Buffer.from("hello real 世界\n")), true);
    await waitFor(async () => Buffer.concat(data).toString("utf8"), text => text.includes("FRAMED_GOT:hello real 世界"), 15000);

    assert.equal(session.sendResize(120, 40), true);
    await waitFor(async () => {
      const got = spawnSync("hc", ["get", terminalId, "--json"], { env, encoding: "utf8", timeout: 15000 });
      if (got.status !== 0) return false;
      const terminal = JSON.parse(got.stdout) as { cols?: number; rows?: number };
      return terminal.cols === 120 && terminal.rows === 40;
    }, value => value, 15000);

    assert.equal(session.detach(), true);
    await waitFor(async () => closeEvent, value => value !== null, 15000);
    assert.equal((closeEvent as { graceful: boolean }).graceful, true);
    const live = spawnSync("hc", ["get", terminalId, "--json"], { env, encoding: "utf8", timeout: 15000 });
    assert.equal(live.status, 0, live.stderr);
    assert.equal((JSON.parse(live.stdout) as { state?: string }).state, "live");
  } finally {
    const child = session.child;
    if (child && child.exitCode === null && child.signalCode === null) {
      session.kill("SIGKILL");
      if (child.pid) await waitForProcessExit(child.pid, 15000);
    }
    session.dispose();
  }
});
