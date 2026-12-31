import type { JobRecord } from "@herdr-bots/bots/runner";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { installFakeHc, type FakeHcTerminal } from "./support/fake-hc.mjs";

const CLI = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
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

async function waitFor<T>(label: string, fn: () => T | null | undefined | false, timeoutMs = 20000): Promise<T> {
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

function createBase(t: TestContext, prefix: string) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  mkdirSync(work, { recursive: true });
  const jobsDir = join(home, ".herdr-bots", "runtime", "jobs");
  function readMeta(jobId: string): JobRecord {
    return JSON.parse(readFileSync(join(jobsDir, `${jobId}.json`), "utf8"));
  }
  return { root, home, work, jobsDir, readMeta };
}

test("fake hc: launch args, labels, wrapper notice and notification use the managed path", async t => {
  const fx = createBase(t, "hb-exec-fake-");
  const fake = installFakeHc(fx.root);
  const owner = "t1";
  fake.writeState({
    seq: 9000,
    terminals: [{ address: owner, name: "owner", state: "live", status: null, labels: { kind: "agent" }, cols: 80, rows: 24 }],
  });
  fake.clearLogs();
  const runId = `run-${randomUUID().slice(0, 8)}`;
  const env = fake.env(cleanEnv({ HC_TERMINAL_ID: owner, BOTS_TEAM_RUN_ID: runId }));
  const script = 'process.stdout.write("fake-out\\n")';
  const commandArgs = [process.execPath, "-e", script, "arg with space", "中文"];
  const res = spawnSync(process.execPath, [
    CLI, "exec", "--home", fx.home, "--name", "fake job", "--scope", "scope-f", "--json", "--", ...commandArgs,
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 30000 });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const receipt = JSON.parse(res.stdout) as JobRecord;
  assert.equal(receipt.name, "fake job");
  assert.equal(receipt.owner, owner);
  assert.equal(receipt.scope, "scope-f");
  assert.equal(receipt.runId, runId);
  assert.match(String(receipt.hcTerminal), /^t\d+$/);

  const done = await waitFor("fake hc job completion and notification", () => {
    const meta = fx.readMeta(receipt.jobId);
    return meta.status === "exited" && meta.notified === true ? meta : null;
  });
  assert.equal(done.exitCode, 0);
  assert.equal(done.hcTerminal, receipt.hcTerminal);
  assert.equal(done.notifyError, null);
  assert.match(readFileSync(receipt.logFile, "utf8"), /fake-out\n/);

  const runEntry = fake.logs().find((entry: { cmd: string }) => entry.cmd === "run") as { args: string[] };
  assert.ok(runEntry, "hc run must be invoked");
  const argv = runEntry.args;
  assert.equal(argv[0], "run");
  for (const flag of ["--bg", "--rm", "--json", "--no-notify"]) assert.ok(argv.includes(flag), `missing ${flag}`);
  const labelValues: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--label") labelValues.push(argv[index + 1]);
  }
  assert.ok(labelValues.includes("kind=job"));
  assert.ok(labelValues.includes(`job=${receipt.jobId}`));
  assert.ok(labelValues.includes(`owner=${owner}`));
  assert.ok(labelValues.includes("scope=scope-f"));
  assert.ok(labelValues.includes(`run=${runId}`));
  const sep = argv.indexOf("--");
  assert.ok(sep > 0);
  const launched = argv.slice(sep + 1);
  assert.equal(launched[0], process.execPath);
  assert.equal(launched[1], join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "exec-job.mjs"));
  assert.deepEqual(launched.slice(launched.lastIndexOf("--") + 1), commandArgs);

  const sends = fake.logs().filter((entry: { cmd: string }) => entry.cmd === "send-delivered") as Array<{ target: string; text: string }>;
  assert.equal(sends.length, 1);
  assert.equal(sends[0].target, owner);
  assert.equal(sends[0].text, `[JOB] id=${receipt.jobId} name=fake job exit=0 log=${receipt.logFile}`);
  assert.equal(sends[0].text.includes("\n"), false);

  const state = fake.readState() as { terminals: FakeHcTerminal[] };
  const jobTerminal = state.terminals.find(entry => entry.address === receipt.hcTerminal)!;
  assert.equal(jobTerminal.labels.kind, "job");
  assert.equal(jobTerminal.labels.job, receipt.jobId);
});

