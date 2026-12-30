import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { readJobRecord, type JobRecord, type WaitJobResult } from "@herdr-bots/bots/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

type WaitPayload = JobRecord & Omit<WaitJobResult, "record">;

const CLI = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function cleanEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || /^HC_/i.test(key) || key === "HERDR_BOTS_HOME") delete env[key];
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

function pathWithoutHc(): string {
  const dirs = [dirname(process.execPath), "/usr/bin", "/bin"];
  if (process.platform === "win32") return dirs.join(";");
  return dirs.join(":");
}

async function waitFor<T>(label: string, fn: () => T | null | undefined | false, timeoutMs = 10000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const value = fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolvePromise => setTimeout(resolvePromise, 40));
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError}` : ""}`);
}

function createFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-exec-unit-"));
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  mkdirSync(work, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const jobsDir = join(home, ".herdr-bots", "runtime", "jobs");
  const env = cleanEnv({ PATH: pathWithoutHc() });
  function cli(args: string[], extraEnv: Record<string, string | undefined> = {}) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: work,
      env: { ...env, ...extraEnv },
      encoding: "utf8",
      timeout: 30000,
    });
  }
  function readMeta(jobId: string): JobRecord {
    return JSON.parse(readFileSync(join(jobsDir, `${jobId}.json`), "utf8"));
  }
  return { root, home, work, jobsDir, env, cli, readMeta };
}

test("fallback background job preserves argv, persists log and metadata, and lists/tails it", async t => {
  const fx = createFixture(t);
  const script = [
    'process.stdout.write("out1\\n");',
    'process.stderr.write("err1\\n");',
    'process.stdout.write(JSON.stringify(process.argv.slice(1)) + "\\n");',
  ].join("");
  const injected = join(fx.root, "injected");
  const args = [
    "alpha beta",
    `$(touch ${injected})`,
    "中文 🚀",
    "--flag",
    "-n",
    "a\"b'c",
  ];
  const res = fx.cli([
    "exec", "--home", fx.home, "--name", "unit job", "--scope", "scope-x", "--json",
    "--", process.execPath, "-e", script, ...args,
  ]);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const receipt = JSON.parse(res.stdout) as JobRecord;
  assert.equal(receipt.name, "unit job");
  assert.equal(receipt.scope, "scope-x");
  assert.equal(receipt.hcTerminal, null);
  assert.match(receipt.jobId, /^[A-Za-z0-9][A-Za-z0-9._-]*$/);
  assert.equal(receipt.logFile, join(fx.jobsDir, `${receipt.jobId}.log`));
  assert.deepEqual(receipt.argv, [process.execPath, "-e", script, ...args]);

  const done = await waitFor("job completion", () => {
    const meta = fx.readMeta(receipt.jobId);
    return meta.status !== "running" ? meta : null;
  });
  assert.equal(done.status, "exited");
  assert.equal(done.exitCode, 0);
  assert.equal(done.signal, null);
  assert.equal(done.status === "running", false);
  for (const field of [
    "jobId", "name", "cwd", "argv", "owner", "scope", "runId", "hcTerminal", "pid",
    "status", "exitCode", "signal", "startedAt", "finishedAt", "logFile",
  ]) {
    assert.ok(Object.hasOwn(done, field), `metadata must include ${field}`);
  }
  assert.ok(done.startedAt);
  assert.ok(done.finishedAt);
  assert.equal(existsSync(injected), false, "shell metacharacters must stay literal arguments");

  const log = readFileSync(receipt.logFile, "utf8");
  assert.match(log, /out1\n/);
  assert.match(log, /err1\n/);
  assert.ok(log.includes(JSON.stringify(args)), "argv must round-trip byte for byte");

  const listed = fx.cli(["exec", "ls", "--home", fx.home, "--json"]);
  assert.equal(listed.status, 0, listed.stderr || listed.stdout);
  const jobs = JSON.parse(listed.stdout) as JobRecord[];
  const found = jobs.find(job => job.jobId === receipt.jobId);
  assert.ok(found, "ls must include the completed job");
  assert.equal(found.status, "exited");
  assert.equal(found.exitCode, 0);

  const full = fx.cli(["exec", "log", receipt.jobId, "--home", fx.home]);
  assert.equal(full.status, 0, full.stderr || full.stdout);
  assert.equal(full.stdout, log);

  const logLines = log.replace(/\n$/, "").split("\n");
  const tailed = fx.cli(["exec", "log", receipt.jobId, "--tail", "2", "--home", fx.home]);
  assert.equal(tailed.status, 0, tailed.stderr || tailed.stdout);
  assert.equal(tailed.stdout, `${logLines.slice(-2).join("\n")}\n`);

  const jsonLog = fx.cli(["exec", "log", receipt.jobId, "--tail", "1", "--home", fx.home, "--json"]);
  assert.equal(jsonLog.status, 0, jsonLog.stderr || jsonLog.stdout);
  const logPayload = JSON.parse(jsonLog.stdout) as Record<string, unknown>;
  assert.equal(logPayload.jobId, receipt.jobId);
  assert.equal(logPayload.tail, 1);
  assert.equal(logPayload.content, `${logLines[logLines.length - 1]}\n`);
  assert.equal(statSync(receipt.logFile).mode & 0o777, 0o600);
  assert.equal(statSync(fx.jobsDir).mode & 0o777, 0o700);
});

