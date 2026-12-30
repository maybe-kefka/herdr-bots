import type { JobRecord, WaitJobResult } from "@herdr-bots/bots/runner";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { installFakeHc, type FakeHcTerminal } from "./support/fake-hc.mjs";

type WaitPayload = JobRecord & Omit<WaitJobResult, "record">;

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

async function waitFor<T>(label: string, fn: () => T | null | undefined | false, timeoutMs = 12000): Promise<T> {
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
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 20000 });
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
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 20000 });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /Failed to start job/);
  assert.match(res.stderr, /fake hc run failure/);

  const waitFail = spawnSync(process.execPath, [
    CLI, "exec", "--wait", "--home", fx.home, "--json", "--", process.execPath, "-e", 'console.log("never")',
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 20000 });
  assert.equal(waitFail.status, 1);
  assert.match(waitFail.stderr, /Failed to start job/);

  const listed = spawnSync(process.execPath, [
    CLI, "exec", "ls", "--all", "--home", fx.home, "--json",
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 20000 });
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
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 20000 });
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

test("real hc: exec manages terminal labels, log, single-line [JOB] notice and auto-removal", {
  skip: hcPath ? false : "hc is absent from PATH",
}, async t => {
  const fx = createBase(t, "hb-exec-real-");
  const suffix = randomUUID().slice(0, 8);
  const prefix = `hb-exec-${suffix}`;
  const tracked: string[] = [];
  const trackedJobs: string[] = [];
  const ownerOutput = join(fx.root, "owner.out");
  const ownerScript = join(fx.root, "owner.cjs");
  writeFileSync(ownerScript, `
    const fs = require("node:fs");
    process.stdout.write("\\x1b]7501;state=idle:app=fixture\\x07");
    process.stdin.on("data", data => fs.appendFileSync(process.argv[2], data.toString()));
    process.stdin.resume();
  `);
  const env = cleanEnv({ PATH: process.env.PATH ?? "" });
  function hc(args: string[]) {
    return spawnSync("hc", args, { env, encoding: "utf8", timeout: 15000 });
  }
  async function waitForGone(address: string) {
    await waitFor(`terminal ${address} to be removed`, () => {
      const res = hc(["get", address, "--json"]);
      return res.status !== 0;
    }, 8000);
  }
  function cleanup() {
    for (const address of [...trackedJobs, ...tracked].reverse()) {
      spawnSync("hc", ["kill", address], { env, encoding: "utf8", timeout: 10000 });
      spawnSync("hc", ["rm", address], { env, encoding: "utf8", timeout: 10000 });
    }
  }

  try {
    const ownerName = `${prefix}-owner`;
    const ownerRun = hc([
      "run", "--bg", "--no-notify", "--json", "--name", ownerName, "--cwd", fx.root, "--no-parent",
      "--label", "kind=agent", "--", process.execPath, ownerScript, ownerOutput,
    ]);
    assert.equal(ownerRun.status, 0, ownerRun.stderr || ownerRun.stdout);
    const ownerAddress = (JSON.parse(ownerRun.stdout) as { address: string }).address;
    tracked.push(ownerAddress);

    const runId = `run-${suffix}`;
    const injected = join(fx.root, "injected-by-arg");
    const commandArgs = [
      process.execPath, "-e",
      'console.log("begin"); setTimeout(() => { console.log(JSON.stringify(process.argv.slice(1))); console.error("done-err"); }, 500);',
      `$(touch ${injected})`, "中文 🚀", "--flag", "a\"b'c", "space arg",
    ];
    const launch = spawnSync(process.execPath, [
      CLI, "exec", "--home", fx.home, "--name", "real job", "--scope", "p3-exec", "--json", "--", ...commandArgs,
    ], {
      cwd: fx.work,
      env: cleanEnv({ PATH: process.env.PATH ?? "", HC_TERMINAL_ID: ownerAddress, BOTS_TEAM_RUN_ID: runId }),
      encoding: "utf8",
      timeout: 25000,
    });
    assert.equal(launch.status, 0, launch.stderr || launch.stdout);
    const receipt = JSON.parse(launch.stdout) as JobRecord;
    assert.ok(receipt.hcTerminal && !String(receipt.hcTerminal).includes("/"));
    trackedJobs.push(receipt.hcTerminal);
    assert.equal(receipt.owner, ownerAddress);
    assert.equal(receipt.scope, "p3-exec");
    assert.equal(receipt.runId, runId);

    const live = await waitFor("hc terminal labels", () => {
      const res = hc(["get", String(receipt.hcTerminal), "--json"]);
      if (res.status !== 0) return null;
      const terminal = JSON.parse(res.stdout) as { address: string; parent: string; state: string; labels: Record<string, string> };
      return terminal.labels?.kind === "job" && terminal.labels?.job === receipt.jobId ? terminal : null;
    });
    assert.equal(live.state, "live");
    assert.equal(live.labels.owner, ownerAddress);
    assert.equal(live.labels.scope, "p3-exec");
    assert.equal(live.labels.run, runId);
    assert.equal(live.parent, ownerAddress, "job terminal must be visible as a child of the owner");

    const notice = `[JOB] id=${receipt.jobId} name=real job exit=0 log=${receipt.logFile}`;
    await waitFor("single-line [JOB] notification in owner terminal", () => {
      if (!existsSync(ownerOutput)) return false;
      return readFileSync(ownerOutput, "utf8").includes(notice);
    }, 8000);
    const ownerText = readFileSync(ownerOutput, "utf8");
    assert.equal(ownerText.split(`[JOB] id=${receipt.jobId}`).length - 1, 1, "exactly one notification");

    const done = await waitFor("real hc job metadata completion", () => {
      const meta = fx.readMeta(receipt.jobId);
      return meta.status === "exited" && meta.notified === true ? meta : null;
    });
    assert.equal(done.exitCode, 0);
    assert.equal(done.notifyError, null);
    assert.equal(done.pid > 0, true);

    const log = readFileSync(receipt.logFile, "utf8");
    assert.match(log, /begin\n/);
    assert.match(log, /done-err\n/);
    const expectedArgs = commandArgs.slice(3);
    assert.ok(log.includes(JSON.stringify(expectedArgs)), "argv survives hc and the Node wrapper");
    assert.equal(existsSync(injected), false, "shell metacharacters stay literal");
    assert.equal(statSync(receipt.logFile).mode & 0o777, 0o600);
    assert.equal(statSync(join(fx.jobsDir, `${receipt.jobId}.json`)).mode & 0o777, 0o600);
    assert.equal(statSync(fx.jobsDir).mode & 0o777, 0o700);

    await waitForGone(String(receipt.hcTerminal));
    const remaining = hc(["ls", "--all", "--json"]);
    assert.equal(remaining.status, 0, remaining.stderr);
    const terminals = (JSON.parse(remaining.stdout) as { terminals?: Array<{ address: string; labels?: Record<string, string> }> }).terminals ?? [];
    assert.equal(terminals.some(terminal => terminal.address === receipt.hcTerminal), false);
    assert.equal(terminals.some(terminal => terminal.labels?.job === receipt.jobId), false);
  } finally {
    cleanup();
  }
});

