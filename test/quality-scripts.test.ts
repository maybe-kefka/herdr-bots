import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { repository } from "./support/quality-repository.ts";

test("changed guides and distributed assets select their contract suites", t => {
  const repo = repository(t);
  const docs = ["global-docs", "task-guidance"];
  const bundles = ["skill-bundle", "skill-bundle-entries", "skill-bundle-lazy", "skill-package"];
  const paths = (names: string[]) => names.map(name => `test/${name}.test.ts`);
  for (const path of paths([...docs, ...bundles, "task-list"])) repo.write(path, "");
  const base = repo.baseline();
  for (const file of ["README.md", "README.en.md", "AGENTS.md", "assets/session-rules.md", "assets/types/tool.d.ts",
    "skills/herdr-bots/references/board.md", "skills/herdr-bots/scripts/bots.mjs"]) {
    const path = repo.write(file, "update");
    const result = repo.run("test-changed", "--base", base, "--dry-run");
    assert.equal(result.status, 0, result.output);
    const expected = file.includes("/") ? [...docs, ...bundles] : docs;
    assert.deepEqual(result.stdout.trim().split("\n").slice(1), paths(expected).sort(), file);
    rmSync(path);
  }
});

test("collab sources select architecture, standalone consumer, task and delivery regressions", t => {
  const repo = repository(t);
  const tests = [
    "backend-architecture", "backend-architecture-packages", "board-outbox", "monorepo-bots-cli",
    "board-live-migration", "board-sqlite", "board-workspace-registry",
    "property-invariants", "skill-bundle-entries", "task-delivery-batch", "task-digest", "task-handoff", "tasks",
  ].map(name => `test/${name}.test.ts`);
  for (const path of [...tests, "test/cli-cold-start.test.ts"]) repo.write(path, "");
  const base = repo.baseline();
  repo.write("packages/collab/src/delivery/batch.ts", "export {};");
  const result = repo.run("test-changed", "--base", base, "--dry-run");
  assert.equal(result.status, 0, result.output);
  assert.deepEqual(result.stdout.trim().split("\n").slice(1), tests.sort());
});

test("changed tests skip a clean tree and documentation, and reject unknown bases", t => {
  const repo = repository(t);
  const base = repo.baseline();
  const run = () => repo.run("test-changed", "--base", base);
  assert.match(run().output, /no changes/i);
  repo.write("docs/notes.md", "notes");
  const docs = run();
  assert.equal(docs.status, 0, docs.output);
  assert.match(docs.output, /documentation/i);
  assert.equal(repo.run("test-changed", "--base", "unknown-ref").status, 1);
});

test("selection combines staged, unstaged and new files and falls back on shared changes", t => {
  const repo = repository(t);
  repo.write("packages/cli/src/main.ts", "");
  repo.write("test/cli-cold-start.test.ts", "");
  repo.write("test/terminal-scroll.test.ts", 'import "@herdr-bots/board-ui/shared/lib/terminal-scroll";');
  repo.write("test/task-list.test.ts", "");
  const base = repo.baseline();
  repo.write("packages/board-ui/src/space name.tsx", "export const label = 1;");
  repo.git("add", "packages/board-ui");
  repo.write("packages/cli/src/main.ts", "export const command = 2;");
  repo.write("test/new.test.ts", "");
  const preview = () => repo.run("test-changed", "--base", base, "--dry-run");
  const selected = preview();
  assert.equal(selected.status, 0, selected.output);
  assert.match(selected.output, /test\/cli-cold-start.test.ts/);
  assert.match(selected.output, /test\/terminal-scroll.test.ts/);
  assert.match(selected.output, /test\/new.test.ts/);
  assert.doesNotMatch(selected.output, /task-list/);
  repo.write("test/task-list.test.ts", "staged");
  repo.git("add", "test/task-list.test.ts");
  repo.write("test/task-list.test.ts", "");
  assert.match(preview().output, /task-list/);
  for (const file of ["packages/hc/src/codec.ts", "packages/protocol/src/tasks.ts", "test/support/common.ts", "tsconfig.json"]) {
    const path = repo.write(file, "");
    const full = preview();
    assert.equal(full.status, 0, full.output);
    assert.match(full.output, /full test:only/i);
    rmSync(path);
  }
});

