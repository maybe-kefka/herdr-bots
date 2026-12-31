import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import { isRecord } from "@herdr-bots/protocol/types";

type Location = { file: string; line: number };
type AuditReport = Record<"added" | "deleted" | "net" | "deletedAssertions", number> & {
  violations: Array<Location & { rule: string }>;
  clones: Array<{ original: Location; duplicate: Location; lines: number }>;
  unusedExports: Array<{ file: string; name: string }>;
};

function isAuditReport(value: unknown): value is AuditReport {
  if (!isRecord(value)) return false;
  const { added, deleted, net, deletedAssertions, violations, clones, unusedExports } = value;
  const location = (v: unknown) => isRecord(v) && typeof v.file === "string" && Number.isInteger(v.line);
  return [added, deleted, net, deletedAssertions].every(Number.isInteger)
    && Array.isArray(violations) && violations.every((v: unknown) => isRecord(v) && location(v) && typeof v.rule === "string")
    && Array.isArray(clones) && clones.every((v: unknown) => isRecord(v)
      && location(v.original) && location(v.duplicate) && Number.isInteger(v.lines))
    && Array.isArray(unusedExports) && unusedExports.every((v: unknown) => isRecord(v)
      && typeof v.file === "string" && typeof v.name === "string");
}

export function repository(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "quality-scripts-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith("GIT_") || key === "DIFF_COVERAGE_THRESHOLD") delete env[key];
  }
  const git = (...args: string[]) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  git("init", "--quiet");
  function write(file: string, body: string) {
    const path = join(cwd, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
    return path;
  }
  function baseline() {
    git("add", ".");
    return git("write-tree");
  }
  function run(script: string, ...args: string[]) {
    const entry = join(import.meta.dirname, "../../scripts", `${script}.mjs`);
    const result = spawnSync(process.execPath, [entry, ...args], { cwd, env, encoding: "utf8", timeout: 20000 });
    assert.ifError(result.error);
    return { status: result.status, stdout: result.stdout, output: result.stdout + result.stderr };
  }
  function audit(status: number, ...args: string[]) {
    const result = run("audit-diff", ...args);
    assert.equal(result.status, status, result.output);
    const report: unknown = JSON.parse(result.stdout);
    assert.ok(isAuditReport(report), "invalid audit report");
    return report;
  }
  return { write, git, baseline, run, env, audit };
}
