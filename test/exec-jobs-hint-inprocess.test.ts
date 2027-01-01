import { createBotsProgram } from "@herdr-bots/cli";
import {
  executeHintJob,
  executeStopJob,
  readJobRecord,
  startJob,
  writeJobRecord,
  type JobRecord,
} from "@herdr-bots/bots/runner";
import { resolveBotsPaths } from "@herdr-bots/bots/workspace";
import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import test from "node:test";
import { baseRecord, createDirectFixture, pathWithoutHc, waitFor } from "./support/exec-stop.ts";

type EnvOverrides = Record<string, string | undefined>;

function hintFixture(t: TestContext) {
  const fx = createDirectFixture(t);
  return { fx, paths: resolveBotsPaths(fx.home) };
}

function guardExit(command: ReturnType<typeof createBotsProgram>): void {
  command.exitOverride();
  for (const sub of command.commands) guardExit(sub);
}

function cliHarness(t: TestContext) {
  const out: string[] = [];
  const err: string[] = [];
  const saved = new Map<string, string | undefined>();
  for (const key of ["PATH", "HC_TERMINAL_ID"]) saved.set(key, process.env[key]);
  const previousExit = process.exitCode;
  t.after(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    process.exitCode = previousExit;
  });
  t.mock.method(console, "log", (line: string) => { out.push(line); });
  t.mock.method(console, "error", (line: string) => { err.push(line); });
  return {
    out,
    err,
    async run(argv: string[], overrides: EnvOverrides = {}) {
      out.length = 0;
      err.length = 0;
      process.exitCode = undefined;
      for (const [key, value] of saved) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      for (const [key, value] of Object.entries(overrides)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      const delimiter = argv.indexOf("--");
      const main = delimiter === -1 ? argv : argv.slice(0, delimiter);
      const passthrough = delimiter === -1 ? [] : argv.slice(delimiter + 1);
      const program = createBotsProgram(passthrough);
      guardExit(program);
      await program.parseAsync(["node", "bots", ...main]);
      return { out: [...out], err: [...err], exitCode: process.exitCode };
    },
  };
}

test("executeHintJob validates ids, intervals, existence and ownership", t => {
  const { fx, paths } = hintFixture(t);
  const jobId = "jhintip001";
  const caller = { HC_TERMINAL_ID: "owner-a" };
  assert.throws(() => executeHintJob(paths, "../escape", 30, { env: caller }), /Invalid job id/);
  for (const bad of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN]) {
    assert.throws(() => executeHintJob(paths, jobId, bad, { env: caller }), /Invalid hint interval/);
  }
  assert.throws(() => executeHintJob(paths, jobId, 30, { env: caller }), /Job not found/);
  const running = baseRecord(fx.jobsDir, { jobId, owner: "owner-a" });
  writeJobRecord(fx.jobsDir, running);
  assert.throws(() => executeHintJob(paths, jobId, 30, { env: {} }), /HC_TERMINAL_ID is required to adjust hints for/);
  assert.throws(() => executeHintJob(paths, jobId, 30, { env: { HC_TERMINAL_ID: "remote/owner" } }), /is remote/);
  assert.throws(() => executeHintJob(paths, jobId, 30, { env: { HC_TERMINAL_ID: "other" } }), /belongs to owner-a/);
  const deniedOwners: Array<{ owner: string | null; pattern: RegExp }> = [
    { owner: null, pattern: /no recorded owner/ },
    { owner: "remote/owner", pattern: /owner remote\/owner is remote/ },
  ];
  for (const { owner, pattern } of deniedOwners) {
    writeJobRecord(fx.jobsDir, { ...running, owner });
    assert.throws(() => executeHintJob(paths, jobId, 30, { env: caller }), pattern);
  }
  for (const status of ["exited", "stopped", "failed"] as const) {
    const record = { ...running, status, exitCode: status === "exited" ? 0 : null, finishedAt: new Date().toISOString() };
    writeJobRecord(fx.jobsDir, record);
    assert.throws(() => executeHintJob(paths, jobId, 30, { env: caller }), new RegExp(`already ${status}; cannot adjust hint interval`));
  }
  assert.equal(readJobRecord(fx.jobsDir, jobId)?.hintIntervalSec, running.hintIntervalSec);
});