test("--wait relays exit codes, log summaries, timeout and startup failures", async t => {
  const fx = createFixture(t);
  const ok = fx.cli([
    "exec", "--wait", "--home", fx.home, "--json", "--",
    process.execPath, "-e", 'console.log("wait-ok")',
  ]);
  assert.equal(ok.status, 0, ok.stderr || ok.stdout);
  const okPayload = JSON.parse(ok.stdout) as WaitPayload;
  assert.equal(okPayload.status, "exited");
  assert.equal(okPayload.exitCode, 0);
  assert.equal(okPayload.timedOut, false);
  assert.match(okPayload.logTail, /wait-ok\n/);

  const failed = fx.cli([
    "exec", "--wait", "--home", fx.home, "--json", "--",
    process.execPath, "-e", 'console.error("boom"); process.exit(7)',
  ]);
  assert.equal(failed.status, 7, failed.stderr || failed.stdout);
  const failedPayload = JSON.parse(failed.stdout) as WaitPayload;
  assert.equal(failedPayload.status, "exited");
  assert.equal(failedPayload.exitCode, 7);
  assert.equal(failedPayload.timedOut, false);
  assert.match(failedPayload.logTail, /boom\n/);

  const timedOut = fx.cli([
    "exec", "--wait", "--timeout", "0.2", "--home", fx.home, "--json", "--",
    process.execPath, "-e", 'setTimeout(() => console.log("late"), 700)',
  ]);
  assert.equal(timedOut.status, 124, timedOut.stderr || timedOut.stdout);
  const timeoutPayload = JSON.parse(timedOut.stdout) as WaitPayload;
  assert.equal(timeoutPayload.timedOut, true);
  assert.equal(timeoutPayload.status, "running");
  assert.equal(timeoutPayload.jobId, timeoutPayload.jobId);
  await waitFor("timed-out job completion", () => {
    const meta = fx.readMeta(timeoutPayload.jobId);
    return meta.status === "exited" ? meta : null;
  });

  const badTimeout = fx.cli([
    "exec", "--wait", "--timeout", "-1", "--home", fx.home, "--json", "--", process.execPath, "-e", "",
  ]);
  assert.equal(badTimeout.status, 1);
  assert.match(badTimeout.stderr, /Invalid --timeout/);

  const missing = fx.cli([
    "exec", "--wait", "--home", fx.home, "--json", "--", join(fx.root, "definitely-missing-command"),
  ]);
  assert.equal(missing.status, 1, missing.stderr || missing.stdout);
  const missingPayload = JSON.parse(missing.stdout) as Record<string, unknown>;
  assert.equal(missingPayload.status, "failed");
  assert.equal(missingPayload.exitCode, null);
  assert.equal(missingPayload.timedOut, false);
  assert.match(String(missingPayload.error), /spawn failed|ENOENT/);
});

test("job metadata requires a complete record beyond the job ID and status", t => {
  const { jobsDir } = createFixture(t);
  mkdirSync(jobsDir, { recursive: true });
  const jobId = "jpartial";
  writeFileSync(join(jobsDir, `${jobId}.json`), JSON.stringify({ jobId, status: "running" }));
  assert.equal(readJobRecord(jobsDir, jobId), null);
});