test("diff coverage merges repeated DA lines, intersects zero-context hunks and compares unrounded ratios", t => {
  const repo = repository(t);
  const file = "packages/cli/src/space name.ts";
  const original = "export const a = 1;\nexport const b = 1;\n";
  repo.write(file, original);
  const base = repo.baseline();
  const abs = repo.write(file, original.replace("a = 1", "a = 2") + "f();\ng();\nh();\ni();\n// docs\n");
  repo.git("add", file);
  const lcov = repo.write("report.info", [
    `SF:${abs}`, "DA:1,0", "DA:2,0", "DA:3,5", "DA:4,1", "DA:5,0", "DA:6,1", "end_of_record",
    `SF:${file}`, "DA:1,1,checksum", "DA:3,0", "end_of_record",
  ].join("\r\n"));
  const run = (...args: string[]) => repo.run("diff-coverage", "--base", base, "--lcov", lcov, ...args);
  const exact = run();
  assert.equal(exact.status, 0, exact.output);
  assert.match(exact.output, /4\/5/);
  repo.env.DIFF_COVERAGE_THRESHOLD = "80.001";
  assert.equal(run().status, 1);
  assert.equal(run("--threshold", "80").status, 0);
  for (const value of ["NaN", "101", "-1", ""]) assert.equal(run(`--threshold=${value}`).status, 1);
});

test("partial source LCOV cannot hide an executable change in a reported file", t => {
  const repo = repository(t);
  const file = "packages/cli/src/main.ts";
  const original = "export const old = 1;\n";
  repo.write(file, original);
  const base = repo.baseline();
  repo.write(file, original + "export const added = 2;\n");
  const lcov = repo.write("report.info", `SF:${file}\nDA:1,1\nend_of_record\n`);
  const result = repo.run("diff-coverage", "--base", base, "--lcov", lcov);
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /Missing LCOV data.*main.ts:2/);
});

test("empty, deleted and type-only changes need no coverage, unreported new code fails closed", t => {
  const repo = repository(t);
  const file = "packages/board/src/active.ts";
  const removed = repo.write("packages/board/src/removed.ts", "export const gone = 1;\n");
  const base = repo.baseline();
  rmSync(removed);
  const run = (...args: string[]) => repo.run("diff-coverage", "--base", base, ...args);
  assert.match(run().output, /0\/0/);
  repo.write(file, "/**\n * header\n */\nexport interface Item { id: string }\n\n");
  const empty = run();
  assert.equal(empty.status, 0, empty.output);
  assert.match(empty.output, /0\/0/);
  repo.write(file, "export const active = true;\n");
  const lcov = repo.write("report.info", "SF:packages/cli/src/other.ts\nDA:1,1\nend_of_record\n");
  const missing = run("--lcov", lcov, "--threshold", "0");
  assert.equal(missing.status, 1);
  assert.match(missing.output, /Missing LCOV data.*active.ts/);
});

test("diff coverage merges --lcov-dir reports by line OR and stays compatible with --lcov", t => {
  const repo = repository(t);
  const file = "packages/cli/src/main.ts";
  repo.write(file, "export const a = 1;\n");
  const base = repo.baseline();
  repo.write(file, "export const a = 2;\nexport const b = 2;\n");
  const report = repo.write("reports/02.info", `SF:${file}\nDA:1,0\nDA:2,1\nend_of_record\n`);
  repo.write("reports/01.info", `SF:${file}\nDA:1,1\nDA:2,0\nend_of_record\n`);
  const dir = dirname(report);
  const merged = repo.run("diff-coverage", "--base", base, "--lcov-dir", dir);
  assert.equal(merged.status, 0, merged.output);
  assert.match(merged.output, /Diff coverage 2\/2/);
  const both = repo.run("diff-coverage", "--base", base, "--lcov", join(dir, "01.info"), "--lcov-dir", dir);
  assert.equal(both.status, 1, both.output);
  assert.match(both.output, /--lcov/);
});