test("executeHintJob updates hint interval and timestamp while preserving other fields", t => {
  const { fx, paths } = hintFixture(t);
  const jobId = "jhintip002";
  const original = baseRecord(fx.jobsDir, {
    jobId,
    owner: "owner-a",
    hintIntervalSec: 300,
    lastHintAt: "2026-01-01T00:00:00.000Z",
    hintCount: 7,
    hintUpdatedAt: null,
  });
  writeJobRecord(fx.jobsDir, original);
  const fixed = new Date("2026-02-03T04:05:06.000Z");
  const updated = executeHintJob(paths, jobId, 0, { env: { HC_TERMINAL_ID: "owner-a" }, now: () => fixed });
  assert.equal(updated.hintIntervalSec, 0);
  assert.equal(updated.hintUpdatedAt, fixed.toISOString());
  for (const key of Object.keys(original) as Array<keyof JobRecord>) {
    if (key === "hintIntervalSec" || key === "hintUpdatedAt") continue;
    assert.deepEqual(updated[key], original[key], `field ${key} must be preserved`);
  }
  assert.deepEqual(readJobRecord(fx.jobsDir, jobId), updated);
  const second = executeHintJob(paths, jobId, 90, { env: { HC_TERMINAL_ID: "owner-a" }, now: () => fixed });
  assert.equal(second.hintIntervalSec, 90);
  assert.equal(second.hintUpdatedAt, updated.hintUpdatedAt);
});

test("executeStopJob rejects stale supervisors and jobs without a live process", async t => {
  const { fx, paths } = hintFixture(t);
  const staleId = "jstopstale1";
  writeJobRecord(fx.jobsDir, baseRecord(fx.jobsDir, {
    jobId: staleId,
    owner: "owner-a",
    supervisorPid: 2147483647,
  }));
  await assert.rejects(
    executeStopJob(paths, staleId, { HC_TERMINAL_ID: "owner-a" }),
    /supervisor process 2147483647 exited; status=failed/,
  );
  assert.equal(readJobRecord(fx.jobsDir, staleId)?.status, "failed");
  const graceId = "jstopgrace1";
  writeJobRecord(fx.jobsDir, baseRecord(fx.jobsDir, {
    jobId: graceId,
    owner: "owner-a",
    startedAt: new Date().toISOString(),
  }));
  await assert.rejects(
    executeStopJob(paths, graceId, { HC_TERMINAL_ID: "owner-a" }),
    /has no live process recorded yet/,
  );
  assert.equal(readJobRecord(fx.jobsDir, graceId)?.status, "running");
});

test("startJob validates hintIntervalSec and persists hint defaults", async t => {
  const { fx, paths } = hintFixture(t);
  assert.throws(() => startJob(paths, {
    cwd: fx.work,
    hintIntervalSec: -1,
    argv: [process.execPath, "-e", "0"],
    env: fx.env,
  }), /Invalid hintIntervalSec "-1"/);
  const started = startJob(paths, {
    cwd: fx.work,
    hintIntervalSec: 0,
    argv: [process.execPath, "-e", "0"],
    env: fx.env,
  });
  assert.equal(started.status, "running");
  assert.equal(started.hintIntervalSec, 0);
  assert.equal(started.lastHintAt, null);
  assert.equal(started.hintCount, 0);
  assert.equal(started.hintUpdatedAt, null);
  const finished = await waitFor("direct startJob exit", () => {
    const record = readJobRecord(fx.jobsDir, started.jobId);
    return record && record.status !== "running" ? record : null;
  });
  assert.equal(finished.status, "exited");
  assert.equal(finished.exitCode, 0);
});

test("in-process CLI validates --hint-interval values", async t => {
  const fx = createDirectFixture(t);
  const cli = cliHarness(t);
  for (const bad of ["-1", "1.5", "99999999999999999999"]) {
    await assert.rejects(cli.run([
      "exec", "--home", fx.home, "--hint-interval", bad, "--json", "--",
      process.execPath, "-e", "0",
    ]), /Invalid --hint-interval/);
  }
});

