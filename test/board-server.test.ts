import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { cleanEnv, fixture, openSse, request, startController, waitFor } from "./support/board-server.ts";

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
  const { root, home } = fixture(t);
  const env = cleanEnv();
  const name = `hb-srv-fr-${process.pid}-${Date.now().toString(36)}`.slice(0, 32).toLowerCase();
  const script = `let b="";process.stdin.setEncoding("utf8");process.stdin.on("data",d=>{b+=d;let i;while((i=b.indexOf("\\n"))>=0){const line=b.slice(0,i);b=b.slice(i+1);process.stdout.write("REAL_GOT:"+line+"\\r\\n");}});setInterval(()=>{},60000);`;
  const run = spawnSync("hc", ["run", "--bg", "--json", "--name", name, "--cwd", home, "--", process.execPath, "-e", script], {
    env, encoding: "utf8", timeout: 15000,
  });
  assert.equal(run.status, 0, `hc run failed: ${run.stderr}\n${run.stdout}`);
  const terminalId = JSON.parse(run.stdout).address as string;
  t.after(() => {
    spawnSync("hc", ["kill", terminalId], { env, timeout: 5000 });
    spawnSync("hc", ["rm", terminalId], { env, timeout: 5000 });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 150, terminalObserverKillGraceMs: 250,
  });
  const stream = await openSse(info, `/api/terminals/stream?id=${encodeURIComponent(terminalId)}&mode=interactive&history=100&cols=100&rows=30`);
  t.after(() => stream.close());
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
    const got = spawnSync("hc", ["get", terminalId, "--json"], { env, encoding: "utf8", timeout: 3000 });
    if (got.status !== 0) return false;
    const terminal = JSON.parse(got.stdout) as { cols?: number; rows?: number };
    return terminal.cols === 120 && terminal.rows === 40;
  }, terminal => terminal === true, 4000);
  if (process.platform !== "win32") {
    assert.ok(boardChildHcCount() >= 1, "active interactive stream should own an hc connect child");
  }

  stream.close();
  await waitFor(async () => {
    const got = spawnSync("hc", ["get", terminalId, "--json"], { env, encoding: "utf8", timeout: 3000 });
    if (got.status !== 0) return null;
    return JSON.parse(got.stdout) as { state?: string };
  }, terminal => terminal?.state === "live", 3000);
  if (process.platform !== "win32") {
    assert.equal(boardChildHcCount(), 1, "the shared hc connect client stays alive for events.subscribe after a single stream closes");
  }
  await controller.stop();
  await waitFor(async () => boardChildHcCount(), count => count === 0, 3500);
});
