import {
  DEFAULT_HINT_INTERVAL_SEC,
  readJobRecord,
  writeJobRecord,
  type JobRecord,
} from "@herdr-bots/bots/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { baseRecord, cleanEnv, createDirectFixture, pathWithoutHc, waitFor } from "./support/exec-stop.ts";
import { withTempRoot } from "./support/temp-root.ts";

function legacyRecord(jobsDir: string, jobId: string, now = Date.now()): Record<string, unknown> {
  return {
    jobId,
    name: "legacy",
    cwd: jobsDir,
    argv: [process.execPath, "-e", ""],
    owner: null,
    scope: null,
    runId: null,
    hcTerminal: null,
    pid: null,
    supervisorPid: null,
    status: "exited",
    exitCode: 0,
    signal: null,
    startedAt: new Date(now - 1000).toISOString(),
    finishedAt: new Date(now).toISOString(),
    logFile: join(jobsDir, `${jobId}.log`),
  };
}

function writeHintStub(bin: string): void {
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "hc"), `#!/bin/sh
case "$1" in
  send)
    for last; do :; done
    printf '%s\\n' "$last" >> "$HINT_SENT_FILE"
    echo '{"ok":true}'
    exit 0
    ;;
  get)
    echo '{"address":"t-owner","state":"live"}'
    exit 0
    ;;
esac
exit 1
`, { mode: 0o755 });
}

function hintLines(file: string): string[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n").filter(line => line.startsWith("[JOB_HINT]"));
}

function hintStubFixture(t: TestContext, sentName: string) {
  const fx = createDirectFixture(t);
  const bin = join(fx.root, "hint-bin");
  writeHintStub(bin);
  const sentFile = join(fx.root, sentName);
  const hintEnv = { PATH: `${bin}:${pathWithoutHc()}`, HINT_SENT_FILE: sentFile, BOTS_EXEC_HINT_POLL_MS: "50" };
  return { fx, sentFile, hintEnv };
}

function startHintStubJob(t: TestContext, options: {
  name: string;
  interval: string;
  script: string;
  owner: string;
  sentName: string;
}) {
  const { fx, sentFile, hintEnv } = hintStubFixture(t, options.sentName);
  const started = fx.cli([
    "exec", "--home", fx.home, "--name", options.name, "--hint-interval", options.interval, "--json", "--",
    process.execPath, "-e", options.script,
  ], { ...hintEnv, HC_TERMINAL_ID: options.owner });
  assert.equal(started.status, 0, started.stderr || started.stdout);
  return { fx, sentFile, receipt: JSON.parse(started.stdout) as JobRecord };
}

test("legacy job metadata without hint fields stays readable with hint defaults", () => {
  withTempRoot("hb-exec-hint-legacy-", root => {
    const jobsDir = join(root, "jobs");
    mkdirSync(jobsDir, { recursive: true });
    writeFileSync(join(jobsDir, "jlegacy01.json"), JSON.stringify(legacyRecord(jobsDir, "jlegacy01")));
    const record = readJobRecord(jobsDir, "jlegacy01");
    assert.ok(record);
    assert.equal(record.hintIntervalSec, DEFAULT_HINT_INTERVAL_SEC);
    assert.equal(record.lastHintAt, null);
    assert.equal(record.hintCount, 0);
    assert.equal(record.hintUpdatedAt, null);
    writeJobRecord(jobsDir, { ...record, hintIntervalSec: 30 });
    assert.equal(readJobRecord(jobsDir, "jlegacy01")?.hintIntervalSec, 30);
  });
});

test("exec ls and log accept legacy metadata and expose normalized hint defaults", t => {
  const fx = createDirectFixture(t);
  mkdirSync(fx.jobsDir, { recursive: true });
  const jobId = "jlegacy02";
  writeFileSync(join(fx.jobsDir, `${jobId}.json`), JSON.stringify(legacyRecord(fx.jobsDir, jobId)));
  writeFileSync(join(fx.jobsDir, `${jobId}.log`), "old output\n");
  const listed = fx.cli(["exec", "ls", "--home", fx.home, "--json"]);
  assert.equal(listed.status, 0, listed.stderr || listed.stdout);
  const found = (JSON.parse(listed.stdout) as JobRecord[]).find(job => job.jobId === jobId);
  assert.ok(found);
  assert.equal(found.hintIntervalSec, DEFAULT_HINT_INTERVAL_SEC);
  assert.equal(found.lastHintAt, null);
  assert.equal(found.hintCount, 0);
  assert.equal(found.hintUpdatedAt, null);
  const log = fx.cli(["exec", "log", jobId, "--home", fx.home]);
  assert.equal(log.status, 0, log.stderr || log.stdout);
  assert.equal(log.stdout, "old output\n");
});