test("fake hc: launch failures are recorded and reported without falling back", t => {
  const fx = createBase(t, "hb-exec-fakefail-");
  const fake = installFakeHc(fx.root);
  const env = fake.env(cleanEnv({ FAKE_HC_FAIL_RUN: "1" }));
  const res = spawnSync(process.execPath, [
    CLI, "exec", "--home", fx.home, "--json", "--", process.execPath, "-e", 'console.log("never")',
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 30000 });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /Failed to start job/);
  assert.match(res.stderr, /fake hc run failure/);

  const waitFail = spawnSync(process.execPath, [
    CLI, "exec", "--wait", "--home", fx.home, "--json", "--", process.execPath, "-e", 'console.log("never")',
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 30000 });
  assert.equal(waitFail.status, 1);
  assert.match(waitFail.stderr, /Failed to start job/);

  const listed = spawnSync(process.execPath, [
    CLI, "exec", "ls", "--all", "--home", fx.home, "--json",
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 30000 });
  assert.equal(listed.status, 0, listed.stderr || listed.stdout);
  const jobs = JSON.parse(listed.stdout) as JobRecord[];
  assert.equal(jobs.length, 2);
  for (const job of jobs) {
    assert.equal(job.status, "failed");
    assert.equal(job.exitCode, null);
    assert.match(String(job.error), /fake hc run failure/);
  }
});

test("fake hc: notification to a non-live owner records a diagnostic error", async t => {
  const fx = createBase(t, "hb-exec-fakedead-");
  const fake = installFakeHc(fx.root);
  const owner = "t1";
  fake.writeState({
    seq: 9000,
    terminals: [{ address: owner, name: "owner", state: "finished", status: null, labels: { kind: "agent" }, cols: 80, rows: 24 }],
  });
  fake.clearLogs();
  const env = fake.env(cleanEnv({ HC_TERMINAL_ID: owner }));
  const res = spawnSync(process.execPath, [
    CLI, "exec", "--home", fx.home, "--json", "--", process.execPath, "-e", 'console.log("dead owner")',
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 30000 });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const receipt = JSON.parse(res.stdout) as JobRecord;
  const done = await waitFor("job completion with dead owner diagnostic", () => {
    const meta = fx.readMeta(receipt.jobId);
    return meta.status === "exited" && typeof meta.notifyError === "string" && meta.notifyError.length > 0 ? meta : null;
  });
  assert.equal(done.notified, false);
  assert.match(String(done.notifyError), /not live|not reachable/);
  const sends = fake.logs().filter((entry: { cmd: string }) => entry.cmd === "send-delivered");
  assert.equal(sends.length, 0);
});

test("fake hc: ls reconciles a stale running record whose hc terminal is gone", t => {
  const fx = createBase(t, "hb-exec-fakestale-");
  const fake = installFakeHc(fx.root);
  const env = fake.env(cleanEnv());
  const record = {
    jobId: "jhctermstale",
    name: "stale hc job",
    cwd: fx.work,
    argv: [process.execPath, "-e", ""],
    owner: null,
    scope: null,
    runId: null,
    hcTerminal: "t404",
    pid: null,
    supervisorPid: null,
    status: "running",
    exitCode: null,
    signal: null,
    startedAt: new Date(Date.now() - 60000).toISOString(),
    finishedAt: null,
    logFile: join(fx.jobsDir, "jhctermstale.log"),
  };
  mkdirSync(fx.jobsDir, { recursive: true });
  writeFileSync(join(fx.jobsDir, `${record.jobId}.json`), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  const res = spawnSync(process.execPath, [
    CLI, "exec", "ls", "--all", "--home", fx.home, "--json",
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 30000 });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const jobs = JSON.parse(res.stdout) as JobRecord[];
  const found = jobs.find(job => job.jobId === record.jobId)!;
  assert.equal(found.status, "failed");
  assert.match(String(found.error), /hc terminal t404 not found/);
  assert.equal(fx.readMeta(record.jobId).status, "failed");
});
