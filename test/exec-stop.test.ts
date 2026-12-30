import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { type JobRecord, updateJobRecord } from "@herdr-bots/bots/runner";
import {
  CLI, alive, baseRecord, cleanEnv, createDirectFixture, pathWithoutHc, waitDead, waitFor,
} from "./support/exec-stop.ts";

const hcProbe = spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8" });
const hcPath = hcProbe.status === 0 ? hcProbe.stdout?.trim().split(/\r?\n/)[0] : "";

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
  function readMeta(jobId: string): JobRecord {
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
    const receipt = JSON.parse(launch.stdout) as JobRecord;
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
      const detail = JSON.parse(res.stdout) as { address: string; parent: string; state: string; labels: Record<string, string> };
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
    assert.match(String((JSON.parse(denied.stdout) as Record<string, unknown>).error), /belongs to/);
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
    const stopPayload = JSON.parse(stopped.stdout) as Record<string, unknown>;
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
    const terminals = (JSON.parse(all.stdout) as { terminals?: Array<{ address: string; labels?: Record<string, string> }> }).terminals ?? [];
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