test("ls filters by the recent window, supports --all, and reconciles stale running records", t => {
  const fx = createFixture(t);
  const now = Date.now();
  const base = {
    name: "crafted",
    cwd: fx.work,
    argv: [process.execPath, "-e", ""],
    owner: null,
    scope: null,
    runId: null,
    hcTerminal: null,
    pid: null,
    signal: null,
    exitCode: null,
    logFile: "",
  };
  const oldFinished = {
    ...base,
    jobId: "joldfinished",
    status: "exited",
    exitCode: 0,
    startedAt: new Date(now - 3 * 86400000).toISOString(),
    finishedAt: new Date(now - 2 * 86400000).toISOString(),
    logFile: join(fx.jobsDir, "joldfinished.log"),
  };
  const recent = {
    ...base,
    jobId: "jrecentdone",
    status: "exited",
    exitCode: 0,
    startedAt: new Date(now - 5000).toISOString(),
    finishedAt: new Date(now - 1000).toISOString(),
    logFile: join(fx.jobsDir, "jrecentdone.log"),
  };
  const stale = {
    ...base,
    jobId: "jstalerun",
    status: "running",
    pid: 999999,
    supervisorPid: 999998,
    startedAt: new Date(now - 60000).toISOString(),
    finishedAt: null,
    logFile: join(fx.jobsDir, "jstalerun.log"),
  };
  mkdirSync(fx.jobsDir, { recursive: true });
  for (const record of [oldFinished, recent, stale]) {
    writeFileSync(join(fx.jobsDir, `${record.jobId}.json`), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  }
  writeFileSync(join(fx.jobsDir, "not-a-job.txt"), "ignore me", { mode: 0o600 });

  const defaultList = fx.cli(["exec", "ls", "--home", fx.home, "--json"]);
  assert.equal(defaultList.status, 0, defaultList.stderr || defaultList.stdout);
  const ids = (JSON.parse(defaultList.stdout) as JobRecord[]).map(job => job.jobId);
  assert.ok(ids.includes(recent.jobId));
  assert.ok(ids.includes(stale.jobId));
  assert.equal(ids.includes(oldFinished.jobId), false, "records outside the 24h window are hidden without --all");

  const allList = fx.cli(["exec", "ls", "--all", "--home", fx.home, "--json"]);
  assert.equal(allList.status, 0, allList.stderr || allList.stdout);
  const all = JSON.parse(allList.stdout) as JobRecord[];
  assert.ok(all.some(job => job.jobId === oldFinished.jobId));
  const reconciled = all.find(job => job.jobId === stale.jobId)!;
  assert.equal(reconciled.status, "failed");
  assert.match(String(reconciled.error), /reconciled stale running job/);
  const onDisk = fx.readMeta(stale.jobId);
  assert.equal(onDisk.status, "failed");
  assert.ok(onDisk.finishedAt);
});

test("concurrent launches keep per-job metadata atomic and logs complete", async t => {
  const fx = createFixture(t);
  const count = 6;
  const children = Array.from({ length: count }, (_, index) => new Promise<{ status: number | null; stdout: string; stderr: string }>(resolvePromise => {
    const child = spawn(process.execPath, [
      CLI, "exec", "--home", fx.home, "--name", `concurrent-${index}`, "--json", "--",
      process.execPath, "-e", `setTimeout(() => { process.stdout.write("job-${index}\\n"); }, 80)`,
    ], { cwd: fx.work, env: fx.env });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += String(chunk); });
    child.stderr.on("data", chunk => { stderr += String(chunk); });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  }));
  const receipts = await Promise.all(children);
  const jobs = receipts.map((receipt, index) => {
    assert.equal(receipt.status, 0, `job ${index}: ${receipt.stderr}`);
    return JSON.parse(receipt.stdout) as JobRecord;
  });
  assert.equal(new Set(jobs.map(job => job.jobId)).size, count);
  await waitFor("all concurrent jobs to finish", () => {
    const statuses = jobs.map(job => fx.readMeta(job.jobId).status);
    return statuses.every(status => status === "exited");
  });
  for (const job of jobs) {
    const meta = fx.readMeta(job.jobId);
    assert.equal(meta.status, "exited");
    assert.equal(meta.exitCode, 0);
    const expectedIndex = job.name.split("-")[1];
    assert.ok(readFileSync(job.logFile, "utf8").includes(`job-${expectedIndex}\n`));
  }
  const leftovers = readdirSync(fx.jobsDir).filter(name => name.endsWith(".tmp") || name.endsWith(".lock"));
  assert.deepEqual(leftovers, []);
});