test("diff coverage --lcov-dir warns for unloaded modules and fails closed on invalid inputs", t => {
  const repo = repository(t);
  const base = repo.baseline();
  repo.write("packages/cli/src/loaded.ts", "export const a = 1;\n");
  const missing = "packages/cli/src/unloaded.ts";
  repo.write(missing, "export const n = 1;\n");
  const dir = dirname(repo.write("loaded-report/parallel.info", "SF:packages/cli/src/loaded.ts\nDA:1,1\nend_of_record\n"));
  const unloaded = repo.run("diff-coverage", "--base", base, "--lcov-dir", dir);
  assert.equal(unloaded.status, 1, unloaded.output);
  assert.match(unloaded.output, /No LCOV record.*unloaded\.ts/);
  assert.match(unloaded.output, /unloaded\.ts uncovered lines 1/);
  assert.match(unloaded.output, /Diff coverage 1\/2/);
  repo.write("empty-lcov/.keep", "");
  repo.write("blank-lcov/report.info", "SF:packages/cli/src/other.ts\nend_of_record\n");
  for (const [dir, pattern] of [
    ["no-such-lcov-dir", /no-such-lcov-dir/],
    ["empty-lcov", /No LCOV \.info/],
    ["blank-lcov", /No LCOV line data/],
  ]) {
    const result = repo.run("diff-coverage", "--base", base, "--lcov-dir", dir);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, pattern);
    assert.doesNotMatch(result.output, /Diff coverage /);
  }
  const partialDir = dirname(repo.write("partial-lcov/report.info", "SF:packages/cli/src/loaded.ts\nDA:1,1\nend_of_record\n"));
  repo.write("packages/cli/src/loaded.ts", "export const a = 1;\nexport const b = 2;\n");
  const partial = repo.run("diff-coverage", "--base", base, "--lcov-dir", partialDir);
  assert.equal(partial.status, 1, partial.output);
  assert.match(partial.output, /Missing LCOV data.*loaded\.ts:2/);
});

test("native coverage honors explicit TMPDIR and removes collector and map directories", t => {
  const repo = nativeRepository(t);
  const temp = mkdtempSync(join(tmpdir(), "diff-coverage-tmp-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  repo.env.TMPDIR = temp;
  repo.write("packages/cli/src/helper.ts", "export const active = 1;\n");
  repo.write("test/cli-standalone.test.ts", 'import "../packages/cli/src/helper.ts";\n');
  const result = repo.coverage("--threshold", "0");
  assert.equal(result.status, 0, result.output);
  assert.deepEqual(readdirSync(temp).filter(name => /^diff-(?:coverage|maps)-/.test(name)), []);
  repo.env.TMPDIR = join(temp, "missing");
  const invalid = repo.coverage("--threshold", "0");
  assert.equal(invalid.status, 1, invalid.output);
  assert.match(invalid.output, /missing/);
});

function nativeRepository(t: TestContext) {
  const repo = repository(t);
  for (const file of readdirSync(import.meta.dirname)) {
    if (file.endsWith(".test.ts")) repo.write(`test/${file}`, "");
  }
  repo.write("test/support/isolated-env.mjs", readFileSync(join(import.meta.dirname, "support/isolated-env.mjs"), "utf8"));
  repo.write("scripts/tmpdir.mjs", readFileSync(join(import.meta.dirname, "../scripts/tmpdir.mjs"), "utf8"));
  repo.write("package.json", '{"type":"module"}');
  const base = repo.baseline();
  return { ...repo, coverage: (...args: string[]) => repo.run("diff-coverage", "--base", base, ...args) };
}

test("native coverage counts changed lines in unloaded modules as uncovered", t => {
  const repo = nativeRepository(t);
  repo.write("packages/cli/src/loaded.ts", "export const a = 1;\nexport const b = 2;\nexport const c = 3;\nexport const d = 4;\n");
  repo.write("test/cli-standalone.test.ts", 'import "../packages/cli/src/loaded.ts";\n');
  const missing = "packages/cli/src/unloaded.ts";
  repo.write(missing, "export type Count = number;\nexport const n: Count = 1;\n");
  const exact = repo.coverage();
  assert.equal(exact.status, 0, exact.output);
  assert.match(exact.output, /No LCOV record.*unloaded.ts/);
  assert.match(exact.output, /unloaded.ts uncovered lines 2/);
  assert.match(exact.output, /Diff coverage 4\/5 .*threshold 80%/);
  repo.write(missing, "export const n = 1;\nexport const m = 2;\n");
  const below = repo.coverage();
  assert.equal(below.status, 1, below.output);
  assert.match(below.output, /Diff coverage 4\/6 /);
});

test("native coverage rejects a run with no line data even at a zero threshold", t => {
  const repo = nativeRepository(t);
  repo.write("packages/cli/src/unloaded.ts", "export const n = 1;\n");
  const result = repo.coverage("--threshold", "0");
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /No LCOV line data/);
  assert.doesNotMatch(result.output, /Diff coverage /);
});

test("native collection preserves isolated runner phases and fails if a selected test fails", t => {
  const repo = nativeRepository(t);
  repo.write("packages/cli/src/helper.ts", "export const active = 1;\nexport function unused() {\n  return 42;\n}\n");
  repo.write("test/cli-standalone.test.ts", 'import "../packages/cli/src/helper.ts";\n');
  const run = () => repo.coverage("--threshold", "0");
  const result = run();
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /Diff coverage \d+\/3/);
  assert.match(result.output, /serial: [1-9]/);
  repo.write("test/local-cli-e2e.test.ts", 'throw new Error("selected test failed");');
  const failure = run();
  assert.equal(failure.status, 1, failure.output);
  assert.match(failure.output, /selected test failed/);
  assert.doesNotMatch(failure.output, /Diff coverage /);
});