test("exec --hint-interval validates input and persists hint metadata defaults", async t => {
  assert.equal(DEFAULT_HINT_INTERVAL_SEC, 300);
  const fx = createDirectFixture(t);
  const started = fx.cli([
    "exec", "--home", fx.home, "--hint-interval", "60", "--json", "--",
    process.execPath, "-e", "setTimeout(() => {}, 50)",
  ]);
  assert.equal(started.status, 0, started.stderr || started.stdout);
  const receipt = JSON.parse(started.stdout) as JobRecord;
  assert.equal(receipt.hintIntervalSec, 60);
  assert.equal(receipt.lastHintAt, null);
  assert.equal(receipt.hintCount, 0);
  assert.equal(receipt.hintUpdatedAt, null);
  const plain = fx.cli(["exec", "--home", fx.home, "--json", "--", process.execPath, "-e", ""]);
  assert.equal(plain.status, 0, plain.stderr || plain.stdout);
  assert.equal((JSON.parse(plain.stdout) as JobRecord).hintIntervalSec, DEFAULT_HINT_INTERVAL_SEC);
  for (const bad of ["-1", "1.5", "abc", "", "+5", "-0"]) {
    const res = fx.cli([
      "exec", "--home", fx.home, "--hint-interval", bad, "--json", "--", process.execPath, "-e", "",
    ]);
    assert.equal(res.status, 1, `expected rejection for ${JSON.stringify(bad)}`);
    assert.match(res.stderr, /Invalid --hint-interval/);
  }
  const listed = fx.cli(["exec", "ls", "--home", fx.home, "--json"]);
  assert.equal(listed.status, 0, listed.stderr || listed.stdout);
  assert.equal((JSON.parse(listed.stdout) as JobRecord[]).length, 2, "rejected starts must not create job records");
  await waitFor("started jobs to exit", () => {
    const meta = fx.readMeta(receipt.jobId);
    return meta.status !== "running" ? meta : null;
  });
});

test("wrapper emits a [JOB_HINT] from legacy metadata using log mtime for silence", {
  skip: process.platform === "win32" ? "POSIX shell stub" : false,
}, async t => {
  const { fx, sentFile, hintEnv } = hintStubFixture(t, "sent-lines.txt");
  const jobId = "jhintold01";
  const logFile = join(fx.jobsDir, `${jobId}.log`);
  mkdirSync(fx.jobsDir, { recursive: true });
  writeFileSync(logFile, "old log line\n", { mode: 0o600 });
  const quietSince = new Date(Date.now() - 10_000);
  utimesSync(logFile, quietSince, quietSince);
  const record = {
    ...legacyRecord(fx.jobsDir, jobId),
    name: "legacy-hint",
    owner: "t-owner",
    status: "running",
    exitCode: null,
    finishedAt: null,
    startedAt: new Date(Date.now() - 301_000).toISOString(),
    logFile,
  };
  writeFileSync(join(fx.jobsDir, `${jobId}.json`), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  const env = cleanEnv(hintEnv);
  const wrapper = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "exec-job.mjs");
  const res = spawnSync(process.execPath, [
    wrapper, "--job", jobId, "--home", fx.home, "--path", env.PATH ?? "", "--managed", "direct", "--",
    process.execPath, "-e", "setTimeout(() => {}, 1200)",
  ], { encoding: "utf8", env, timeout: 15000 });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const lines = hintLines(sentFile);
  assert.equal(lines.length, 1, lines.join("\n"));
  const line = lines[0];
  assert.ok(line.includes(`id=${jobId} name=legacy-hint elapsed=5m`), line);
  assert.match(line, new RegExp(` silent=(9|10|11|12)s interval=300s log=${logFile.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\| adjust: bots exec hint ${jobId} --interval <sec\\|0> \\| log: bots exec log ${jobId} --tail 30 \\| stop: bots exec stop ${jobId}$`));
  const meta = readJobRecord(fx.jobsDir, jobId);
  assert.ok(meta);
  assert.equal(meta.hintIntervalSec, 300);
  assert.equal(meta.hintCount, 1);
  assert.ok(meta.lastHintAt);
});