test("-g resolves the personal workspace and --home conflicts with -g", async t => {
  const fx = createFixture(t);
  const globalHome = join(fx.root, "global-home");
  mkdirSync(join(globalHome, ".herdr-bots"), { recursive: true });
  const env = { HOME: globalHome, USERPROFILE: globalHome };
  const started = fx.cli([
    "exec", "-g", "--json", "--", process.execPath, "-e", 'console.log("global ok")',
  ], env);
  assert.equal(started.status, 0, started.stderr || started.stdout);
  const receipt = JSON.parse(started.stdout) as JobRecord;
  assert.ok(receipt.logFile.startsWith(join(globalHome, ".herdr-bots", "runtime", "jobs")));
  await waitFor("global job completion", () => {
    const meta = JSON.parse(readFileSync(receipt.logFile.replace(/\.log$/, ".json"), "utf8"));
    return meta.status === "exited" ? meta : null;
  });
  const listed = fx.cli(["exec", "ls", "-g", "--json"], env);
  assert.equal(listed.status, 0, listed.stderr || listed.stdout);
  assert.ok((JSON.parse(listed.stdout) as JobRecord[]).some(job => job.jobId === receipt.jobId));
  const globalLog = fx.cli(["exec", "log", receipt.jobId, "-g", "--json"], env);
  assert.equal(globalLog.status, 0, globalLog.stderr || globalLog.stdout);
  assert.match(String((JSON.parse(globalLog.stdout) as Record<string, unknown>).content), /global ok/);
  const conflict = fx.cli(["exec", "ls", "--home", fx.home, "-g", "--json"]);
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /Choose either --home or --global/);
});

test("invalid arguments, missing logs and missing jobs fail without fake success", t => {
  const fx = createFixture(t);
  const missing = fx.cli(["exec", "--home", fx.home, "--json"]);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Missing command/);

  const noCwd = fx.cli([
    "exec", "--home", fx.home, "--cwd", join(fx.root, "missing-dir"), "--json", "--", process.execPath, "-e", "",
  ]);
  assert.equal(noCwd.status, 1);
  assert.match(noCwd.stderr, /Working directory not found/);

  for (const badId of ["../escape", "bad/slash", "ok id", ".hidden"]) {
    const log = fx.cli(["exec", "log", badId, "--home", fx.home, "--json"]);
    assert.equal(log.status, 1);
    assert.match(log.stderr, /Invalid job id|Job not found/);
  }
  const noJob = fx.cli(["exec", "log", "jmissing01", "--home", fx.home, "--json"]);
  assert.equal(noJob.status, 1);
  assert.match(noJob.stderr, /Job not found/);

  const badTail = fx.cli(["exec", "log", "jmissing01", "--tail", "-2", "--home", fx.home]);
  assert.equal(badTail.status, 1);
  assert.match(badTail.stderr, /Invalid --tail/);

  const stop = fx.cli(["exec", "stop", "jmissing01", "--home", fx.home, "--json"]);
  assert.equal(stop.status, 1);
  const stopPayload = JSON.parse(stop.stdout) as Record<string, unknown>;
  assert.equal(stopPayload.ok, false);
  assert.match(String(stopPayload.error), /Job not found/);
  const stopPlain = fx.cli(["exec", "stop", "jmissing01", "--home", fx.home]);
  assert.equal(stopPlain.status, 1);
  assert.match(stopPlain.stderr, /Job not found/);
});

test("fallback notification failure is recorded in metadata instead of silently succeeding", async t => {
  const fx = createFixture(t);
  const started = fx.cli([
    "exec", "--home", fx.home, "--json", "--", process.execPath, "-e", 'console.log("no owner path")',
  ], { HC_TERMINAL_ID: "t999dead" });
  assert.equal(started.status, 0, started.stderr || started.stdout);
  const receipt = JSON.parse(started.stdout) as JobRecord;
  assert.equal(receipt.owner, "t999dead");
  const done = await waitFor("job completion with notification diagnostics", () => {
    const meta = fx.readMeta(receipt.jobId);
    return meta.status === "exited" && typeof meta.notifyError === "string" && meta.notifyError.length > 0 ? meta : null;
  });
  assert.equal(done.notified, false);
  assert.match(String(done.notifyError), /t999dead/);
});


