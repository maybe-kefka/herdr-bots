import type { JobRecord, WaitJobResult } from "@herdr-bots/bots/runner";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

export const CLI = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

export function cleanEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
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

export function pathWithoutHc(): string {
  const dirs = [dirname(process.execPath), "/usr/bin", "/bin"];
  return process.platform === "win32" ? dirs.join(";") : dirs.join(":");
}

// Live job shutdown and process exit can stall several seconds under parallel load.
const JOB_WAIT_MS = 30_000;

export type WaitPayload = JobRecord & Omit<WaitJobResult, "record">;

export function killHcTerminals(addresses: readonly string[], env: NodeJS.ProcessEnv, timeoutMs = 15_000): void {
  for (const address of [...addresses].reverse()) {
    spawnSync("hc", ["kill", address], { env, encoding: "utf8", timeout: timeoutMs });
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const removed = spawnSync("hc", ["rm", address], { env, encoding: "utf8", timeout: timeoutMs });
      if (removed.status === 0) break;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

export async function waitFor<T>(label: string, fn: () => T | null | undefined | false, timeoutMs = JOB_WAIT_MS): Promise<T> {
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

export function alive(pid: number | null | undefined): boolean {
  if (!Number.isInteger(pid) || (pid ?? 0) <= 0) return false;
  try {
    process.kill(pid as number, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export async function waitDead(pid: number): Promise<void> {
  await waitFor(`process ${pid} to exit`, () => !alive(pid), 25_000);
}

export function createDirectFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-stop-direct-"));
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  mkdirSync(work, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const jobsDir = join(home, ".herdr-bots", "runtime", "jobs");
  const env = cleanEnv({ PATH: pathWithoutHc() });
  function cli(args: string[], extra: Record<string, string | undefined> = {}) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: work,
      env: { ...env, ...extra },
      encoding: "utf8",
      timeout: 30000,
    });
  }
  function readMeta(jobId: string): JobRecord {
    return JSON.parse(readFileSync(join(jobsDir, `${jobId}.json`), "utf8"));
  }
  function writeMeta(record: JobRecord): void {
    mkdirSync(jobsDir, { recursive: true });
    writeFileSync(join(jobsDir, `${record.jobId}.json`), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  }
  return { root, home, work, jobsDir, env, cli, readMeta, writeMeta };
}

export function baseRecord(jobsDir: string, overrides: Partial<JobRecord>): JobRecord {
  return {
    jobId: "jdefault01",
    name: "crafted",
    cwd: jobsDir,
    argv: [process.execPath, "-e", ""],
    owner: "t1",
    scope: null,
    runId: null,
    hcTerminal: null,
    pid: null,
    supervisorPid: null,
    status: "running",
    exitCode: null,
    signal: null,
    startedAt: new Date(Date.now() - 60000).toISOString(),
    finishedAt: null,
    logFile: join(jobsDir, "jdefault01.log"),
    hintIntervalSec: 300,
    lastHintAt: null,
    hintCount: 0,
    hintUpdatedAt: null,
    ...overrides,
  };
}