test("in-process CLI runs exec --wait with hint interval and default receipts", async t => {
  const fx = createDirectFixture(t);
  const cli = cliHarness(t);
  const waited = await cli.run([
    "exec", "--home", fx.home, "--hint-interval", "0", "--wait", "--timeout", "10", "--json", "--",
    process.execPath, "-e", "0",
  ], { PATH: pathWithoutHc() });
  assert.equal(waited.exitCode, 0);
  const payload = JSON.parse(waited.out[0]) as JobRecord & { timedOut: boolean; logTail: string };
  assert.equal(payload.status, "exited");
  assert.equal(payload.exitCode, 0);
  assert.equal(payload.timedOut, false);
  assert.equal(payload.hintIntervalSec, 0);
  const plain = await cli.run([
    "exec", "--home", fx.home, "--json", "--", process.execPath, "-e", "0",
  ], { PATH: pathWithoutHc() });
  assert.equal(plain.exitCode, undefined);
  const started = JSON.parse(plain.out[0]) as JobRecord;
  assert.equal(started.hintIntervalSec, 300);
  await waitFor("in-process default hint job to exit", () => {
    const record = readJobRecord(fx.jobsDir, started.jobId);
    return record && record.status !== "running" ? record : null;
  });
});

test("in-process CLI hints jobs with JSON and plain success receipts", async t => {
  const fx = createDirectFixture(t);
  const cli = cliHarness(t);
  const jobId = "jhintcli001";
  writeJobRecord(fx.jobsDir, baseRecord(fx.jobsDir, { jobId, owner: "owner-a" }));
  const json = await cli.run([
    "exec", "hint", jobId, "--home", fx.home, "--interval", "60", "--json",
  ], { HC_TERMINAL_ID: "owner-a" });
  assert.equal(json.exitCode, undefined);
  const updated = JSON.parse(json.out[0]) as JobRecord;
  assert.equal(updated.hintIntervalSec, 60);
  assert.ok(updated.hintUpdatedAt);
  assert.deepEqual(readJobRecord(fx.jobsDir, jobId), updated);
  const plain = await cli.run([
    "exec", "hint", jobId, "--home", fx.home, "--interval", "0",
  ], { HC_TERMINAL_ID: "owner-a" });
  assert.equal(plain.exitCode, undefined);
  assert.match(plain.out[0], new RegExp(`^hint ${jobId} interval=0s updatedAt=`));
  assert.equal(readJobRecord(fx.jobsDir, jobId)?.hintIntervalSec, 0);
});

test("in-process CLI hints and stops report failures in JSON and plain modes", async t => {
  const fx = createDirectFixture(t);
  const cli = cliHarness(t);
  const jobId = "jhintcli002";
  writeJobRecord(fx.jobsDir, baseRecord(fx.jobsDir, { jobId, owner: "owner-a" }));
  const missing = await cli.run([
    "exec", "hint", jobId, "--home", fx.home,
  ], { HC_TERMINAL_ID: "owner-a" });
  assert.equal(missing.exitCode, 1);
  assert.equal(missing.out.length, 0);
  assert.equal(missing.err.length, 1);
  assert.match(missing.err[0], /^bots: Missing --interval/);
  const invalid = await cli.run([
    "exec", "hint", jobId, "--home", fx.home, "--interval", "-1", "--json",
  ], { HC_TERMINAL_ID: "owner-a" });
  assert.equal(invalid.exitCode, 1);
  const invalidPayload = JSON.parse(invalid.out[0]) as { ok: boolean; jobId: string; error: string };
  assert.equal(invalidPayload.ok, false);
  assert.equal(invalidPayload.jobId, jobId);
  assert.match(invalidPayload.error, /Invalid --interval/);
  const wrongOwner = await cli.run([
    "exec", "hint", jobId, "--home", fx.home, "--interval", "30", "--json",
  ], { HC_TERMINAL_ID: "other" });
  assert.equal(wrongOwner.exitCode, 1);
  assert.match(String((JSON.parse(wrongOwner.out[0]) as Record<string, unknown>).error), /belongs to owner-a/);
  writeJobRecord(fx.jobsDir, {
    ...baseRecord(fx.jobsDir, { jobId, owner: "owner-a" }),
    status: "exited",
    exitCode: 0,
    finishedAt: new Date().toISOString(),
  });
  const stopped = await cli.run([
    "exec", "hint", jobId, "--home", fx.home, "--interval", "30",
  ], { HC_TERMINAL_ID: "owner-a" });
  assert.equal(stopped.exitCode, 1);
  assert.equal(stopped.out.length, 0);
  assert.match(stopped.err[0], /already exited/);
  const stop = await cli.run([
    "exec", "stop", "jmissing99", "--home", fx.home, "--json",
  ], { HC_TERMINAL_ID: "owner-a" });
  assert.equal(stop.exitCode, 1);
  const stopPayload = JSON.parse(stop.out[0]) as { ok: boolean; error: string };
  assert.equal(stopPayload.ok, false);
  assert.match(stopPayload.error, /Job not found/);
});
