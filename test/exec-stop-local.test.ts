import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { type JobRecord, updateJobRecord } from "@herdr-bots/bots/runner";
import {
  CLI, alive, baseRecord, createDirectFixture, pathWithoutHc, waitDead, waitFor } from "./support/exec-stop.ts";

test("fallback stop escalates to SIGKILL when the child ignores SIGTERM", async t => {
  const fx = createDirectFixture(t);
  const started = fx.cli([
    "exec", "--home", fx.home, "--name", "stubborn", "--json", "--",
    process.execPath, "-e", 'process.on("SIGTERM", () => {}); process.stdout.write("stubborn-start\\n"); setInterval(() => {}, 1000);',
  ], { HC_TERMINAL_ID: "t-owner-a" });
  assert.equal(started.status, 0, started.stderr || started.stdout);
  const receipt = JSON.parse(started.stdout) as JobRecord;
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
    const payload = JSON.parse(stopped.stdout) as Record<string, unknown>;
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