test("direct-launched jobs emit throttled hints, persist counts and stop hinting on exit", {
  skip: process.platform === "win32" ? "POSIX shell stub" : false,
}, async t => {
  const { fx, sentFile, receipt } = startHintStubJob(t, {
    name: "direct-hint",
    interval: "1",
    script: 'console.log("start"); setTimeout(() => {}, 2500)',
    owner: "t-direct-owner",
    sentName: "sent-lines.txt",
  });
  const delivered = await waitFor("direct hint deliveries", () => {
    const lines = hintLines(sentFile);
    return lines.length >= 2 ? lines : null;
  }, 8000);
  assert.ok(delivered.length <= 4, `hints must throttle to the interval, got ${delivered.length}`);
  assert.ok(delivered[0].includes(`id=${receipt.jobId} name=direct-hint elapsed=`), delivered[0]);
  assert.ok(delivered[0].includes(`interval=1s log=${receipt.logFile} |`), delivered[0]);
  const hinted = readJobRecord(fx.jobsDir, receipt.jobId);
  assert.ok(hinted);
  assert.ok(hinted.hintCount >= 1);
  assert.ok(hinted.lastHintAt);
  await waitFor("direct job exit", () => fx.readMeta(receipt.jobId).status === "exited" ? true : null);
  const settled = hintLines(sentFile).length;
  await new Promise(resolvePromise => setTimeout(resolvePromise, 600));
  assert.equal(hintLines(sentFile).length, settled, "no hints may arrive after exit");
  const done = fx.readMeta(receipt.jobId);
  assert.equal(done.exitCode, 0);
});