test("TSX type edits next to live JSX do not require coverage", t => {
  const repo = repository(t);
  const file = "packages/board-ui/src/view.tsx";
  const initial = "type Props = {\n  count: number;\n};\nexport const View = (p: Props) => <span>{p.count}</span>;\n";
  repo.write(file, initial);
  const base = repo.baseline();
  repo.write(file, initial.replace("number", "number | string"));
  const result = repo.run("diff-coverage", "--base", base);
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /0\/0/);
});

test("dist coverage uses the compiler map for erased types and rejects stale builds", t => {
  const repo = repository(t);
  repo.write("packages/cli/tsconfig.json", JSON.stringify({
    compilerOptions: { rootDir: "src", outDir: "dist", target: "ES2022", module: "ESNext", composite: true },
    include: ["src/**/*.ts"],
  }));
  const file = "packages/cli/src/answer.ts";
  const original = "export const earlier = 1;\n";
  repo.write(file, original);
  const base = repo.baseline();
  repo.write(file, original + "export type Count = number;\nexport const answer: Count = 42;\n");
  const built = "packages/cli/dist/answer.js";
  repo.write(built, "export const earlier = 1;\nexport const answer = 42;\n");
  const lcov = repo.write("report.info", `SF:${built}\nDA:1,0\nDA:2,1\nend_of_record\n`);
  const run = () => repo.run("diff-coverage", "--base", base, "--lcov", lcov);
  const result = run();
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /1\/1/);
  repo.write("report.info", `SF:${built}\nDA:1,1\nend_of_record\n`);
  const partial = run();
  assert.equal(partial.status, 1, partial.output);
  assert.match(partial.output, /Missing LCOV data.*answer.ts:3/);
  repo.write(built, "export const earlier = 1;\n");
  const stale = run();
  assert.equal(stale.status, 1);
  assert.match(stale.output, /Stale build/);
});