test("real hc: --wait relays non-zero exit, timeout, and notification failure diagnostics", {
  skip: hcPath ? false : "hc is absent from PATH",
}, async t => {
  const fx = createBase(t, "hb-exec-real-wait-");
  const trackedJobs: string[] = [];
  const env = cleanEnv({ PATH: process.env.PATH ?? "" });
  function hc(args: string[]) {
    return spawnSync("hc", args, { env, encoding: "utf8", timeout: 15000 });
  }
  function cli(args: string[], extra: Record<string, string>) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: fx.work,
      env: cleanEnv({ PATH: process.env.PATH ?? "", ...extra }),
      encoding: "utf8",
      timeout: 30000,
    });
  }
  try {
    const failed = cli([
      "exec", "--wait", "--home", fx.home, "--json", "--",
      process.execPath, "-e", 'console.log("out-line"); process.exit(5)',
    ], { HC_TERMINAL_ID: "t-not-a-real-owner" });
    assert.equal(failed.status, 5, failed.stderr || failed.stdout);
    const failedPayload = JSON.parse(failed.stdout) as WaitPayload;
    assert.equal(failedPayload.status, "exited");
    assert.equal(failedPayload.exitCode, 5);
    assert.equal(failedPayload.timedOut, false);
    assert.match(failedPayload.logTail, /out-line/);
    assert.equal(failedPayload.notified, false);
    const failedMeta = await waitFor("notification diagnostics persisted", () => {
      const meta = fx.readMeta(failedPayload.jobId);
      return typeof meta.notifyError === "string" && meta.notifyError.length > 0 ? meta : null;
    });
    assert.equal(failedMeta.notified, false);
    assert.match(String(failedMeta.notifyError), /not reachable|not live|not found/);
    if (failedPayload.hcTerminal && !failedPayload.hcTerminal.includes("/")) trackedJobs.push(failedPayload.hcTerminal);

    const timedOut = cli([
      "exec", "--wait", "--timeout", "0.2", "--home", fx.home, "--json", "--",
      process.execPath, "-e", 'setTimeout(() => console.log("finished-late"), 700)',
    ], {});
    assert.equal(timedOut.status, 124, timedOut.stderr || timedOut.stdout);
    const timeoutPayload = JSON.parse(timedOut.stdout) as WaitPayload;
    assert.equal(timeoutPayload.timedOut, true);
    assert.equal(timeoutPayload.status, "running");
    if (timeoutPayload.hcTerminal && !timeoutPayload.hcTerminal.includes("/")) trackedJobs.push(timeoutPayload.hcTerminal);
    const done = await waitFor("timed-out hc job completion", () => {
      const meta = fx.readMeta(timeoutPayload.jobId);
      return meta.status === "exited" ? meta : null;
    });
    assert.equal(done.exitCode, 0);
    assert.match(readFileSync(timeoutPayload.logFile, "utf8"), /finished-late/);
    await waitFor("timed-out job terminal cleanup", () => {
      const res = hc(["get", String(timeoutPayload.hcTerminal), "--json"]);
      return res.status !== 0;
    }, 8000);
  } finally {
    for (const address of [...trackedJobs].reverse()) {
      spawnSync("hc", ["kill", address], { env, encoding: "utf8", timeout: 10000 });
      spawnSync("hc", ["rm", address], { env, encoding: "utf8", timeout: 10000 });
    }
  }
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
  ], { cwd: fx.work, env, encoding: "utf8", timeout: 20000 });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const jobs = JSON.parse(res.stdout) as JobRecord[];
  const found = jobs.find(job => job.jobId === record.jobId)!;
  assert.equal(found.status, "failed");
  assert.match(String(found.error), /hc terminal t404 not found/);
  assert.equal(fx.readMeta(record.jobId).status, "failed");
});