test("exec hint validates required --interval and reports JSON/plain failures", t => {
  const fx = createDirectFixture(t);
  const jobId = "jhintarg01";
  const record = baseRecord(fx.jobsDir, { jobId, owner: "t1" });
  fx.writeMeta(record);
  const missing = fx.cli(["exec", "hint", jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(missing.status, 1);
  const missingPayload = JSON.parse(missing.stdout) as { ok: boolean; jobId: string; error: string };
  assert.equal(missingPayload.ok, false);
  assert.equal(missingPayload.jobId, jobId);
  assert.match(missingPayload.error, /Missing --interval/);
  for (const bad of ["-1", "1.5", "abc", "", "+5", "-0", "99999999999999999999"]) {
    const res = fx.cli(["exec", "hint", jobId, "--home", fx.home, "--interval", bad, "--json"], { HC_TERMINAL_ID: "t1" });
    assert.equal(res.status, 1, `expected rejection for ${JSON.stringify(bad)}`);
    const payload = JSON.parse(res.stdout) as { ok: boolean; jobId: string; error: string };
    assert.equal(payload.ok, false);
    assert.equal(payload.jobId, jobId);
    assert.match(payload.error, /Invalid --interval/);
  }
  assert.deepEqual(fx.readMeta(jobId), record, "rejected hints must not modify metadata");
  const plain = fx.cli(["exec", "hint", jobId, "--home", fx.home, "--interval", "bad"], { HC_TERMINAL_ID: "t1" });
  assert.equal(plain.status, 1);
  assert.equal(plain.stdout, "");
  assert.match(plain.stderr, /^bots: Invalid --interval/);
  assert.deepEqual(fx.readMeta(jobId), record);
});

test("exec hint enforces stop-parity ownership, missing records and running state", t => {
  const fx = createDirectFixture(t);
  const jobId = "jhintown01";
  const base = baseRecord(fx.jobsDir, { jobId, owner: "t1" });
  const hintArgs = ["exec", "hint", jobId, "--home", fx.home, "--interval", "30", "--json"];
  const deny = (extra: Record<string, string | undefined>, pattern: RegExp) => {
    const res = fx.cli(hintArgs, extra);
    assert.equal(res.status, 1, res.stderr || res.stdout);
    const payload = JSON.parse(res.stdout) as { ok: boolean; jobId: string; error: string };
    assert.equal(payload.ok, false);
    assert.equal(payload.jobId, jobId);
    assert.match(payload.error, pattern);
  };
  fx.writeMeta(base);
  deny({}, /HC_TERMINAL_ID/);
  deny({ HC_TERMINAL_ID: "remote/t1" }, /remote/i);
  deny({ HC_TERMINAL_ID: "t2" }, /belongs to t1/);
  assert.deepEqual(fx.readMeta(jobId), base);
  for (const owner of [null, "machine/t1"] as const) {
    const record = baseRecord(fx.jobsDir, { jobId, owner });
    fx.writeMeta(record);
    deny({ HC_TERMINAL_ID: "t1" }, owner ? /remote/i : /no recorded owner/i);
    assert.deepEqual(fx.readMeta(jobId), record);
  }
  for (const status of ["exited", "stopped", "failed"] as const) {
    const record = baseRecord(fx.jobsDir, {
      jobId,
      status,
      exitCode: status === "exited" ? 0 : null,
      finishedAt: new Date().toISOString(),
    });
    fx.writeMeta(record);
    deny({ HC_TERMINAL_ID: "t1" }, new RegExp(`already ${status}`));
    assert.deepEqual(fx.readMeta(jobId), record);
  }
  const missing = fx.cli(["exec", "hint", "jmissing01", "--home", fx.home, "--interval", "30", "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(missing.status, 1);
  assert.match(String((JSON.parse(missing.stdout) as Record<string, unknown>).error), /Job not found/);
  const invalid = fx.cli(["exec", "hint", "../escape", "--home", fx.home, "--interval", "30", "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(invalid.status, 1);
  assert.match(String((JSON.parse(invalid.stdout) as Record<string, unknown>).error), /Invalid job id/);
});

test("exec hint atomically updates hint metadata, supports 0 and preserves other fields", t => {
  const fx = createDirectFixture(t);
  const jobId = "jhintupdate01";
  const original = baseRecord(fx.jobsDir, {
    jobId,
    owner: "t1",
    hintIntervalSec: 300,
    lastHintAt: "2026-01-01T00:00:00.000Z",
    hintCount: 4,
    hintUpdatedAt: null,
  });
  fx.writeMeta(original);
  const before = Date.now();
  const res = fx.cli(["exec", "hint", jobId, "--home", fx.home, "--interval", "45", "--json"], { HC_TERMINAL_ID: "t1" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const payload = JSON.parse(res.stdout) as JobRecord;
  assert.equal(payload.hintIntervalSec, 45);
  assert.ok(payload.hintUpdatedAt);
  const stamp = Date.parse(payload.hintUpdatedAt as string);
  assert.ok(stamp >= before - 1000 && stamp <= Date.now() + 1000, `unexpected hintUpdatedAt ${String(payload.hintUpdatedAt)}`);
  for (const key of Object.keys(original) as Array<keyof JobRecord>) {
    if (key === "hintIntervalSec" || key === "hintUpdatedAt") continue;
    assert.deepEqual(payload[key], original[key], `field ${key} must be preserved`);
  }
  assert.deepEqual(fx.readMeta(jobId), payload);
  const zero = fx.cli(["exec", "hint", jobId, "--home", fx.home, "--interval", "0"], { HC_TERMINAL_ID: "t1" });
  assert.equal(zero.status, 0, zero.stderr || zero.stdout);
  assert.match(zero.stdout, new RegExp(`${jobId}.*interval=0`));
  const after = fx.readMeta(jobId);
  assert.equal(after.hintIntervalSec, 0);
  assert.equal(after.hintCount, 4);
  assert.equal(after.lastHintAt, "2026-01-01T00:00:00.000Z");
  assert.ok(after.hintUpdatedAt);
  const help = fx.cli(["exec", "hint", "--help"]);
  assert.equal(help.status, 0, help.stderr || help.stdout);
  assert.match(help.stdout, /--interval/);
  assert.match(help.stdout, /--home/);
  assert.match(help.stdout, /--global/);
});

test("exec hint reconfigures a running job interval immediately and 0 silences hints", {
  skip: process.platform === "win32" ? "POSIX shell stub" : false,
}, async t => {
  const owner = "t-hint-owner";
  const { fx, sentFile, receipt } = startHintStubJob(t, {
    name: "dynamic-hint",
    interval: "300",
    script: "setInterval(() => {}, 1000)",
    owner,
    sentName: "dynamic-sent.txt",
  });
  const hint = (interval: string) => fx.cli([
    "exec", "hint", receipt.jobId, "--home", fx.home, "--interval", interval, "--json",
  ], { HC_TERMINAL_ID: owner });
  try {
    const narrowed = hint("1");
    assert.equal(narrowed.status, 0, narrowed.stderr || narrowed.stdout);
    await waitFor("first hint after shortening interval", () => hintLines(sentFile).length >= 1 ? true : null, 8000);
    const lengthened = hint("60");
    assert.equal(lengthened.status, 0, lengthened.stderr || lengthened.stdout);
    const countAfterLengthen = hintLines(sentFile).length;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 1500));
    assert.equal(hintLines(sentFile).length, countAfterLengthen, "lengthened interval must stop rapid reminders");
    const disabled = hint("0");
    assert.equal(disabled.status, 0, disabled.stderr || disabled.stdout);
    const countAfterDisable = hintLines(sentFile).length;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 1500));
    assert.equal(hintLines(sentFile).length, countAfterDisable, "interval 0 must silence reminders");
    assert.equal(fx.readMeta(receipt.jobId).hintIntervalSec, 0);
    const resumed = hint("1");
    assert.equal(resumed.status, 0, resumed.stderr || resumed.stdout);
    await waitFor("resumed hint after re-enabling", () => hintLines(sentFile).length > countAfterDisable ? true : null, 8000);
  } finally {
    fx.cli(["exec", "stop", receipt.jobId, "--home", fx.home, "--json"], { HC_TERMINAL_ID: owner });
  }
  await waitFor("stopped job", () => fx.readMeta(receipt.jobId).status !== "running" ? true : null, 8000);
});