test("audit identifies each added bypass and leak in the index without exposing the source", t => {
  const { write, baseline, audit } = repository(t);
  const lines = [
    ...["skip", "only"].map(method => `test.${method}('case', fn)`),
    `test('case', { todo: ${true} }, fn)`,
    `// eslint-${"disable"}-next-line`,
    ...["ignore", "expect-error", "nocheck"].map(tag => `// @ts-${tag}`),
    ...["any", "unknown as T"].map(type => `const value = input as ${type}`),
    ...["home", "Users"].map(dir => `/${dir}/private-user/app`),
    ["C:", "Users", "private-user", "app"].join("\\"),
    ...["internal", "lan", "local"].map(suffix => `https://secret.${suffix}/api`),
    ...["10.0", "172.16", "192.168"].map(prefix => `${prefix}.4.5`),
    ...["64.0.0", "127.255.255"].map(suffix => `100.${suffix}`),
  ];
  const file = "test/with spaces.test.ts";
  write(file, lines.join("\n"));
  baseline();
  write(file, "test('case', fn)");
  const result = audit(1, "--staged");
  assert.deepEqual(result.violations.map(({ line }) => line), lines.map((_, i) => i + 1));
  assert.equal(result.violations[0].file, file);
  assert.doesNotMatch(JSON.stringify(result), /private-user|secret/);
});

test("lint terms and quoted examples are data while suppression directives are violations", t => {
  const { write, baseline, audit } = repository(t);
  const term = ["eslint", "disable"].join("-");
  const tag = ["@ts", "ignore"].join("-");
  write("eslint.config.mjs", [
    `const rules = { "no-warning-comments": ["error", { terms: ["${term}"] }] };`,
    `const example = "// ${term}-line";`,
    `const note = "${tag}";`,
    `/* ${term} no-console */`,
    `run(); // ${term}-line`,
    `// ${tag}`,
  ].join("\n"));
  baseline();
  const { violations } = audit(1, "--staged");
  assert.deepEqual(violations.map(({ line }) => line), [4, 5, 6]);
});

test("base compares actual limits and lint levels, including deleted rules and repeated limits", t => {
  const { write, baseline, audit } = repository(t);
  const limits = "test/architecture.test.ts";
  const config = "eslint.config.mjs";
  write(limits, [
    "const MAX_LINES = 500;", "const TOTAL_LIMIT = 92_000;", "assert.ok(lines <= 500);",
    "assert.ok(lines <= 400);", "assert.ok(size < 900_000);", "const MANUAL_MAX_BYTES = 92000;",
  ].join("\n"));
  write(config, `const rules = {
    "no-duplicate-imports": "error",
    "@typescript-eslint/no-explicit-any": 2,
    complexity: ["error", 10],
    "max-depth": ["error", 4],
  };`);
  const base = baseline();
  write(limits, [
    "const MAX_LINES = 501;", "const TOTAL_LIMIT = 93000;", "assert.ok(lines <= 500);",
    "assert.ok(lines <= 401);", "assert.ok(size <= 900_000);", "const MANUAL_MAX_BYTES = 100000;",
  ].join("\n"));
  write(config, `const rules = {
    "no-duplicate-imports": "warn",
    complexity: ["error", 11],
    "max-depth": [0, 4],
  };`);
  const result = audit(1, "--base", base);
  assert.equal(result.violations.length, 9, JSON.stringify(result));
  assert.ok(result.violations.every(({ rule }) => rule.includes("relaxed")));
  assert.deepEqual(audit(0, "--base", base, "--staged").violations, []);
});

test("bundle ratios and per-document budgets need a fresh, local justification", t => {
  const { write, baseline, audit } = repository(t);
  const file = "test/budgets.test.ts";
  const writeBudgets = (bytes: string, ratio: number, lineRule: string) => write(file, [
    `const fileLimits = { "AGENTS.md": ${bytes} };`,
    `assert.ok(bytes < baselineColdBytes * ${ratio});`,
    lineRule,
  ].join("\n"));
  writeBudgets("10_500", 0.75, "const MAX_LINES = 500; // audit:allow-relaxation previous revision");
  const base = baseline();
  writeBudgets("11_000", 0.8, "const MAX_LINES = 501; // audit:allow-relaxation previous revision");
  assert.equal(audit(1, "--base", base).violations.length, 3);
  writeBudgets("10500", 0.7, "const MAX_LINES = 501; // audit:allow-relaxation approved in ADR 123");
  assert.deepEqual(audit(0, "--base", base).violations, []);
});