test("logs stream live while the job runs and unrequested signal exits are recorded as failed", async t => {
  const fx = createFixture(t);
  const live = fx.cli([
    "exec", "--home", fx.home, "--json", "--",
    process.execPath, "-e", 'console.log("live-line"); setTimeout(() => {}, 700)',
  ]);
  assert.equal(live.status, 0, live.stderr || live.stdout);
  const receipt = JSON.parse(live.stdout) as JobRecord;
  await waitFor("live log output before exit", () => {
    if (!existsSync(receipt.logFile)) return false;
    const text = readFileSync(receipt.logFile, "utf8");
    return text.includes("live-line") ? text : null;
  });
  const running = fx.readMeta(receipt.jobId);
  assert.equal(running.status, "running");
  const whileRunning = fx.cli(["exec", "ls", "--home", fx.home, "--json"]);
  assert.equal(whileRunning.status, 0, whileRunning.stderr || whileRunning.stdout);
  assert.ok((JSON.parse(whileRunning.stdout) as JobRecord[])
    .some(job => job.jobId === receipt.jobId && job.status === "running"));
  await waitFor("running job completion", () => {
    const meta = fx.readMeta(receipt.jobId);
    return meta.status === "exited" ? meta : null;
  });

  const signalled = fx.cli([
    "exec", "--wait", "--home", fx.home, "--json", "--",
    process.execPath, "-e", 'process.kill(process.pid, "SIGTERM")',
  ]);
  assert.equal(signalled.status, 143, signalled.stderr || signalled.stdout);
  const payload = JSON.parse(signalled.stdout) as WaitPayload;
  assert.equal(payload.status, "failed");
  assert.equal(payload.signal, "SIGTERM");
  assert.equal(payload.exitCode, null);
  assert.equal(payload.timedOut, false);
});

test("-- separates a command named ls from the exec ls subcommand", {
  skip: process.platform === "win32" ? "ls command fixture is POSIX-only" : false,
}, t => {
  const fx = createFixture(t);
  writeFileSync(join(fx.work, "command-called-ls.txt"), "data");
  const res = fx.cli(["exec", "--home", fx.home, "--cwd", fx.work, "--wait", "--json", "--", "ls", "-1"]);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const payload = JSON.parse(res.stdout) as WaitPayload;
  assert.match(String(payload.logTail), /command-called-ls\.txt/);
  const subcommand = fx.cli(["exec", "ls", "--home", fx.home, "--json"]);
  assert.equal(subcommand.status, 0, subcommand.stderr || subcommand.stdout);
  assert.ok(Array.isArray(JSON.parse(subcommand.stdout)));
});

test("log --tail handles zero, exact and oversized tails", async t => {
  const fx = createFixture(t);
  const res = fx.cli([
    "exec", "--home", fx.home, "--wait", "--json", "--",
    process.execPath, "-e", 'console.log("l1"); console.log("l2"); console.log("l3")',
  ]);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const payload = JSON.parse(res.stdout) as WaitPayload;
  const zero = fx.cli(["exec", "log", payload.jobId, "--tail", "0", "--home", fx.home]);
  assert.equal(zero.status, 0, zero.stderr);
  assert.equal(zero.stdout, "");
  const large = fx.cli(["exec", "log", payload.jobId, "--tail", "99", "--home", fx.home]);
  assert.equal(large.status, 0, large.stderr);
  assert.equal(large.stdout, readFileSync(payload.logFile, "utf8"));
});


test("terminal metadata is persisted before synchronous owner notification completes", {
  skip: process.platform === "win32" ? "POSIX shell stub" : false,
}, async t => {
  const fx = createFixture(t);
  const bin = join(fx.root, "slow-bin");
  mkdirSync(bin, { recursive: true });
  const marker = join(fx.root, "send-started");
  const hc = join(bin, "hc");
  writeFileSync(hc, `#!/bin/sh
if [ "$1" = "get" ]; then
  echo '{"address":"t-owner","state":"live"}'
  exit 0
fi
if [ "$1" = "send" ]; then
  printf x > "$SLOW_HC_MARKER"
  sleep 2
  echo '{"ok":true}'
  exit 0
fi
exit 1
`, { mode: 0o755 });
  const path = `${bin}:${pathWithoutHc()}`;
  const res = fx.cli([
    "exec", "--home", fx.home, "--json", "--", process.execPath, "-e", 'console.log("fast-done")',
  ], { HC_TERMINAL_ID: "t-owner", PATH: path, SLOW_HC_MARKER: marker });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const receipt = JSON.parse(res.stdout) as JobRecord;
  await waitFor("notification start marker", () => existsSync(marker));
  const duringNotification = fx.readMeta(receipt.jobId);
  assert.equal(duringNotification.status, "exited", "terminal state must be visible while notification blocks");
  assert.equal(duringNotification.exitCode, 0);
  assert.equal(duringNotification.notified, false);
  const done = await waitFor("notification state persisted", () => {
    const meta = fx.readMeta(receipt.jobId);
    return meta.notified === true ? meta : null;
  });
  assert.equal(done.notifyError, null);
  assert.equal(done.status, "exited");
  assert.equal(fx.readMeta(receipt.jobId).logError ?? null, null);
});

