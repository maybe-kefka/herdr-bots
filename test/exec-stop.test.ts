import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { updateJobRecord } from "../dist/runner/exec-job-store.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const CLI = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
const hcProbe = spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8" });
const hcPath = hcProbe.status === 0 ? hcProbe.stdout?.trim().split(/\r?\n/)[0] : "";

function cleanEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || /^HC_/i.test(key) || key === "HERDR_BOTS_HOME" || key.startsWith("FAKE_HC_")) delete env[key];
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

function pathWithoutHc(): string {
  const dirs = [dirname(process.execPath), "/usr/bin", "/bin"];
  return process.platform === "win32" ? dirs.join(";") : dirs.join(":");
}

async function waitFor<T>(label: string, fn: () => T | null | undefined | false, timeoutMs = 15000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const value = fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolvePromise => setTimeout(resolvePromise, 50));
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError}` : ""}`);
}

function alive(pid: number | null | undefined): boolean {
  if (!Number.isInteger(pid) || (pid ?? 0) <= 0) return false;
  try {
    process.kill(pid as number, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function waitDead(pid: number): Promise<void> {
  await waitFor(`process ${pid} to exit`, () => !alive(pid), 12000);
}

function createDirectFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-stop-direct-"));
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  mkdirSync(work, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const jobsDir = join(home, ".herdr-bots", "runtime", "jobs");
  const env = cleanEnv({ PATH: pathWithoutHc() });
  function cli(args: string[], extra: Record<string, string | undefined> = {}) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: work,
      env: { ...env, ...extra },
      encoding: "utf8",
      timeout: 30000,
    });
  }
  function readMeta(jobId: string): Record<string, any> {
    return JSON.parse(readFileSync(join(jobsDir, `${jobId}.json`), "utf8"));
  }
  function writeMeta(record: Record<string, any>): void {
    mkdirSync(jobsDir, { recursive: true });
    writeFileSync(join(jobsDir, `${record.jobId}.json`), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  }
  return { root, home, work, jobsDir, env, cli, readMeta, writeMeta };
}

function baseRecord(jobsDir: string, overrides: Record<string, any>): Record<string, any> {
  return {
    jobId: "jdefault01",
    name: "crafted",
    cwd: jobsDir,
    argv: [process.execPath, "-e", ""],
    owner: "t1",
    scope: null,
    runId: null,
    hcTerminal: null,
    pid: null,
    supervisorPid: null,
    status: "running",
    exitCode: null,
    signal: null,
    startedAt: new Date(Date.now() - 60000).toISOString(),
    finishedAt: null,
    logFile: join(jobsDir, "jdefault01.log"),
    ...overrides,
  };
}

test("fallback stop terminates an owned direct job gracefully and keeps its log", async t => {
  const fx = createDirectFixture(t);
  const started = fx.cli([
    "exec", "--home", fx.home, "--name", "direct-stop", "--json", "--",
    process.execPath, "-e", 'process.stdout.write("direct-start\\n"); setInterval(() => {}, 1000);',
  ], { HC_TERMINAL_ID: "t-owner-a" });
  assert.equal(started.status, 0, started.stderr || started.stdout);
  const receipt = JSON.parse(started.stdout) as Record<string, any>;
  const running = await waitFor("running direct job", () => {
    const meta = fx.readMeta(receipt.jobId);
    if (meta.status !== "running" || !meta.supervisorPid || !meta.pid) return null;
    if (!existsSync(meta.logFile) || !readFileSync(meta.logFile, "utf8").includes("direct-start")) return null;
    return meta;
  });
  const stopped = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t-owner-a" });
  assert.equal(stopped.status, 0, stopped.stderr || stopped.stdout);
  const payload = JSON.parse(stopped.stdout) as Record<string, any>;
  assert.equal(payload.jobId, receipt.jobId);
  assert.equal(payload.stopped, true);
  assert.equal(payload.previousStatus, "running");
  assert.equal(payload.status, "stopped");
  assert.equal(payload.signal, "SIGTERM");
  assert.equal(payload.exitCode, null);

  const done = fx.readMeta(receipt.jobId);
  assert.equal(done.status, "stopped");
  assert.equal(done.signal, "SIGTERM");
  assert.ok(done.finishedAt);
  const log = readFileSync(done.logFile, "utf8");
  assert.match(log, /direct-start\n/);
  assert.equal(statSync(done.logFile).mode & 0o777, 0o600);
  await waitDead(running.pid);
  await waitDead(running.supervisorPid);

  const again = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t-owner-a" });
  assert.equal(again.status, 1);
  const againPayload = JSON.parse(again.stdout) as Record<string, any>;
  assert.equal(againPayload.ok, false);
  assert.match(String(againPayload.error), /already stopped|not running/i);
});

test("fallback stop rejects cross-session, missing owner and remote ownership without killing", async t => {
  const fx = createDirectFixture(t);
  const started = fx.cli([
    "exec", "--home", fx.home, "--json", "--",
    process.execPath, "-e", 'process.stdout.write("owned-job\\n"); setInterval(() => {}, 1000);',
  ], { HC_TERMINAL_ID: "t-owner-a" });
  assert.equal(started.status, 0, started.stderr || started.stdout);
  const receipt = JSON.parse(started.stdout) as Record<string, any>;
  const running = await waitFor("running owned job", () => {
    const meta = fx.readMeta(receipt.jobId);
    if (meta.status !== "running" || !meta.supervisorPid || !meta.pid) return null;
    if (!existsSync(meta.logFile) || !readFileSync(meta.logFile, "utf8").includes("owned-job")) return null;
    return meta;
  });
  try {
    const wrong = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t-owner-b" });
    assert.equal(wrong.status, 1);
    assert.match(String((JSON.parse(wrong.stdout) as Record<string, any>).error), /belongs to t-owner-a/);
    assert.equal(fx.readMeta(receipt.jobId).status, "running");
    assert.equal(alive(running.pid), true);

    const missing = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"]);
    assert.equal(missing.status, 1);
    assert.match(String((JSON.parse(missing.stdout) as Record<string, any>).error), /HC_TERMINAL_ID|owner/i);
    assert.equal(fx.readMeta(receipt.jobId).status, "running");

    const remote = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "remote/t1" });
    assert.equal(remote.status, 1);
    assert.match(String((JSON.parse(remote.stdout) as Record<string, any>).error), /remote/i);
    assert.equal(fx.readMeta(receipt.jobId).status, "running");
    assert.equal(alive(running.pid), true);

    const ok = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t-owner-a" });
    assert.equal(ok.status, 0, ok.stderr || ok.stdout);
    await waitDead(running.pid);
    await waitDead(running.supervisorPid);
  } finally {
    if (alive(running.pid)) process.kill(running.pid, "SIGKILL");
    if (alive(running.supervisorPid)) process.kill(running.supervisorPid, "SIGKILL");
  }

  const unownedStart = fx.cli([
    "exec", "--home", fx.home, "--json", "--",
    process.execPath, "-e", 'process.stdout.write("unowned-job\\n"); setInterval(() => {}, 1000);',
  ]);
  assert.equal(unownedStart.status, 0, unownedStart.stderr || unownedStart.stdout);
  const unowned = JSON.parse(unownedStart.stdout) as Record<string, any>;
  const unownedMeta = await waitFor("running unowned job", () => {
    const meta = fx.readMeta(unowned.jobId);
    return meta.status === "running" && meta.supervisorPid && meta.pid ? meta : null;
  });
  try {
    const denied = fx.cli(["exec", "stop", unowned.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t-owner-a" });
    assert.equal(denied.status, 1);
    assert.match(String((JSON.parse(denied.stdout) as Record<string, any>).error), /no.*owner|owner/i);
    assert.equal(fx.readMeta(unowned.jobId).status, "running");
    assert.equal(alive(unownedMeta.pid), true);
  } finally {
    if (alive(unownedMeta.pid)) process.kill(unownedMeta.pid, "SIGKILL");
    if (alive(unownedMeta.supervisorPid)) process.kill(unownedMeta.supervisorPid, "SIGKILL");
  }
});

test("fallback stop escalates to SIGKILL when the child ignores SIGTERM", async t => {
  const fx = createDirectFixture(t);
  const started = fx.cli([
    "exec", "--home", fx.home, "--name", "stubborn", "--json", "--",
    process.execPath, "-e", 'process.on("SIGTERM", () => {}); process.stdout.write("stubborn-start\\n"); setInterval(() => {}, 1000);',
  ], { HC_TERMINAL_ID: "t-owner-a" });
  assert.equal(started.status, 0, started.stderr || started.stdout);
  const receipt = JSON.parse(started.stdout) as Record<string, any>;
  const running = await waitFor("running stubborn job", () => {
    const meta = fx.readMeta(receipt.jobId);
    if (meta.status !== "running" || !meta.supervisorPid || !meta.pid) return null;
    if (!existsSync(meta.logFile) || !readFileSync(meta.logFile, "utf8").includes("stubborn-start")) return null;
    return meta;
  });
  try {
    const began = Date.now();
    const stopped = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t-owner-a" });
    assert.equal(stopped.status, 0, stopped.stderr || stopped.stdout);
    assert.ok(Date.now() - began >= 4000, "escalation waits for the grace period");
    const payload = JSON.parse(stopped.stdout) as Record<string, any>;
    assert.equal(payload.status, "stopped");
    assert.equal(payload.signal, "SIGKILL");
    const done = fx.readMeta(receipt.jobId);
    assert.equal(done.status, "stopped");
    assert.equal(done.signal, "SIGKILL");
    assert.match(readFileSync(done.logFile, "utf8"), /stubborn-start\n/);
    await waitDead(running.pid);
    await waitDead(running.supervisorPid);
  } finally {
    if (alive(running.pid)) process.kill(running.pid, "SIGKILL");
    if (alive(running.supervisorPid)) process.kill(running.supervisorPid, "SIGKILL");
  }
});

test("stop rejects invalid ids, missing records, already-ended and stale records", t => {
  const fx = createDirectFixture(t);
  for (const badId of ["../escape", "bad/slash", "ok id", ".hidden"]) {
    const res = fx.cli(["exec", "stop", badId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
    assert.equal(res.status, 1);
    assert.match(String((JSON.parse(res.stdout) as Record<string, any>).error), /Invalid job id/);
  }
  const missing = fx.cli(["exec", "stop", "jmissing01", "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(missing.status, 1);
  assert.match(String((JSON.parse(missing.stdout) as Record<string, any>).error), /Job not found/);

  const exited = baseRecord(fx.jobsDir, { jobId: "jalreadydone", status: "exited", exitCode: 0, finishedAt: new Date().toISOString() });
  fx.writeMeta(exited);
  const ended = fx.cli(["exec", "stop", exited.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(ended.status, 1);
  assert.match(String((JSON.parse(ended.stdout) as Record<string, any>).error), /already exited|not running/);
  assert.equal(fx.readMeta(exited.jobId).status, "exited");

  const stale = baseRecord(fx.jobsDir, { jobId: "jstaledirect", pid: 999999, supervisorPid: 999998 });
  fx.writeMeta(stale);
  const reconciled = fx.cli(["exec", "stop", stale.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(reconciled.status, 1);
  assert.match(String((JSON.parse(reconciled.stdout) as Record<string, any>).error), /no longer running|not running|stale/i);
  const staleOnDisk = fx.readMeta(stale.jobId);
  assert.equal(staleOnDisk.status, "failed");
  assert.match(String(staleOnDisk.error), /reconciled stale running job/);

  const remoteOwner = baseRecord(fx.jobsDir, { jobId: "jremoteowner", owner: "machine/t1" });
  fx.writeMeta(remoteOwner);
  const remoteRes = fx.cli(["exec", "stop", remoteOwner.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(remoteRes.status, 1);
  assert.match(String((JSON.parse(remoteRes.stdout) as Record<string, any>).error), /remote/i);
  assert.equal(fx.readMeta(remoteOwner.jobId).status, "running");
});

function createFakeFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-stop-fake-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  mkdirSync(work, { recursive: true });
  const jobsDir = join(home, ".herdr-bots", "runtime", "jobs");
  mkdirSync(jobsDir, { recursive: true });
  const fake = installFakeHc(root);
  function cli(args: string[], caller: string | undefined) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: work,
      env: fake.env(cleanEnv({ HC_TERMINAL_ID: caller })),
      encoding: "utf8",
      timeout: 20000,
    });
  }
  function writeMeta(record: Record<string, any>): void {
    writeFileSync(join(jobsDir, `${record.jobId}.json`), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  }
  function readMeta(jobId: string): Record<string, any> {
    return JSON.parse(readFileSync(join(jobsDir, `${jobId}.json`), "utf8"));
  }
  return { root, home, work, jobsDir, fake, cli, readMeta, writeMeta };
}

test("fake hc stop verifies ownership and target identity before any kill", t => {
  const fx = createFakeFixture(t);
  const jobId = "jhcidcheck01";
  fx.fake.writeState({
    seq: 9000,
    terminals: [
      { address: "t1", name: "owner", state: "live", labels: { kind: "agent" }, cols: 80, rows: 24 },
      { address: "t40", name: "job-other", state: "live", labels: { kind: "job", job: "jotherjob", owner: "t1" }, cols: 80, rows: 24 },
      { address: "t41", name: "board", state: "live", labels: { kind: "board" }, cols: 80, rows: 24 },
      { address: "t42", name: "job-finished", state: "finished", labels: { kind: "job", job: jobId, owner: "t1" }, cols: 80, rows: 24 },
    ],
  });
  fx.fake.clearLogs();
  const base = baseRecord(fx.jobsDir, { jobId, owner: "t1", hcTerminal: "t40" });

  fx.writeMeta(base);
  const wrongCaller = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t2");
  assert.equal(wrongCaller.status, 1);
  assert.match(String((JSON.parse(wrongCaller.stdout) as Record<string, any>).error), /belongs to t1/);
  const noCaller = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], undefined);
  assert.equal(noCaller.status, 1);
  assert.match(String((JSON.parse(noCaller.stdout) as Record<string, any>).error), /HC_TERMINAL_ID|owner/i);
  const remoteCaller = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "remote/t1");
  assert.equal(remoteCaller.status, 1);
  assert.match(String((JSON.parse(remoteCaller.stdout) as Record<string, any>).error), /remote/i);

  const wrongIdentity = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t1");
  assert.equal(wrongIdentity.status, 1);
  assert.match(String((JSON.parse(wrongIdentity.stdout) as Record<string, any>).error), /identity|does not match|refus/i);
  assert.equal(fx.fake.readState().terminals.find((entry: any) => entry.address === "t40")?.state, "live");
  assert.equal(fx.readMeta(jobId).status, "running");

  const protectedRec = baseRecord(fx.jobsDir, { jobId, owner: "t1", hcTerminal: "t41" });
  fx.writeMeta(protectedRec);
  const protectedRes = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t1");
  assert.equal(protectedRes.status, 1);
  assert.match(String((JSON.parse(protectedRes.stdout) as Record<string, any>).error), /identity|does not match|refus/i);
  assert.equal(fx.fake.readState().terminals.find((entry: any) => entry.address === "t41")?.state, "live");

  const remoteTarget = baseRecord(fx.jobsDir, { jobId, owner: "t1", hcTerminal: "machine/t9" });
  fx.writeMeta(remoteTarget);
  const remoteTargetRes = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t1");
  assert.equal(remoteTargetRes.status, 1);
  assert.match(String((JSON.parse(remoteTargetRes.stdout) as Record<string, any>).error), /remote/i);

  const missingTarget = baseRecord(fx.jobsDir, { jobId, owner: "t1", hcTerminal: "t404" });
  fx.writeMeta(missingTarget);
  const missingRes = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t1");
  assert.equal(missingRes.status, 1);
  assert.match(String((JSON.parse(missingRes.stdout) as Record<string, any>).error), /no longer running|not running|not found/i);
  assert.equal(fx.readMeta(jobId).status, "failed");

  const finishedTarget = baseRecord(fx.jobsDir, { jobId, owner: "t1", hcTerminal: "t42" });
  fx.writeMeta(finishedTarget);
  const finishedRes = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t1");
  assert.equal(finishedRes.status, 1);
  assert.match(String((JSON.parse(finishedRes.stdout) as Record<string, any>).error), /no longer running|not running|finished/i);
  assert.equal(fx.readMeta(jobId).status, "failed");

  const kills = fx.fake.logs().filter((entry: { cmd: string }) => entry.cmd === "kill");
  assert.deepEqual(kills, [], "no hc kill may be issued for rejected stops");
});

test("real hc stop verifies labels, terminates the owned job, preserves its log and removes the terminal", {
  skip: hcPath ? false : "hc is absent from PATH",
}, async t => {
  const root = mkdtempSync(join(tmpdir(), "hb-stop-real-"));
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  mkdirSync(work, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const jobsDir = join(home, ".herdr-bots", "runtime", "jobs");
  const tracked: string[] = [];
  const env = cleanEnv({ PATH: process.env.PATH ?? "" });
  function hc(args: string[]) {
    return spawnSync("hc", args, { env, encoding: "utf8", timeout: 15000 });
  }
  function readMeta(jobId: string): Record<string, any> {
    return JSON.parse(readFileSync(join(jobsDir, `${jobId}.json`), "utf8"));
  }
  function cleanup() {
    for (const address of [...tracked].reverse()) {
      spawnSync("hc", ["kill", address], { env, encoding: "utf8", timeout: 10000 });
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const res = spawnSync("hc", ["rm", address], { env, encoding: "utf8", timeout: 10000 });
        if (res.status === 0) break;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      }
    }
  }
  try {
    const suffix = randomUUID().slice(0, 8);
    const ownerOutput = join(root, "owner.out");
    const ownerScript = join(root, "owner.cjs");
    writeFileSync(ownerScript, `
      const fs = require("node:fs");
      process.stdout.write("\\x1b]7501;state=idle:app=fixture\\x07");
      process.stdin.on("data", data => fs.appendFileSync(process.argv[2], data.toString()));
      process.stdin.resume();
    `);
    const ownerRun = hc([
      "run", "--bg", "--no-notify", "--json", "--name", `hb-stop-${suffix}-owner`,
      "--cwd", root, "--no-parent", "--label", "kind=agent",
      "--", process.execPath, ownerScript, ownerOutput,
    ]);
    assert.equal(ownerRun.status, 0, ownerRun.stderr || ownerRun.stdout);
    const ownerAddress = (JSON.parse(ownerRun.stdout) as { address: string }).address;
    tracked.push(ownerAddress);

    const launch = spawnSync(process.execPath, [
      CLI, "exec", "--home", home, "--name", "real-stop-job", "--scope", `hb-stop-${suffix}`, "--json", "--",
      process.execPath, "-e", 'process.stdout.write("real-stop-start\\n"); setInterval(() => {}, 1000);',
    ], {
      cwd: work,
      env: cleanEnv({ PATH: process.env.PATH ?? "", HC_TERMINAL_ID: ownerAddress }),
      encoding: "utf8",
      timeout: 25000,
    });
    assert.equal(launch.status, 0, launch.stderr || launch.stdout);
    const receipt = JSON.parse(launch.stdout) as Record<string, any>;
    assert.ok(receipt.hcTerminal && !String(receipt.hcTerminal).includes("/"));
    tracked.push(String(receipt.hcTerminal));

    const running = await waitFor("running real hc job with log", () => {
      if (!existsSync(join(jobsDir, `${receipt.jobId}.json`))) return null;
      const meta = readMeta(receipt.jobId);
      if (meta.status !== "running" || !meta.pid || !meta.supervisorPid) return null;
      if (!existsSync(meta.logFile) || !readFileSync(meta.logFile, "utf8").includes("real-stop-start")) return null;
      return meta;
    });
    const live = await waitFor("live job terminal labels", () => {
      const res = hc(["get", String(receipt.hcTerminal), "--json"]);
      if (res.status !== 0) return null;
      const detail = JSON.parse(res.stdout) as Record<string, any>;
      return detail.state === "live" && detail.labels?.kind === "job" && detail.labels?.job === receipt.jobId ? detail : null;
    });
    assert.equal(live.parent, ownerAddress);
    assert.equal(live.labels.owner, ownerAddress);

    const denied = spawnSync(process.execPath, [
      CLI, "exec", "stop", receipt.jobId, "--home", home, "--json",
    ], {
      cwd: work,
      env: cleanEnv({ PATH: process.env.PATH ?? "", HC_TERMINAL_ID: "t-unrelated-session" }),
      encoding: "utf8",
      timeout: 25000,
    });
    assert.equal(denied.status, 1);
    assert.match(String((JSON.parse(denied.stdout) as Record<string, any>).error), /belongs to/);
    assert.equal(readMeta(receipt.jobId).status, "running");
    assert.equal(hc(["get", String(receipt.hcTerminal), "--json"]).status, 0);

    const stopped = spawnSync(process.execPath, [
      CLI, "exec", "stop", receipt.jobId, "--home", home, "--json",
    ], {
      cwd: work,
      env: cleanEnv({ PATH: process.env.PATH ?? "", HC_TERMINAL_ID: ownerAddress }),
      encoding: "utf8",
      timeout: 25000,
    });
    assert.equal(stopped.status, 0, stopped.stderr || stopped.stdout);
    const stopPayload = JSON.parse(stopped.stdout) as Record<string, any>;
    assert.equal(stopPayload.stopped, true);
    assert.equal(stopPayload.status, "stopped");
    assert.equal(stopPayload.signal, "SIGTERM");

    const done = readMeta(receipt.jobId);
    assert.equal(done.status, "stopped");
    assert.equal(done.signal, "SIGTERM");
    assert.ok(done.finishedAt);
    assert.match(readFileSync(done.logFile, "utf8"), /real-stop-start\n/);
    await waitDead(running.pid);
    await waitDead(running.supervisorPid);
    await waitFor("stopped job terminal removal", () => hc(["get", String(receipt.hcTerminal), "--json"]).status !== 0, 10000);
    const all = hc(["ls", "--all", "--json"]);
    assert.equal(all.status, 0, all.stderr);
    const terminals = (JSON.parse(all.stdout) as { terminals?: Array<Record<string, any>> }).terminals ?? [];
    assert.equal(terminals.some(terminal => terminal.address === receipt.hcTerminal), false);
    assert.equal(terminals.some(terminal => terminal.labels?.job === receipt.jobId), false);

    const notice = `[JOB] id=${receipt.jobId} name=real-stop-job exit=SIGTERM log=${done.logFile}`;
    await waitFor("owner receives single [JOB] stop notice", () => {
      if (!existsSync(ownerOutput)) return false;
      return readFileSync(ownerOutput, "utf8").includes(notice);
    }, 8000);
    const ownerText = readFileSync(ownerOutput, "utf8");
    assert.equal(ownerText.split(`[JOB] id=${receipt.jobId} `).length - 1, 1);
  } finally {
    cleanup();
  }
});


test("stop does not hold the job metadata lock while probing hc", {
  skip: process.platform === "win32" ? "POSIX shell stub" : false,
}, async t => {
  const fx = createDirectFixture(t);
  const bin = join(fx.root, "slow-hc-bin");
  mkdirSync(bin, { recursive: true });
  const marker = join(fx.root, "probe-started");
  const hc = join(bin, "hc");
  writeFileSync(hc, `#!/bin/sh
if [ "$1" = "get" ]; then
  printf x > "$SLOW_HC_MARKER"
  sleep 2
  printf '{"address":"%s","state":"live","labels":{"kind":"job","job":"%s","owner":"t1"}}\n' "$2" "$SLOW_JOB_ID"
  exit 0
fi
exit 1
`, { mode: 0o755 });
  const jobId = "jslowprobe01";
  fx.writeMeta(baseRecord(fx.jobsDir, { jobId, owner: "t1", hcTerminal: "t40" }));
  const child = spawn(process.execPath, [CLI, "exec", "stop", jobId, "--home", fx.home, "--json"], {
    cwd: fx.work,
    env: {
      ...fx.env,
      PATH: `${bin}:${pathWithoutHc()}`,
      HC_TERMINAL_ID: "t1",
      SLOW_HC_MARKER: marker,
      SLOW_JOB_ID: jobId,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = new Promise<number | null>(resolvePromise => child.on("close", code => resolvePromise(code)));
  await waitFor("hc probe start marker", () => existsSync(marker));
  const began = Date.now();
  const updated = updateJobRecord(fx.jobsDir, jobId, current => ({
    ...current,
    status: "stopped",
    signal: "SIGTERM",
    finishedAt: new Date().toISOString(),
  }));
  const elapsed = Date.now() - began;
  assert.ok(updated, "metadata update must succeed during the stop probe");
  assert.ok(elapsed < 1000, `metadata lock must not be held while probing hc (took ${elapsed}ms)`);
  const code = await closed;
  assert.equal(code, 1, "stop observes the externally finalized record");
});

test("escalation re-verifies wrapper/child identities before SIGKILL", async t => {
  const fx = createDirectFixture(t);
  const jobId = "jreuse00001";
  const wrapperScript = join(fx.root, "exec-job.mjs");
  writeFileSync(wrapperScript, `
process.on("SIGTERM", () => {});
process.on("SIGINT", () => {});
setInterval(() => {}, 1000);
`);
  const wrapper = spawn(process.execPath, [wrapperScript, "--job", jobId], { stdio: "ignore" });
  const unrelated = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  try {
    await waitFor("wrapper and unrelated processes alive", () =>
      process.kill(wrapper.pid as number, 0) && process.kill(unrelated.pid as number, 0));
    fx.writeMeta(baseRecord(fx.jobsDir, {
      jobId,
      owner: "t1",
      pid: unrelated.pid,
      supervisorPid: wrapper.pid,
      argv: ["/nonexistent/unrelated"],
    }));
    const stopped = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
    assert.equal(stopped.status, 0, stopped.stderr || stopped.stdout);
    const payload = JSON.parse(stopped.stdout) as Record<string, any>;
    assert.equal(payload.status, "stopped");
    assert.equal(payload.signal, "SIGKILL");
    await waitFor("verified wrapper exit", () => wrapper.exitCode !== null || wrapper.signalCode !== null);
    assert.equal(wrapper.signalCode, "SIGKILL");
    assert.equal(alive(unrelated.pid), true, "PID-reused unrelated process must survive escalation");
    assert.equal(unrelated.exitCode, null, "unrelated process must not be killed");
  } finally {
    if (alive(wrapper.pid)) process.kill(wrapper.pid as number, "SIGKILL");
    if (alive(unrelated.pid)) process.kill(unrelated.pid as number, "SIGKILL");
  }
});