test("removing a hashed chunk does not relax a guard and new bundles still get leak checks", t => {
  const { write, baseline, audit } = repository(t);
  const root = "skills/herdr-bots/scripts/chunks/";
  const old = write(root + "chunk-OLD.mjs", "if(x.length<3)return y;");
  write("packages/demo/src/list.ts", "if (items.length < 3) run();");
  const base = baseline();
  rmSync(old);
  write(root + "chunk-NEW.mjs", `const origin = 'https://api.${"local"}/';`);
  write("packages/demo/src/list.ts", "if (items.length < 4) run();");
  baseline();
  assert.deepEqual(audit(1, "--base", base).violations, [
    { file: root + "chunk-NEW.mjs", line: 1, rule: "private host" },
  ]);
});

test("net changes, deleted assertions and nontrivial eight-line clones are advisory", t => {
  const { write, baseline, audit } = repository(t);
  const original = `test.${"skip"}('old', fn)`;
  write("test/a.ts", `${original}\nassert.equal(actual, expected);\nassert(value);`);
  const base = baseline();
  const block = Array.from({ length: 8 }, (_, i) => `run(${i});`).join("\n");
  write("test/a.ts", `${original}\n${block}`);
  write("test/b.ts", block.replaceAll("run", "  run"));
  write("test/c.ts", block.split("\n").slice(1).join("\n"));
  write("test/d.ts", "}\n".repeat(16).trim());
  baseline();
  const result = audit(0, "--base", base);
  assert.equal(result.added, 39);
  assert.equal(result.deleted, 2);
  assert.equal(result.net, 37);
  assert.equal(result.deletedAssertions, 2);
  assert.deepEqual(result.clones, [{
    original: { file: "test/a.ts", line: 2 }, duplicate: { file: "test/b.ts", line: 1 }, lines: 8,
  }]);
});

test("unused exports reflect staged named imports, aliases and re-exports in package sources", t => {
  const { write, baseline, audit } = repository(t);
  const file = "packages/demo/src/api.ts";
  write(file, [
    "export const live = 123;", "export type Shape = string;", "export function dead() {}",
    "const local = 1;", "export { local as through };",
  ].join("\n"));
  write("packages/demo/src/view.tsx", `import { live as use, type Shape } from "./api.js";
export { through } from "./api.js";`);
  write("packages/demo/test/mock.ts", 'import { dead } from "../src/api.js";');
  baseline();
  write("packages/demo/src/view.tsx", 'import { dead } from "./api.js";');
  const result = audit(0, "--staged");
  assert.deepEqual(result.unusedExports, [{ file, name: "dead" }]);
});

test("lint helper arguments and default depth guard each file group, including multiline overrides", t => {
  const { write, baseline, audit } = repository(t);
  const file = "eslint.config.mjs";
  const source = `function limits(files, complexity, lines, depth = 5) {
    return { files, rules: { complexity: ["error", complexity], "max-depth": ["error", depth],
      "max-lines-per-function": ["error", lines] } };
  }
  export default [
    limits(["packages/*/src/**/*.{ts,tsx}"], 50, 250),
    limits(["scripts/**/*.{mjs,ts}"], 35, 180),
    limits(["packages/board/src/server/core.ts",
      "packages/board-ui/src/shared/lib/terminal-stream.ts"], 30, 150, 6),
  ];`;
  write(file, source);
  const base = baseline();
  const weaker = source.replace("depth = 5", "depth = 6").replace("50, 250", "51, 251").replace("150, 6", "150, 7");
  write(file, weaker);
  const { violations } = audit(1, "--base", base);
  assert.deepEqual(violations.map(({ line }) => line).sort(), [1, 6, 6, 9]);
  write(file, source.replace("50, 250),", "49, 251), // audit:allow-relaxation ADR 123"));
  assert.deepEqual(audit(0, "--base", base).violations, []);
});

