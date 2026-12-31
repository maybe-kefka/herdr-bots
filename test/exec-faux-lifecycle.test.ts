import type { JobRecord } from "@herdr-bots/bots/runner";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createFauxFixture, hasHc, waitFor } from "./support/pi-faux-harness.mjs";

type LogEntry = Record<string, unknown> & { args?: string[]; stdout: string; labels?: Record<string, string> };

function readJobs(jobsDir: string): JobRecord[] {
  if (!existsSync(jobsDir)) return [];
  const records: JobRecord[] = [];
  for (const file of readdirSync(jobsDir)) {
    if (!file.endsWith(".json")) continue;
    try {
      records.push(JSON.parse(readFileSync(join(jobsDir, file), "utf8")) as JobRecord);
    } catch {
      // Ignore transient partial files.
    }
  }
  return records;
}

test("faux A13: packaged exec lifecycle through a faux parent terminal", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  try {
    fx.initBot("parentbot");
    const jobScript = join(fx.root, "a13-job.cjs");
    writeFileSync(
      jobScript,
      'process.stdout.write("job-line-1\\njob-line-2\\njob-line-3\\n");\nsetInterval(() => {}, 1000);\n',
      "utf8",
    );
    const gateFile = join(fx.root, "a13-gate");
    const jobName = `${fx.prefix}-job`;
    const jobScope = `${fx.prefix}-job-scope`;
    const parentName = `${fx.prefix}-parent`;
    const workspace = fx.workspace;

    const parentLog = fx.scenarioForBot("parentbot", {
      responses: [
        {
          actions: [
            {
              bots: {
                args: [
                  "exec", "--home", workspace, "--name", jobName, "--scope", jobScope, "--json", "--",
                  process.execPath, jobScript,
                ],
                save: "start",
              },
            },
            { waitFile: { path: gateFile, timeoutMs: 30000 } },
            { bots: { args: ["exec", "log", "{{start.jobId}}", "--tail", "2", "--home", workspace, "--json"], save: "tail" } },
            { bots: { args: ["exec", "ls", "--home", workspace, "--json"], save: "list" } },
            { bots: { args: ["exec", "stop", "{{start.jobId}}", "--home", workspace, "--json"], save: "stop" } },
            { bots: { args: ["exec", "log", "{{start.jobId}}", "--home", workspace, "--json"], save: "log" } },
            {
              bots: {
                args: [
                  "exec", "--wait", "--home", workspace, "--json", "--",
                  process.execPath, "-e", 'console.log("wait-line"); process.exit(9)',
                ],
                allowFailure: true,
                save: "wait",
              },
            },
          ],
        },
        { plain: "noted" },
        { plain: "noted" },
        { plain: "noted" },
      ],
    });

    const sender = fx.createIdleTerminal({
      name: `${fx.prefix}-sender`,
      labels: { kind: "agent", scope: `${fx.prefix}-sender` },
    });
    const parentReceipt = fx.launchAsync({
      botRef: "parentbot",
      sender: sender.address,
      task: "exercise managed jobs",
      scope: `${fx.prefix}-parent`,
      name: parentName,
    });
    const parentAddress = parentReceipt.target;
    const jobsDir = join(workspace, ".herdr-bots", "runtime", "jobs");

    const running = await waitFor(() => {
      const found = readJobs(jobsDir).find(record =>
        record.name === jobName && record.owner === parentAddress && record.status === "running" && record.hcTerminal);
      if (!found) return null;
      if (!existsSync(found.logFile)) return null;
      return readFileSync(found.logFile, "utf8").includes("job-line-3") ? found : null;
    }, "running managed job from faux parent", 25000);
    const jobId = String(running.jobId);
    const jobTerminal = String(running.hcTerminal);
    const logFile = String(running.logFile);

    const detail = fx.hcGet(jobTerminal);
    assert.ok(detail, "job terminal must be visible in hc");
    assert.equal(detail.state, "live");
    assert.equal(detail.parent, parentAddress, "hc tree parent must be the faux parent terminal");
    assert.equal(detail.labels.kind, "job");
    assert.equal(detail.labels.job, jobId);
    assert.equal(detail.labels.owner, parentAddress);
    assert.equal(detail.labels.scope, jobScope);
    assert.ok(fx.hcListByLabel(`job=${jobId}`).some((entry: LogEntry) => entry.address === jobTerminal));

    const other = fx.createIdleTerminal({
      name: `${fx.prefix}-other`,
      labels: { kind: "agent", scope: `${fx.prefix}-other` },
    });
    const denied = fx.command(["exec", "stop", jobId, "--home", workspace, "--json"], {
      sender: other.address,
      expectFail: true,
    });
    assert.equal(denied.status, 1);
    const deniedPayload = JSON.parse(denied.stdout) as Record<string, unknown>;
    assert.equal(deniedPayload.ok, false);
    assert.match(String(deniedPayload.error), /belongs to|not owned/);
    const missingOwner = fx.cli(["exec", "stop", jobId, "--home", workspace, "--json"], { expectFail: true });
    assert.equal(missingOwner.status, 1);
    assert.match(String((JSON.parse(missingOwner.stdout) as Record<string, unknown>).error), /HC_TERMINAL_ID|owner/i);
    const remoteCaller = fx.cli(["exec", "stop", jobId, "--home", workspace, "--json"], {
      env: { HC_TERMINAL_ID: "remote/t1" },
      expectFail: true,
    });
    assert.equal(remoteCaller.status, 1);
    assert.match(String((JSON.parse(remoteCaller.stdout) as Record<string, unknown>).error), /remote/i);
    assert.equal(fx.hcGet(jobTerminal)?.state, "live");
    assert.equal(readJobs(jobsDir).find(record => record.jobId === jobId)?.status, "running");

    writeFileSync(gateFile, "go", "utf8");
    const actions = await waitFor(() => {
      const entries = fx.readLog(parentLog.logFile).filter((entry: LogEntry) => entry.event === "botsAction");
      return entries.length >= 6 ? entries : null;
    }, "faux parent exec lifecycle actions", 30000) as LogEntry[];

    const startAction = actions.find(action => action.args?.[0] === "exec" && action.args?.includes("--name"));
    const tailAction = actions.find(action => action.args?.[0] === "exec" && action.args?.[1] === "log" && action.args?.includes("--tail"));
    const listAction = actions.find(action => action.args?.[0] === "exec" && action.args?.[1] === "ls");
    const stopAction = actions.find(action => action.args?.[0] === "exec" && action.args?.[1] === "stop");
    const fullLogAction = actions.find(action => action.args?.[0] === "exec" && action.args?.[1] === "log" && !action.args?.includes("--tail"));
    const waitAction = actions.find(action => action.args?.[0] === "exec" && action.args?.includes("--wait"));
    assert.ok(startAction && tailAction && listAction && stopAction && fullLogAction && waitAction);
    for (const action of [startAction, tailAction, listAction, stopAction, fullLogAction]) {
      assert.equal(action.status, 0, JSON.stringify(action));
      assert.equal(action.ok, true, JSON.stringify(action));
    }
    assert.equal(waitAction.status, 9, JSON.stringify(waitAction));
    assert.equal(waitAction.allowFailure, true);

    const startReceipt = JSON.parse(startAction.stdout) as JobRecord;
    assert.equal(startReceipt.jobId, jobId);
    assert.equal(startReceipt.name, jobName);
    assert.equal(startReceipt.owner, parentAddress);
    assert.equal(startReceipt.hcTerminal, jobTerminal);
    assert.equal(startReceipt.scope, jobScope);
    assert.equal(startReceipt.status, "running");

    const tailPayload = JSON.parse(tailAction.stdout) as Record<string, unknown>;
    assert.equal(tailPayload.jobId, jobId);
    assert.equal(tailPayload.tail, 2);
    assert.equal(tailPayload.content, "job-line-2\njob-line-3\n");

    const listed = JSON.parse(listAction.stdout) as JobRecord[];
    const listedJob = listed.find(job => job.jobId === jobId);
    assert.ok(listedJob, "ls must include the running job");
    assert.equal(listedJob.status, "running");
    assert.equal(listedJob.owner, parentAddress);
    assert.equal(listedJob.hcTerminal, jobTerminal);

    const stopPayload = JSON.parse(stopAction.stdout) as Record<string, unknown>;
    assert.equal(stopPayload.jobId, jobId);
    assert.equal(stopPayload.stopped, true);
    assert.equal(stopPayload.previousStatus, "running");
    assert.equal(stopPayload.status, "stopped");
    assert.equal(stopPayload.exitCode, null);
    assert.equal(stopPayload.signal, "SIGTERM");

    const fullLog = JSON.parse(fullLogAction.stdout) as Record<string, unknown>;
    assert.equal(fullLog.jobId, jobId);
    assert.equal(fullLog.content, "job-line-1\njob-line-2\njob-line-3\n");

    const waitPayload = JSON.parse(waitAction.stdout) as Record<string, unknown>;
    assert.equal(waitPayload.status, "exited");
    assert.equal(waitPayload.exitCode, 9);
    assert.equal(waitPayload.timedOut, false);
    assert.match(String(waitPayload.logTail), /wait-line\n/);
    const waitJobId = String(waitPayload.jobId);
    const waitTerminal = String(waitPayload.hcTerminal);
    assert.notEqual(waitJobId, jobId);
    assert.notEqual(waitTerminal, jobTerminal);

    const done = readJobs(jobsDir).find(record => record.jobId === jobId)!;
    assert.equal(done.status, "stopped");
    assert.equal(done.exitCode, null);
    assert.equal(done.signal, "SIGTERM");
    assert.ok(done.finishedAt);
    assert.equal(done.logFile, logFile);
    assert.equal(readFileSync(logFile, "utf8"), "job-line-1\njob-line-2\njob-line-3\n");
    assert.equal(statSync(logFile).mode & 0o777, 0o600);

    const received = await waitFor(() => {
      const entries = fx.readLog(parentLog.logFile).filter((entry: LogEntry) =>
        entry.event === "received" && String(entry.message).includes(`[JOB] id=${jobId}`));
      return entries.length ? entries : null;
    }, "faux parent receives [JOB] notice", 30000) as LogEntry[];
    assert.equal(received.length, 1, "the [JOB] notice must be delivered once");
    assert.equal(received[0].message, `[JOB] id=${jobId} name=${jobName} exit=SIGTERM log=${logFile}`);

    await waitFor(() => fx.hcGet(jobTerminal) === null, "stopped job terminal auto-removal", 20000);
    await waitFor(() => fx.hcGet(waitTerminal) === null, "waited job terminal auto-removal", 20000);
    const ownJobNames = new Set([
      `job-${jobId}`.slice(0, 32),
      `job-${waitJobId}`.slice(0, 32),
    ]);
    const residues = fx.hcListAll().filter((entry: LogEntry) =>
      entry.labels?.job === jobId || entry.labels?.job === waitJobId
      || entry.address === jobTerminal || entry.address === waitTerminal
      || (typeof entry.name === "string" && ownJobNames.has(entry.name)));
    assert.deepEqual(residues, [], "hc ls --all must have no finished job residue for this task");

    const listedAfter = fx.command(["exec", "ls", "--all", "--home", workspace, "--json"]);
    assert.equal(listedAfter.status, 0, listedAfter.stderr || listedAfter.stdout);
    const afterJobs = JSON.parse(listedAfter.stdout) as JobRecord[];
    assert.equal(afterJobs.find(job => job.jobId === jobId)?.status, "stopped");
    const waitedJob = afterJobs.find(job => job.jobId === waitJobId);
    assert.equal(waitedJob?.status, "exited");
    assert.equal(waitedJob?.exitCode, 9);

    const secondStop = fx.command(["exec", "stop", jobId, "--home", workspace, "--json"], {
      sender: parentAddress,
      expectFail: true,
    });
    assert.equal(secondStop.status, 1);
    assert.equal(JSON.parse(secondStop.stdout).ok, false);
  } finally {
    fx.cleanup();
  }
});
