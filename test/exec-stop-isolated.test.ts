import { formatExitLabel, type JobRecord } from "@herdr-bots/bots/runner";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { installFakeHc } from "./support/fake-hc.mjs";
import { CLI, alive, baseRecord, cleanEnv, createDirectFixture, waitDead, waitFor } from "./support/exec-stop.ts";

test("fallback stop terminates an owned direct job gracefully and keeps its log", async t => {
  const fx = createDirectFixture(t);
  const started = fx.cli([
    "exec", "--home", fx.home, "--name", "direct-stop", "--json", "--",
    process.execPath, "-e", 'process.stdout.write("direct-start\\n"); setInterval(() => {}, 1000);',
  ], { HC_TERMINAL_ID: "t-owner-a" });
  assert.equal(started.status, 0, started.stderr || started.stdout);
  const receipt = JSON.parse(started.stdout) as JobRecord;
  const running = await waitFor("running direct job", () => {
    const meta = fx.readMeta(receipt.jobId);
    if (meta.status !== "running" || !meta.supervisorPid || !meta.pid) return null;
    if (!existsSync(meta.logFile) || !readFileSync(meta.logFile, "utf8").includes("direct-start")) return null;
    return meta;
  });
  const stopped = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t-owner-a" });
  assert.equal(stopped.status, 0, stopped.stderr || stopped.stdout);
  const payload = JSON.parse(stopped.stdout) as Record<string, unknown>;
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
  const againPayload = JSON.parse(again.stdout) as Record<string, unknown>;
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
  const receipt = JSON.parse(started.stdout) as JobRecord;
  const running = await waitFor("running owned job", () => {
    const meta = fx.readMeta(receipt.jobId);
    if (meta.status !== "running" || !meta.supervisorPid || !meta.pid) return null;
    if (!existsSync(meta.logFile) || !readFileSync(meta.logFile, "utf8").includes("owned-job")) return null;
    return meta;
  });
  try {
    const wrong = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t-owner-b" });
    assert.equal(wrong.status, 1);
    assert.match(String((JSON.parse(wrong.stdout) as Record<string, unknown>).error), /belongs to t-owner-a/);
    assert.equal(fx.readMeta(receipt.jobId).status, "running");
    assert.equal(alive(running.pid), true);

    const missing = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"]);
    assert.equal(missing.status, 1);
    assert.match(String((JSON.parse(missing.stdout) as Record<string, unknown>).error), /HC_TERMINAL_ID|owner/i);
    assert.equal(fx.readMeta(receipt.jobId).status, "running");

    const remote = fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "remote/t1" });
    assert.equal(remote.status, 1);
    assert.match(String((JSON.parse(remote.stdout) as Record<string, unknown>).error), /remote/i);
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
  const unowned = JSON.parse(unownedStart.stdout) as JobRecord;
  const unownedMeta = await waitFor("running unowned job", () => {
    const meta = fx.readMeta(unowned.jobId);
    return meta.status === "running" && meta.supervisorPid && meta.pid ? meta : null;
  });
  try {
    const denied = fx.cli(["exec", "stop", unowned.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t-owner-a" });
    assert.equal(denied.status, 1);
    assert.match(String((JSON.parse(denied.stdout) as Record<string, unknown>).error), /no.*owner|owner/i);
    assert.equal(fx.readMeta(unowned.jobId).status, "running");
    assert.equal(alive(unownedMeta.pid), true);
  } finally {
    if (alive(unownedMeta.pid)) process.kill(unownedMeta.pid, "SIGKILL");
    if (alive(unownedMeta.supervisorPid)) process.kill(unownedMeta.supervisorPid, "SIGKILL");
  }
});

test("stop rejects invalid ids, missing records, already-ended and stale records", t => {
  const fx = createDirectFixture(t);
  for (const badId of ["../escape", "bad/slash", "ok id", ".hidden"]) {
    const res = fx.cli(["exec", "stop", badId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
    assert.equal(res.status, 1);
    assert.match(String((JSON.parse(res.stdout) as Record<string, unknown>).error), /Invalid job id/);
  }
  const missing = fx.cli(["exec", "stop", "jmissing01", "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(missing.status, 1);
  assert.match(String((JSON.parse(missing.stdout) as Record<string, unknown>).error), /Job not found/);

  const exited = baseRecord(fx.jobsDir, { jobId: "jalreadydone", status: "exited", exitCode: 0, finishedAt: new Date().toISOString() });
  fx.writeMeta(exited);
  const ended = fx.cli(["exec", "stop", exited.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(ended.status, 1);
  assert.match(String((JSON.parse(ended.stdout) as Record<string, unknown>).error), /already exited|not running/);
  assert.equal(fx.readMeta(exited.jobId).status, "exited");

  const stale = baseRecord(fx.jobsDir, { jobId: "jstaledirect", pid: 999999, supervisorPid: 999998 });
  fx.writeMeta(stale);
  const reconciled = fx.cli(["exec", "stop", stale.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(reconciled.status, 1);
  assert.match(String((JSON.parse(reconciled.stdout) as Record<string, unknown>).error), /no longer running|not running|stale/i);
  const staleOnDisk = fx.readMeta(stale.jobId);
  assert.equal(staleOnDisk.status, "failed");
  assert.match(String(staleOnDisk.error), /reconciled stale running job/);

  const remoteOwner = baseRecord(fx.jobsDir, { jobId: "jremoteowner", owner: "machine/t1" });
  fx.writeMeta(remoteOwner);
  const remoteRes = fx.cli(["exec", "stop", remoteOwner.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(remoteRes.status, 1);
  assert.match(String((JSON.parse(remoteRes.stdout) as Record<string, unknown>).error), /remote/i);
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
  function writeMeta(record: JobRecord): void {
    writeFileSync(join(jobsDir, `${record.jobId}.json`), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  }
  function readMeta(jobId: string): JobRecord {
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
  assert.match(String((JSON.parse(wrongCaller.stdout) as Record<string, unknown>).error), /belongs to t1/);
  const noCaller = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], undefined);
  assert.equal(noCaller.status, 1);
  assert.match(String((JSON.parse(noCaller.stdout) as Record<string, unknown>).error), /HC_TERMINAL_ID|owner/i);
  const remoteCaller = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "remote/t1");
  assert.equal(remoteCaller.status, 1);
  assert.match(String((JSON.parse(remoteCaller.stdout) as Record<string, unknown>).error), /remote/i);

  const wrongIdentity = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t1");
  assert.equal(wrongIdentity.status, 1);
  assert.match(String((JSON.parse(wrongIdentity.stdout) as Record<string, unknown>).error), /identity|does not match|refus/i);
  assert.equal(fx.fake.readState().terminals.find((entry: { address: string }) => entry.address === "t40")?.state, "live");
  assert.equal(fx.readMeta(jobId).status, "running");

  const protectedRec = baseRecord(fx.jobsDir, { jobId, owner: "t1", hcTerminal: "t41" });
  fx.writeMeta(protectedRec);
  const protectedRes = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t1");
  assert.equal(protectedRes.status, 1);
  assert.match(String((JSON.parse(protectedRes.stdout) as Record<string, unknown>).error), /identity|does not match|refus/i);
  assert.equal(fx.fake.readState().terminals.find((entry: { address: string }) => entry.address === "t41")?.state, "live");

  const remoteTarget = baseRecord(fx.jobsDir, { jobId, owner: "t1", hcTerminal: "machine/t9" });
  fx.writeMeta(remoteTarget);
  const remoteTargetRes = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t1");
  assert.equal(remoteTargetRes.status, 1);
  assert.match(String((JSON.parse(remoteTargetRes.stdout) as Record<string, unknown>).error), /remote/i);

  const missingTarget = baseRecord(fx.jobsDir, { jobId, owner: "t1", hcTerminal: "t404" });
  fx.writeMeta(missingTarget);
  const missingRes = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t1");
  assert.equal(missingRes.status, 1);
  assert.match(String((JSON.parse(missingRes.stdout) as Record<string, unknown>).error), /no longer running|not running|not found/i);
  assert.equal(fx.readMeta(jobId).status, "failed");

  const finishedTarget = baseRecord(fx.jobsDir, { jobId, owner: "t1", hcTerminal: "t42" });
  fx.writeMeta(finishedTarget);
  const finishedRes = fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], "t1");
  assert.equal(finishedRes.status, 1);
  assert.match(String((JSON.parse(finishedRes.stdout) as Record<string, unknown>).error), /no longer running|not running|finished/i);
  assert.equal(fx.readMeta(jobId).status, "failed");

  const kills = fx.fake.logs().filter((entry: { cmd: string }) => entry.cmd === "kill");
  assert.deepEqual(kills, [], "no hc kill may be issued for rejected stops");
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
    const payload = JSON.parse(stopped.stdout) as Record<string, unknown>;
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

test("formatExitLabel reports a running job without an exit or signal as unknown", t => {
  const fx = createDirectFixture(t);
  const record = (overrides: Partial<JobRecord>) => baseRecord(fx.jobsDir, overrides);
  assert.equal(formatExitLabel(record({ status: "running", exitCode: null, signal: null })), "-");
  assert.equal(formatExitLabel(record({ status: "exited", exitCode: 0, signal: null })), "0");
  assert.equal(formatExitLabel(record({ status: "failed", exitCode: 1, signal: null })), "1");
  assert.equal(formatExitLabel(record({ status: "stopped", exitCode: null, signal: "SIGTERM" })), "SIGTERM");
  assert.equal(formatExitLabel(record({ status: "exited", exitCode: null, signal: null })), "failed");
  assert.equal(formatExitLabel(record({ status: "failed", exitCode: null, signal: null })), "failed");
});

test("bots exec started and ls print exit=- while a job is still running", async t => {
  const fx = createDirectFixture(t);
  const started = fx.cli([
    "exec", "--home", fx.home, "--name", "running-label", "--",
    process.execPath, "-e", 'process.stdout.write("alive\\n"); setInterval(() => {}, 1000);',
  ], { HC_TERMINAL_ID: "t-owner-run" });
  assert.equal(started.status, 0, started.stderr || started.stdout);
  const match = started.stdout.match(/^started (\S+) /m);
  assert.ok(match, started.stdout);
  const jobId = match[1];
  const running = await waitFor("running direct job metadata", () => {
    const meta = fx.readMeta(jobId);
    return meta.status === "running" && meta.pid && meta.supervisorPid ? meta : null;
  });
  try {
    assert.match(started.stdout, /^started \S+ name=running-label status=running exit=- /m);
    assert.equal(started.stdout.includes("exit=failed"), false, started.stdout);

    const plain = fx.cli(["exec", "ls", "--home", fx.home]);
    assert.equal(plain.status, 0, plain.stderr || plain.stdout);
    const line = plain.stdout.split("\n").find(entry => entry.includes(` ${jobId} name=running-label `));
    assert.ok(line, plain.stdout);
    assert.match(line, / status=running exit=- log=/);
    assert.equal(plain.stdout.includes("exit=failed"), false, plain.stdout);

    const json = fx.cli(["exec", "ls", "--home", fx.home, "--json"]);
    assert.equal(json.status, 0, json.stderr || json.stdout);
    const listed = (JSON.parse(json.stdout) as JobRecord[]).find(job => job.jobId === jobId);
    assert.ok(listed, json.stdout);
    assert.equal(listed.status, "running");
    assert.equal(listed.exitCode, null);
    assert.equal(formatExitLabel(listed), "-");
  } finally {
    fx.cli(["exec", "stop", jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t-owner-run" });
    await waitDead(running.pid);
    await waitDead(running.supervisorPid);
  }
});