test("error-level lint rules retain the double assertion selector and comment bans", t => {
  const { write, baseline, audit } = repository(t);
  const file = "eslint.config.mjs";
  const selector = "TSAsExpression > TSAsExpression";
  const rules = `const rules = {
    "no-restricted-syntax": ["error", "${selector}"],
    "@typescript-eslint/ban-ts-comment": ["error", {
      "ts-ignore": true, "ts-expect-error": true, "ts-nocheck": true,
    }],
  };`;
  write(file, rules);
  const base = baseline();
  const weaker = rules.replace(`, "${selector}"`, "").replace('"ts-expect-error": true', '"ts-expect-error": false');
  write(file, weaker);
  assert.deepEqual(audit(1, "--base", base).violations, [
    { file, line: 2, rule: "relaxed no-restricted-syntax" },
    { file, line: 4, rule: "relaxed ts-expect-error" },
  ]);
  write(file, weaker.replace('["error"],', '["error"], // audit:allow-relaxation ADR 123'));
  assert.deepEqual(audit(1, "--base", base).violations, [{ file, line: 4, rule: "relaxed ts-expect-error" }]);
});

test("a later lint override cannot silently downgrade an unchanged rule", t => {
  const { write, baseline, audit } = repository(t);
  const config = "eslint.config.mjs";
  const first = `{ rules: { "no-restricted-syntax": "error" } }`;
  write(config, `export default [${first}];`);
  const base = baseline();
  write(config, `export default [${first},
    { files: ["test/**"], rules: { "no-restricted-syntax": "off" } }];`);
  assert.deepEqual(audit(1, "--base", base).violations, [
    { file: config, line: 2, rule: "relaxed no-restricted-syntax" },
  ]);
});

test("member reads are distinct from private hosts in strings, comments and URLs", t => {
  const { write, baseline, audit } = repository(t);
  const host = ["node", "local"].join(".");
  write("packages/sample/src/context.ts", [
    `const mode = ${host} ? "here" : "there";`,
    `if (${host}) run();`,
    `const label = "display" + request.${host};`,
    "const name = `${" + host + "}`;",
    `const address = "${host}";`,
    `const origin = 'https://api.${host}:8443/';`,
    "const message = `connect to " + host + "`;",
    `// connect to ${host}`,
  ].join("\n"));
  write("docs/hosts.md", `Use ${host} for development.`);
  baseline();
  const { violations } = audit(1, "--staged");
  assert.deepEqual(violations.map(({ line }) => line), [1, 5, 6, 7, 8]);
});

test("bundle templates distinguish local workspace directories from network endpoints", t => {
  const { write, baseline, audit } = repository(t);
  const [bots, teams] = ["bots", "teams"].map(name => `${name}.local`);
  const member = ["m", "local"].join(".");
  write("skills/herdr-bots/scripts/bots.mjs", [
    "log(`start",
    "end`);if(" + member + ")run(`ok`);",
    "if (/^https?:\\/\\//.test(url)) list.find(i => !" + ["i", "internal"].join(".") + ");",
    `const dirs = new Set(["bots", "${bots}", "teams", "${teams}"]);`,
    `const dir = join(root, "${bots}");`,
    `log("Create a private team in ${teams}/");`,
    `fetch("https://${teams}/");`,
    `const endpoint = "${bots}:8443";`,
  ].join("\n"));
  baseline();
  const { violations } = audit(1, "--staged");
  assert.deepEqual(violations.map(({ line }) => line), [7, 8]);
});

test("ordinary local workspace files, public addresses and similar identifiers remain valid", t => {
  const { write, baseline, audit } = repository(t);
  write("docs/guide.md", [
    [".herdr-bots/teams", "local/demo/AGENTS.local.md"].join("."),
    "https://example.org 127.0.0.1 172.32.1.1 192.0.2.1 203.0.113.5",
    ...["63.255.255", "128.0.0"].map(suffix => `100.${suffix}`),
  ].join("\n"));
  write("test/plan.ts", "const names = rows.skipped.map(row => row.onlyName);");
  baseline();
  assert.deepEqual(audit(0, "--staged").violations, []);
});
