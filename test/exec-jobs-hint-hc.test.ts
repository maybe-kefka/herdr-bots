import { readJobRecord, updateJobRecord, type JobRecord } from "@herdr-bots/bots/runner";
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { installFakeHc } from "./support/fake-hc.mjs";
import { cleanEnv, createDirectFixture, waitFor } from "./support/exec-stop.ts";

type FakeLog = { cmd: string; args?: string[]; target?: string; text?: string };

function seedOwner(fake: ReturnType<typeof installFakeHc>, owner: string, status: string): void {
  fake.writeState({
    seq: 9000,
    terminals: [{ address: owner, name: "owner", state: "live", status, labels: { kind: "agent" }, cols: 80, rows: 24 }],
  });
  fake.clearLogs();
}

function fakeJobFixture(t: TestContext, owner: string, status: string, extra: Record<string, string> = {}) {
  const fx = createDirectFixture(t);
  const fake = installFakeHc(fx.root);
  seedOwner(fake, owner, status);
  const env = fake.env(cleanEnv({ HC_TERMINAL_ID: owner, BOTS_EXEC_HINT_POLL_MS: "50", ...extra }));
  const run = (args: string[]) => fx.cli(args, env);
  return { fx, fake, owner, run };
}

function hintDeliveries(fake: ReturnType<typeof installFakeHc>): FakeLog[] {
  return (fake.logs() as FakeLog[]).filter(entry =>
    entry.cmd === "send-delivered" && String(entry.text).startsWith("[JOB_HINT]"));
}

test("fake hc: [JOB_HINT] fires on interval, throttles, updates metadata and stops at exit", async t => {
  const owner = "t-hint";
  const { fx, fake, run } = fakeJobFixture(t, owner, "idle");
  const res = run([
    "exec", "--home", fx.home, "--name", "hint job", "--hint-interval", "1", "--json", "--",
    process.execPath, "-e", 'console.log("start"); setTimeout(() => {}, 2600)',
  ]);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const receipt = JSON.parse(res.stdout) as JobRecord;
  const first = await waitFor("first [JOB_HINT]", () => {
    const lines = hintDeliveries(fake);
    return lines.length >= 1 ? lines[0] : null;
  }, 8000);
  assert.equal(first.target, owner);
  const line = String(first.text);
  const jobId = receipt.jobId;
  assert.ok(line.startsWith(`[JOB_HINT] id=${jobId} name=hint job elapsed=`), line);
  assert.match(line, / elapsed=\d+s silent=\d+s interval=1s /);
  assert.ok(line.endsWith(
    `log=${receipt.logFile} | adjust: bots exec hint ${jobId} --interval <sec|0> | log: bots exec log ${jobId} --tail 30 | stop: bots exec stop ${jobId}`,
  ), line);
  const persisted = await waitFor("persisted hint metadata", () => {
    const meta = readJobRecord(fx.jobsDir, jobId);
    return meta && meta.hintCount >= 1 && meta.lastHintAt ? meta : null;
  }, 5000);
  assert.equal(persisted.hintUpdatedAt, null);
  await waitFor("second throttled [JOB_HINT]", () => hintDeliveries(fake).length >= 2, 5000);
  await waitFor("fake hc job exit and notification", () => {
    const meta = readJobRecord(fx.jobsDir, jobId);
    return meta && meta.status === "exited" && meta.notified === true ? meta : null;
  }, 8000);
  const settled = hintDeliveries(fake).length;
  await new Promise(resolvePromise => setTimeout(resolvePromise, 500));
  assert.equal(hintDeliveries(fake).length, settled, "no hints may arrive after exit");
  assert.ok(settled >= 2 && settled <= 4, `expected throttled hints, got ${settled}`);
  const done = readJobRecord(fx.jobsDir, jobId);
  assert.ok(done);
  assert.equal(done.hintIntervalSec, 1);
  assert.ok(done.hintCount >= 1 && done.hintCount <= settled);
  assert.ok(done.lastHintAt);
  const jobNotification = (fake.logs() as FakeLog[]).find(entry =>
    entry.cmd === "send-delivered" && entry.text === `[JOB] id=${jobId} name=hint job exit=0 log=${receipt.logFile}`);
  assert.ok(jobNotification, "[JOB] exit notification must not regress");
});

