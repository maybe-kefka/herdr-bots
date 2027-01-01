import { globSync } from "node:fs";
import { join, relative } from "node:path";

// Run shared hc and timing-sensitive checks after the isolated workers finish.
// Fake-hc-only cases live in fast files (board-hc-framed, exec-jobs-hc,
// launch-config, exec-stop-local) and mixed files keep their live hc checks here.
const serialNames = [
  "board-tui-smoke.test.ts", // Drives interactive hc terminals.
  "board-server.test.ts", // Streams live hc framed sessions through attach and the Board.
  "pi-faux-boundaries.test.ts", // Exercise live hc launch, delivery and cleanup across faux sessions.
  "pi-faux-durable-e2e.test.ts",
  "pi-faux-liveness.test.ts",
  "pi-faux-mesh.test.ts",
  "pi-faux-scenarios.test.ts",
  "pi-faux-tasks-e2e.test.ts",
  "collab-e2e.test.ts", // Mutates labels and closes live terminal trees.
  "exec-faux-lifecycle.test.ts", // Drives a live faux parent and its hc jobs.
  "exec-stop.test.ts", // Stops live hc jobs and checks labels, signals and terminal cleanup.
  "exec-jobs-hint-real-hc.test.ts", // Drives live hc owners and jobs to verify [JOB_HINT] intervals and exit cleanup.
  "local-cli-e2e.test.ts", // Drives live delivery watchers and terminal cleanup.
];
const e2eNames = [
  ...serialNames,
  "skill-bundle.test.ts", // Builds the full skill bundle from a copied dependency tree.
  "skill-package.test.ts", // Runs offline global npm installs and packed tarball lifecycles.
];
const fromTest = name => join("test", name);

export const serialTests = serialNames.map(fromTest);
export const e2eTests = e2eNames.map(fromTest);

export function discoverTests() {
  return globSync(["test/*.test.ts", "packages/board/test/*.test.mjs"], { withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(".", join(entry.parentPath, entry.name))).sort();
}

export function validateSuites(files) {
  for (const name of serialTests) {
    if (!files.includes(name)) throw new Error(`Missing serial test: ${name}`);
  }
  for (const name of e2eTests) {
    if (!files.includes(name)) throw new Error(`Missing e2e test: ${name}`);
  }
  for (const name of serialTests) {
    if (!e2eTests.includes(name)) throw new Error(`Serial test not in e2e suite: ${name}`);
  }
}

export function selectSuite(files, suite) {
  if (suite === undefined) return files;
  if (suite !== "fast" && suite !== "e2e") throw new Error(`Unknown test suite: ${suite}`);
  const e2e = new Set(e2eTests);
  return files.filter(name => e2e.has(name) === (suite === "e2e"));
}
