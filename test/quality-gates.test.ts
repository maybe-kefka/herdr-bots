import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { repository } from "./support/quality-repository.ts";

test("CI keeps required commands active for pull requests and propagates failures", t => {
  const { write, baseline, audit } = repository(t);
  const file = ".github/workflows/skill-bundle.yml";
  const source = readFileSync(join(import.meta.dirname, "..", file), "utf8");
  const path = write(file, source);
  const base = baseline();
  for (const [from, to, gate] of [
    ["[push, pull_request]", "[push]", "pull_request"],
    ["on: [push, pull_request]", "on:\n  pull_request: {branches: [unused]}", "pull_request"],
    ["npm run lint", "npm run lint -- --max-warnings 999", "lint"],
    ["npm test", "npm test -- test/global-docs.test.ts", "test"],
    ["npm run lint", "npm run lint\n        shell: echo {0}", "lint"],
    ["runs-on:", "if: github.event_name == 'push'\n    runs-on:", "lint"],
    ["- run: npm run lint", "# - run: npm run lint", "lint"],
    ["- run: npm test", "- if: ${{ false }}\n        run: npm test", "test"],
    ["npm run typecheck", "npm run typecheck\n        continue-on-error: true", "typecheck"],
    ["npm run check:bundle", "echo npm run check:bundle", "check:bundle"],
    ["npm run lint", "npm run lint || true", "lint"],
    ["npm run audit:diff", "exit 0\n          npm run audit:diff", "audit:diff"],
    ['--base "$base"', '--base "$base" || :', "audit:diff"],
    ['--base "$base"', '--base HEAD', "audit:diff"],
    ["github.base_ref", "github.head_ref", "audit:diff"],
    ['-n "$BASE_REF"', '-z "$BASE_REF"', "audit:diff"],
    ['base="origin/$BASE_REF"', 'base=HEAD', "audit:diff"],
    ["npm run lint", "npm run lint -- --help", "lint"],
    ["exit 1", "exit 0", "distribution"],
  ]) {
    write(file, source.replace(from, to));
    const { violations } = audit(1, "--base", base);
    assert.ok(violations.some(v => v.file === file && v.rule.includes(gate)), to);
  }
  const formatted = source.replace("on: [push, pull_request]", "on:\n  push:\n  pull_request: {}")
    .replace("audit:diff -- --staged", "audit:diff   --  --staged");
  write(file, formatted.replace("@v7", "@v8").replace("- run: npm run lint", `- name: Lint sources
        run: 'npm   run lint' # fail on warnings
      - run: echo diagnostics
        continue-on-error: true`));
  assert.deepEqual(audit(0, "--base", base).violations, []);
  rmSync(path);
  assert.ok(audit(1, "--base", base).violations.some(v => v.rule.includes("check:bundle")));
});

test("PR guards apply to required jobs independently of unrelated workflows and steps", t => {
  const { write, baseline, audit } = repository(t);
  const file = ".github/workflows/check.yaml";
  const notes = ".github/workflows/notes.yml";
  const source = `on:
  pull_request:
  push:
jobs:
  review:
    if: github.event_name == 'pull_request'
    steps:
      - run: npm run typecheck
  notes:
    steps:
      - run: echo done`;
  write(file, source);
  write(notes, source.replace("npm run typecheck", "echo hello"));
  const base = baseline();
  write(notes, "on: push");
  write(file, source.replace("echo done", "echo progress || true"));
  assert.deepEqual(audit(0, "--base", base).violations, []);
  write(file, source.replace("'pull_request'", "'push'"));
  assert.deepEqual(audit(1, "--base", base).violations, [{ file, line: 8, rule: "relaxed CI typecheck" }]);
});

test("app and board budgets preserve the bound and require every chunk to pass", t => {
  const { write, baseline, audit } = repository(t);
  const file = "test/budgets.test.ts";
  const source = `assert.ok(appLines <= 500, "line budget");
    assert.ok(boardSizes.every(size => size > 0 && size < 900_000));`;
  write(file, source);
  const base = baseline();
  for (const [app, board] of [
    ["501", "size <= 900_000"], ["500 + 1", "size < 900_000 * 2"], ["500 || true", "size < 900_001"],
  ]) {
    write(file, source.replace("500", app).replace("size < 900_000", board));
    assert.deepEqual(audit(1, "--base", base).violations, [
      { file, line: 1, rule: "relaxed appLines" }, { file, line: 2, rule: "relaxed boardSizes" },
    ]);
  }
  write(file, source.replace("every", "some"));
  assert.deepEqual(audit(1, "--base", base).violations, [{ file, line: 2, rule: "relaxed boardSizes" }]);
  write(file, `assert.ok(appLines < 500);
    assert.ok(boardSizes.every((bytes) =>
      bytes > 0 && bytes < 899_999));`);
  assert.deepEqual(audit(0, "--base", base).violations, []);
});

test("lint ignores compare patterns across formatting, additions and removed exceptions", t => {
  const { write, baseline, audit } = repository(t);
  const file = "eslint.config.mjs";
  const source = `export default [{ ignores: ["**/dist/**", "build/**", "!build/check.ts"] }];`;
  write(file, source);
  const base = baseline();
  write(file, `export default [{ "ignores": [
    '**/dist/**', 'build/**',
    'packages/*/src/**',
  ] }];`);
  baseline();
  write(file, `export default [{ ignores: ['build/**', '!build/check.ts'] }];
    /* ignores: ["test/**"] */`);
  assert.deepEqual(audit(1, "--staged", "--base", base).violations, [
    { file, line: 1, rule: "relaxed ignores" }, { file, line: 3, rule: "relaxed ignores" },
  ]);
  assert.deepEqual(audit(0, "--base", base).violations, []);
  write(file, source.replace("];", ", { ignores: ['test/**'] }];"));
  assert.equal(audit(1, "--base", base).violations.length, 1);
});