test("log write failures are recorded in metadata instead of silently truncating", {
  skip: process.platform === "win32" || !existsSync("/dev/full") ? "/dev/full fixture is POSIX-only" : false,
}, t => {
  const fx = createFixture(t);
  mkdirSync(fx.jobsDir, { recursive: true });
  const jobId = "jfullwrite01";
  const logFile = join(fx.jobsDir, `${jobId}.log`);
  symlinkSync("/dev/full", logFile);
  const record = {
    jobId, name: "full", cwd: fx.work, argv: [process.execPath, "-e", 'console.log("lost")'],
    owner: null, scope: null, runId: null, hcTerminal: null, pid: null, supervisorPid: null,
    status: "running", exitCode: null, signal: null, startedAt: new Date().toISOString(),
    finishedAt: null, logFile,
  };
  writeFileSync(join(fx.jobsDir, `${jobId}.json`), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  const wrapper = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "exec-job.mjs");
  const res = spawnSync(process.execPath, [
    wrapper, "--job", jobId, "--home", fx.home, "--path", process.env.PATH ?? "", "--managed", "direct",
    "--", process.execPath, "-e", 'process.stdout.write("lost-log-line\\n")',
  ], { encoding: "utf8", timeout: 15000 });
  const meta = fx.readMeta(jobId);
  assert.equal(meta.status, "exited", res.stderr || res.stdout);
  assert.equal(meta.exitCode, 0);
  assert.match(String(meta.logError), /ENOSPC|no space|write/i);
});

test("stale job lock reclamation stays serialized across concurrent writers", async t => {
  const fx = createFixture(t);
  mkdirSync(fx.jobsDir, { recursive: true });
  const jobId = "jlockrace01";
  const record = {
    jobId, name: "lock", cwd: fx.work, argv: [], owner: null, scope: null, runId: null,
    hcTerminal: null, pid: null, supervisorPid: null, status: "running", exitCode: null,
    signal: null, startedAt: new Date().toISOString(), finishedAt: null,
    logFile: join(fx.jobsDir, `${jobId}.log`), count: 0,
  };
  writeFileSync(join(fx.jobsDir, `${jobId}.json`), `${JSON.stringify(record, null, 2)}\n`);
  const lockDir = join(fx.jobsDir, `.${jobId}.lock`);
  mkdirSync(lockDir);
  writeFileSync(join(lockDir, "owner"), "stale-holder");
  const stale = new Date(Date.now() - 60000);
  utimesSync(lockDir, stale, stale);
  const storeUrl = import.meta.resolve("@herdr-bots/bots/runner");
  const startAt = Date.now() + 600;
  const script = `const { updateJobRecord } = await import(process.argv[1]);
const jobsDir = process.argv[2];
const jobId = process.argv[3];
const startAt = Number(process.argv[4]);
while (Date.now() < startAt) {}
const res = updateJobRecord(jobsDir, jobId, current => ({ ...current, count: (current.count ?? 0) + 1 }));
if (!res) process.exit(3);`;
  const workers = 6;
  const codes = await Promise.all(Array.from({ length: workers }, () => new Promise<number | null>((resolvePromise) => {
    const child = spawn(process.execPath, [
      "--input-type=module", "-e", script, storeUrl, fx.jobsDir, jobId, String(startAt),
    ], { stdio: "inherit" });
    child.on("close", code => resolvePromise(code));
  })));
  assert.deepEqual(codes, Array(workers).fill(0));
  const final = fx.readMeta(jobId);
  assert.ok("count" in final);
  assert.equal(final.count, workers, "every concurrent writer must read the latest committed record");
  assert.equal(existsSync(lockDir), false, "lock must be released");
});
