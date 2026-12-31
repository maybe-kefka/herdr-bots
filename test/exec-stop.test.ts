import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { type JobRecord } from "@herdr-bots/bots/runner";
import { temporaryRoot } from "./support/board-server.ts";
import {
  CLI, cleanEnv, createDirectFixture, killHcTerminals, waitDead, waitFor, type WaitPayload } from "./support/exec-stop.ts";

const hcProbe = spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8" });
const hcPath = hcProbe.status === 0 ? hcProbe.stdout?.trim().split(/\r?\n/)[0] : "";

test("real hc stop verifies labels, terminates the owned job, preserves its log and removes the terminal", {
  skip: hcPath ? false : "hc is absent from PATH",
}, async t => {
  const root = temporaryRoot(t, "hb-stop-real-");
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  mkdirSync(work, { recursive: true });
  const jobsDir = join(home, ".herdr-bots", "runtime", "jobs");
  const tracked: string[] = [];
  const env = cleanEnv({ PATH: process.env.PATH ?? "" });
  function hc(args: string[]) {
    return spawnSync("hc", args, { env, encoding: "utf8", timeout: 30000 });
  }
  function readMeta(jobId: string): JobRecord {
    return JSON.parse(readFileSync(join(jobsDir, `${jobId}.json`), "utf8"));
  }
  function cleanup() {
    killHcTerminals(tracked, env, 10000);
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
      timeout: 45000,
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
      timeout: 45000,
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
      timeout: 45000,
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
    }, 20000);
    const ownerText = readFileSync(ownerOutput, "utf8");
    assert.equal(ownerText.split(`[JOB] id=${receipt.jobId} `).length - 1, 1);
  } finally {
    cleanup();
  }
});

test("real hc: exec manages terminal labels, log, single-line [JOB] notice and auto-removal", {
  skip: hcPath ? false : "hc is absent from PATH",
}, async t => {
  const fx = createDirectFixture(t);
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
    return spawnSync("hc", args, { env, encoding: "utf8", timeout: 30000 });
  }
  async function waitForGone(address: string) {
    await waitFor(`terminal ${address} to be removed`, () => {
      const res = hc(["get", address, "--json"]);
      return res.status !== 0;
    }, 20000);
  }
  function cleanup() {
    killHcTerminals([...trackedJobs, ...tracked], env);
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
      timeout: 45000,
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
    }, 20000);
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
  const fx = createDirectFixture(t);
  const trackedJobs: string[] = [];
  const env = cleanEnv({ PATH: process.env.PATH ?? "" });
  function hc(args: string[]) {
    return spawnSync("hc", args, { env, encoding: "utf8", timeout: 30000 });
  }
  function cli(args: string[], extra: Record<string, string>) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: fx.work,
      env: cleanEnv({ PATH: process.env.PATH ?? "", ...extra }),
      encoding: "utf8",
      timeout: 45000,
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
    }, 20000);
  } finally {
    killHcTerminals(trackedJobs, env);
  }
});
