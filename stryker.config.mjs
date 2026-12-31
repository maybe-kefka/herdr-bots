import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";

// Select the in-process cases from mixed suites. Live hc, CLI bundles and servers stay outside the run.
const suites = {
  "board-hc-framed": ["frame encoder/decoder"],
  "board-sqlite": [
    "store migration: ", "first open after archive interruption", "verification failure rolls back",
    "changed metadata with the same identity",
  ],
  "property-invariants": ["HC resize frames"],
  "subject-contract": ["inspectContextSubjectDir", "bot skill paths"],
  "unified-config": ["unified config inherits", "config requires scoped"],
  "task-delivery-batch": [
    "mixed input preserves", "consecutive follow-ups compact", "only the latest active reminder",
    "inactive tasks share", "only a live, pending attempt",
  ],
  "task-timeline-model": ["a resident owner gets", "per-task owners and bound"],
  "task-worker-blocks": ["the last answer", "replacement and Owner", "late Worker reports", "handoff fences", "only a formal Owner"],
};

const testFiles = Object.keys(suites).map(name => `test/${name}.test.ts`);

// Stryker retains out-of-scope mutants, and the command runner cannot detect changes to individual tests.
export function incrementalFile(targets) {
  const key = createHash("sha256").update(JSON.stringify(targets.toSorted()));
  for (const file of [import.meta.filename, ...testFiles, ...globSync("test/support/*.{ts,mjs}").sort()]) {
    key.update(readFileSync(file));
  }
  return `.scratch/stryker/${key.digest("hex")}.json`;
}

export default {
  testRunner: "command",
  commandRunner: {
    command: [
      "node --import ./test/support/isolated-env.mjs --test --experimental-test-isolation=none",
      `--test-name-pattern="^(${Object.values(suites).flat().join("|")})"`,
      ...testFiles,
    ].join(" "),
  },
  coverageAnalysis: "off",
  symlinkNodeModules: false,
  buildCommand: "node scripts/build-mutation.mjs",
  ignorePatterns: ["dist", ".scratch", ".herdr-bots", ".worktrees", ".benchmark", "reports", "skills/herdr-bots/scripts"],
  concurrency: 4,
  incremental: true,
  incrementalFile: ".scratch/stryker/default.json",
  reporters: ["clear-text", "json"],
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
};
