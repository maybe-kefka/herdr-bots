import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { type JobRecord } from "@herdr-bots/bots/runner";
import { temporaryRoot } from "./support/board-server.ts";
import { CLI, cleanEnv, killHcTerminals, waitFor } from "./support/exec-stop.ts";

const hcProbe = spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8" });
const hcPath = hcProbe.status === 0 ? hcProbe.stdout?.trim().split(/\r?\n/)[0] : "";

const HINT_DURATION = /^(?:\d+[hms])+$/;

function assertHintLine(line: string, jobId: string, name: string, logFile: string, intervalSec: number): void {
  assert.equal(/[\r\n]/.test(line), false, `hint must be a single line: ${line}`);
  const prefix = `[JOB_HINT] id=${jobId} name=${name} `;
  const suffix = ` log=${logFile} | adjust: bots exec hint ${jobId} --interval <sec|0> | log: bots exec log ${jobId} --tail 30 | stop: bots exec stop ${jobId}`;
  assert.ok(line.startsWith(prefix), line);
  assert.ok(line.endsWith(suffix), line);
  const middle = line.slice(prefix.length, line.length - suffix.length);
  const match = /^elapsed=(\S+) silent=(\S+) interval=(\d+)s$/.exec(middle);
  assert.ok(match, `unexpected [JOB_HINT] middle fields: ${middle}`);
  assert.match(match[1], HINT_DURATION, `elapsed must use compact duration units: ${line}`);
  assert.match(match[2], HINT_DURATION, `silent must use compact duration units: ${line}`);
  assert.equal(Number(match[3]), intervalSec, line);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

test("real hc: [JOB_HINT] fires on interval, follows runtime hint adjustments, and stops at exit", {
  skip: hcPath ? false : "hc is absent from PATH",
}, async t => {
  const root = temporaryRoot(t, "hb-exec-hint-real-");
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  mkdirSync(work, { recursive: true });
  const jobsDir = join(home, ".herdr-bots", "runtime", "jobs");
  const ownerOutput = join(root, "owner.out");
  const ownerScript = join(root, "owner.cjs");
  const exitFlag = join(root, "exit.flag");
  const tracked: string[] = [];
  const env = cleanEnv({ PATH: process.env.PATH ?? "" });
  function hc(args: string[]) {
    return spawnSync("hc", args, { env, encoding: "utf8", timeout: 30000 });
  }
  function readMeta(jobId: string): JobRecord {
    return JSON.parse(readFileSync(join(jobsDir, `${jobId}.json`), "utf8")) as JobRecord;
  }
  function ownerText(): string {
    return existsSync(ownerOutput) ? readFileSync(ownerOutput, "utf8") : "";
  }
  function hintLines(): string[] {
    return ownerText().match(/\[JOB_HINT\][^\r\n]*/g) ?? [];
  }
  function jobLines(jobId: string): string[] {
    return (ownerText().match(/\[JOB\][^\r\n]*/g) ?? []).filter(line => line.startsWith(`[JOB] id=${jobId} `));
  }
  function cleanup() {
    killHcTerminals(tracked, env, 10000);
  }
  let cliEnv: NodeJS.ProcessEnv = env;
  function cli(args: string[]) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: work, env: cliEnv, encoding: "utf8", timeout: 45000,
    });
  }
  try {
    writeFileSync(ownerScript, `
      const fs = require("node:fs");
      const status = state => process.stdout.write("\\x1b]7501;state=" + state + ":app=fixture\\x07");
      status("idle");
      process.stdin.on("data", data => {
        fs.appendFileSync(process.argv[2], data.toString());
        status("working");
        setTimeout(() => status("idle"), 200);
      });
      process.stdin.resume();
    `);
    const suffix = randomUUID().slice(0, 8);
    const ownerRun = hc([
      "run", "--bg", "--no-notify", "--json", "--name", `hb-hint-${suffix}-owner`,
      "--cwd", root, "--no-parent", "--label", "kind=agent",
      "--", process.execPath, ownerScript, ownerOutput,
    ]);
    assert.equal(ownerRun.status, 0, ownerRun.stderr || ownerRun.stdout);
    const ownerAddress = (JSON.parse(ownerRun.stdout) as { address: string }).address;
    tracked.push(ownerAddress);
    cliEnv = cleanEnv({
      PATH: process.env.PATH ?? "",
      HC_TERMINAL_ID: ownerAddress,
      BOTS_EXEC_HINT_POLL_MS: "50",
    });

    const jobName = "real-hint-job";
    const launch = cli([
      "exec", "--home", home, "--name", jobName, "--hint-interval", "1", "--json", "--",
      process.execPath, "-e",
      'const fs = require("node:fs"); console.log("hint-child-start"); setInterval(() => { if (fs.existsSync(process.argv[1])) process.exit(0); }, 50);',
      exitFlag,
    ]);
    assert.equal(launch.status, 0, launch.stderr || launch.stdout);
    const receipt = JSON.parse(launch.stdout) as JobRecord;
    const jobId = receipt.jobId;
    assert.ok(receipt.hcTerminal && !String(receipt.hcTerminal).includes("/"));
    tracked.push(String(receipt.hcTerminal));
    assert.equal(receipt.owner, ownerAddress);
    assert.equal(receipt.hintIntervalSec, 1);
    assert.equal(receipt.hintCount, 0);
    assert.equal(receipt.lastHintAt, null);
    assert.equal(receipt.hintUpdatedAt, null);

    const firstLine = await waitFor("first [JOB_HINT] from real hc wrapper", () => hintLines()[0] ?? null, 12000);
    const firstSeenAt = Date.now();
    assertHintLine(firstLine, jobId, jobName, receipt.logFile, 1);
    const hinted = await waitFor("persisted metadata after first hint", () => {
      const meta = readMeta(jobId);
      return meta.hintCount >= 1 && meta.lastHintAt ? meta : null;
    }, 5000);
    assert.equal(hinted.hintIntervalSec, 1);
    assert.equal(hinted.hintUpdatedAt, null);

    const secondLine = await waitFor("second periodic [JOB_HINT]", () => hintLines()[1] ?? null, 6000);
    const secondSeenAt = Date.now();
    assertHintLine(secondLine, jobId, jobName, receipt.logFile, 1);
    assert.ok(secondSeenAt - firstSeenAt >= 800, `hints must respect the interval, saw ${secondSeenAt - firstSeenAt}ms gap`);
    const beforeAdjust = await waitFor("metadata after second hint", () => {
      const meta = readMeta(jobId);
      return meta.hintCount >= 2 && meta.lastHintAt && meta.lastHintAt !== hinted.lastHintAt ? meta : null;
    }, 5000);

    const adjustStart = Date.now();
    const linesBeforeAdjust = hintLines().length;
    const lengthened = cli(["exec", "hint", jobId, "--home", home, "--interval", "2", "--json"]);
    assert.equal(lengthened.status, 0, lengthened.stderr || lengthened.stdout);
    const lengthenedPayload = JSON.parse(lengthened.stdout) as JobRecord;
    assert.equal(lengthenedPayload.hintIntervalSec, 2);
    assert.ok(lengthenedPayload.hintUpdatedAt);
    assert.equal(lengthenedPayload.hintCount, beforeAdjust.hintCount);
    assert.equal(lengthenedPayload.lastHintAt, beforeAdjust.lastHintAt);
    const lengthenedLine = await waitFor("hint at the newly lengthened 2s interval", () => {
      const lines = hintLines();
      return lines.length > linesBeforeAdjust ? lines[lines.length - 1] : null;
    }, 8000);
    const lengthenedSeenAt = Date.now();
    assert.ok(lengthenedSeenAt - adjustStart >= 1800, `new 2s interval took effect too early: ${lengthenedSeenAt - adjustStart}ms`);
    assertHintLine(lengthenedLine, jobId, jobName, receipt.logFile, 2);
    const lengthenedMeta = await waitFor("metadata after lengthened hint", () => {
      const meta = readMeta(jobId);
      return meta.hintCount > beforeAdjust.hintCount && meta.lastHintAt && meta.lastHintAt !== beforeAdjust.lastHintAt ? meta : null;
    }, 5000);
    assert.equal(lengthenedMeta.hintUpdatedAt, lengthenedPayload.hintUpdatedAt);
    assert.ok(lengthenedMeta.hintCount > beforeAdjust.hintCount);

    const disabled = cli(["exec", "hint", jobId, "--home", home, "--interval", "0", "--json"]);
    assert.equal(disabled.status, 0, disabled.stderr || disabled.stdout);
    const disabledPayload = JSON.parse(disabled.stdout) as JobRecord;
    assert.equal(disabledPayload.hintIntervalSec, 0);
    assert.ok(disabledPayload.hintUpdatedAt);
    assert.ok(Date.parse(disabledPayload.hintUpdatedAt) >= Date.parse(String(lengthenedPayload.hintUpdatedAt)));
    assert.equal(disabledPayload.hintCount, lengthenedMeta.hintCount);
    assert.equal(disabledPayload.lastHintAt, lengthenedMeta.lastHintAt);
    const linesAtDisable = hintLines().length;
    await sleep(2700);
    assert.equal(hintLines().length, linesAtDisable, "[JOB_HINT] must not fire while interval is 0");
    const quietMeta = readMeta(jobId);
    assert.equal(quietMeta.hintIntervalSec, 0);
    assert.equal(quietMeta.hintCount, lengthenedMeta.hintCount);
    assert.equal(quietMeta.lastHintAt, lengthenedMeta.lastHintAt);

    const resumeStart = Date.now();
    const resumed = cli(["exec", "hint", jobId, "--home", home, "--interval", "1", "--json"]);
    assert.equal(resumed.status, 0, resumed.stderr || resumed.stdout);
    const resumedPayload = JSON.parse(resumed.stdout) as JobRecord;
    assert.equal(resumedPayload.hintIntervalSec, 1);
    assert.ok(resumedPayload.hintUpdatedAt);
    assert.ok(Date.parse(resumedPayload.hintUpdatedAt) > Date.parse(String(disabledPayload.hintUpdatedAt)));
    assert.equal(resumedPayload.hintCount, quietMeta.hintCount);
    assert.equal(resumedPayload.lastHintAt, quietMeta.lastHintAt);
    const resumedLine = await waitFor("hint after re-enabling the 1s interval", () => {
      const lines = hintLines();
      return lines.length > linesAtDisable ? lines[lines.length - 1] : null;
    }, 8000);
    assert.ok(Date.now() - resumeStart >= 800, "re-enabled hint fired before the 1s interval");
    assertHintLine(resumedLine, jobId, jobName, receipt.logFile, 1);
    const resumedMeta = await waitFor("metadata after resumed hint", () => {
      const meta = readMeta(jobId);
      return meta.hintCount > quietMeta.hintCount && meta.lastHintAt && meta.lastHintAt !== quietMeta.lastHintAt ? meta : null;
    }, 5000);
    assert.ok(resumedMeta.hintCount >= quietMeta.hintCount + 1);

    writeFileSync(exitFlag, "exit\n");
    const jobNotice = `[JOB] id=${jobId} name=${jobName} exit=0 log=${receipt.logFile}`;
    await waitFor("owner receives the single-line [JOB] exit notice", () => jobLines(jobId).includes(jobNotice), 20000);
    const exited = await waitFor("exited metadata with [JOB] delivered", () => {
      const meta = readMeta(jobId);
      return meta.status === "exited" && meta.notified === true ? meta : null;
    }, 20000);
    assert.equal(exited.exitCode, 0);
    assert.equal(exited.signal, null);
    assert.equal(exited.notifyError, null);
    assert.equal(exited.hintIntervalSec, 1);
    assert.ok(exited.lastHintAt);
    assert.ok(exited.finishedAt);
    assert.ok(Date.parse(exited.lastHintAt) <= Date.parse(exited.finishedAt));
    assert.ok(exited.hintCount >= resumedMeta.hintCount);
    assert.equal(jobLines(jobId).length, 1, "exactly one [JOB] notice");
    assert.equal(jobLines(jobId)[0], jobNotice);

    const hintLinesAtExit = hintLines().length;
    await sleep(2300);
    assert.equal(hintLines().length, hintLinesAtExit, "no late [JOB_HINT] may arrive after exit");
    assert.equal(jobLines(jobId).length, 1, "the [JOB] notice must stay single");
    const settled = readMeta(jobId);
    assert.equal(settled.status, "exited");
    assert.equal(settled.hintCount, exited.hintCount);
    assert.equal(settled.lastHintAt, exited.lastHintAt);
    assert.equal(settled.hintCount, hintLines().length, "hintCount must match delivered [JOB_HINT] lines");
    const exitedAt = settled.finishedAt as string;
    const lastHintAt = settled.lastHintAt as string;
    assert.ok(Date.parse(lastHintAt) <= Date.parse(exitedAt));

    await waitFor("hinted job terminal removal", () => hc(["get", String(receipt.hcTerminal), "--json"]).status !== 0, 20000);
    const all = hc(["ls", "--all", "--json"]);
    assert.equal(all.status, 0, all.stderr);
    const terminals = (JSON.parse(all.stdout) as { terminals?: Array<{ address: string; labels?: Record<string, string> }> }).terminals ?? [];
    assert.equal(terminals.some(terminal => terminal.address === receipt.hcTerminal), false);
    assert.equal(terminals.some(terminal => terminal.labels?.job === jobId), false);
  } finally {
    cleanup();
  }
});