test("fake hc: --hint-interval 0 disables hints while keeping exit notification", async t => {
  const { fx, fake, run } = fakeJobFixture(t, "t-hint0", "idle");
  const res = run([
    "exec", "--home", fx.home, "--name", "quiet job", "--hint-interval", "0", "--json", "--",
    process.execPath, "-e", "setTimeout(() => {}, 1200)",
  ]);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const receipt = JSON.parse(res.stdout) as JobRecord;
  await waitFor("quiet job exit and notification", () => {
    const meta = readJobRecord(fx.jobsDir, receipt.jobId);
    return meta && meta.status === "exited" && meta.notified === true ? meta : null;
  }, 8000);
  const done = readJobRecord(fx.jobsDir, receipt.jobId);
  assert.ok(done);
  assert.equal(done.hintIntervalSec, 0);
  assert.equal(done.hintCount, 0);
  assert.equal(done.lastHintAt, null);
  assert.equal(hintDeliveries(fake).length, 0);
  const jobNotification = (fake.logs() as FakeLog[]).find(entry =>
    entry.cmd === "send-delivered" && entry.text === `[JOB] id=${receipt.jobId} name=quiet job exit=0 log=${receipt.logFile}`);
  assert.ok(jobNotification);
});

test("fake hc: a busy owner blocks no child progress and retries are throttled, not stacked", async t => {
  const { fx, fake, run } = fakeJobFixture(t, "t-busy", "working");
  const res = run([
    "exec", "--home", fx.home, "--name", "busy owner job", "--hint-interval", "1", "--json", "--",
    process.execPath, "-e", 'console.log("busy-child"); setTimeout(() => {}, 2400)',
  ]);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const receipt = JSON.parse(res.stdout) as JobRecord;
  await waitFor("busy owner job exit and notification", () => {
    const meta = readJobRecord(fx.jobsDir, receipt.jobId);
    return meta && meta.status === "exited" && meta.notified === true ? meta : null;
  }, 8000);
  assert.equal(hintDeliveries(fake).length, 0);
  const attempts = (fake.logs() as FakeLog[]).filter(entry =>
    entry.cmd === "send" && Array.isArray(entry.args) && entry.args.includes("--if"));
  assert.ok(attempts.length >= 1, "wrapper must attempt idle delivery");
  assert.ok(attempts.length <= 3, `failed deliveries must be throttled, got ${attempts.length}`);
  const done = readJobRecord(fx.jobsDir, receipt.jobId);
  assert.ok(done);
  assert.equal(done.hintCount, 0);
  assert.equal(done.lastHintAt, null);
  const logText = (await import("node:fs")).readFileSync(receipt.logFile, "utf8");
  assert.match(logText, /busy-child/);
});

test("fake hc: wrapper reads dynamically adjusted hintIntervalSec while running", async t => {
  const { fx, fake, run } = fakeJobFixture(t, "t-dynamic", "idle");
  const res = run([
    "exec", "--home", fx.home, "--name", "dynamic hint", "--hint-interval", "0", "--json", "--",
    process.execPath, "-e", "setTimeout(() => {}, 2300)",
  ]);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const receipt = JSON.parse(res.stdout) as JobRecord;
  await waitFor("wrapper running metadata", () => {
    const meta = readJobRecord(fx.jobsDir, receipt.jobId);
    return meta && meta.supervisorPid ? meta : null;
  }, 5000);
  const stamp = new Date().toISOString();
  const updated = updateJobRecord(fx.jobsDir, receipt.jobId, current => ({
    ...current,
    hintIntervalSec: 1,
    hintUpdatedAt: stamp,
  }));
  assert.ok(updated);
  assert.equal(updated.hintIntervalSec, 1);
  const delivered = await waitFor("hint after dynamic adjustment", () => {
    const lines = hintDeliveries(fake);
    return lines.length >= 1 ? lines[0] : null;
  }, 6000);
  assert.ok(String(delivered.text).includes("interval=1s "), delivered.text);
  await waitFor("dynamic job exit", () => fx.readMeta(receipt.jobId).status === "exited" ? true : null, 8000);
  const done = readJobRecord(fx.jobsDir, receipt.jobId);
  assert.ok(done);
  assert.equal(done.hintIntervalSec, 1);
  assert.equal(done.hintUpdatedAt, stamp);
  assert.ok(done.hintCount >= 1);
});
