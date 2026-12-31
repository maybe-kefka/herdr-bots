import { execFileSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ensureTmpdir } from "./tmpdir.mjs";

ensureTmpdir();

export function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
}

export function changes(base = "HEAD") {
  const tree = git("rev-parse", "--verify", "--end-of-options", `${base}^{tree}`).trim();
  const staged = git("diff", "--cached", "--name-only", "--no-renames", "-z", tree, "--");
  const tracked = git("diff", "--name-only", "--no-renames", "-z", "--");
  const untracked = git("ls-files", "--others", "--exclude-standard", "-z");
  const files = [...new Set((staged + tracked + untracked).split("\0").filter(Boolean))];
  return { tree, files, untracked: new Set(untracked.split("\0")) };
}

// hc and protocol are shared foundations. Unknown paths and build inputs also use the full runner.
const suites = new Map([
  ["board-ui", /(?:-ui\.|^test\/(?:board-ui|terminal-|board-markdown|board-popover|board-fs-context-menu))/],
  ["board", /^(?:packages\/board\/test\/|test\/(?:board-|task|collab-|terminal-|run-board|pi-faux-))/],
  ["collab", /^test\/(?:backend-architecture|monorepo-bots-cli|skill-bundle|property-invariants|board-(?:outbox|sqlite|live-migration|workspace-registry)|task|collab-)/],
  ["cli", /^test\/(?:cli-|entry\.|local-cli|permissions-and-cli|session-manual|setup-|pi-faux-)/],
  ["bots", /^test\/(?:bots-|cli-|config-|runner-|session-|team|spawn-|pi-faux-|collab-|exec-|local-|role-|skills-|workspace-|global-)/],
]);

const guides = /^(?:README(?:\.en)?|AGENTS)\.md$/;
const distribution = /^(?:assets|skills\/herdr-bots)\//;

function selectTests(files) {
  const inputs = files.filter(file => guides.test(file) || !/^(docs\/|[^/]+\.md$)/i.test(file));
  if (!inputs.length) return [];
  const tests = globSync(["test/*.test.ts", "packages/board/test/*.test.mjs"]).map(file => file.replaceAll("\\", "/"));
  const selected = new Set();
  const packages = new Set();
  for (const file of inputs) {
    if (guides.test(file) || distribution.test(file)) {
      const contracts = tests.filter(test => /^test\/(?:global-docs|task-guidance)\.test\.ts$/.test(test)
        || (distribution.test(file) && /^test\/skill-(?:package|bundle[^/]*)\.test\.ts$/.test(test)));
      if (!contracts.length) return null;
      for (const test of contracts) selected.add(test);
    } else if (tests.includes(file)) selected.add(file);
    else {
      const pkg = /^packages\/([^/]+)\/src\//.exec(file)?.[1];
      if (!suites.has(pkg)) return null;
      packages.add(pkg);
    }
  }
  for (const pkg of packages) {
    const reference = new RegExp(`(?:@herdr-bots|packages)/${pkg}(?:/|["'\x60])`);
    const affected = tests.filter(test => suites.get(pkg).test(test) || reference.test(readFileSync(test, "utf8")));
    if (!affected.length) return null;
    for (const name of affected) selected.add(name);
  }
  return [...selected].sort();
}

export function runTests(files, { preview, coverageDir } = {}) {
  const selected = selectTests(files);
  if (!selected) console.log("Running full test:only suite.");
  else if (selected.length) console.log(`Selected ${selected.length} tests:\n${selected.join("\n")}`);
  else return console.log(files.length ? "Documentation only. Skipping tests." : "No changes. Skipping tests.");
  if (preview) return;
  const flags = coverageDir ? ["--lcov-dir", coverageDir] : [];
  execFileSync(process.execPath, [join(import.meta.dirname, "run-tests.mjs"), ...flags, ...(selected ?? [])], { stdio: "inherit" });
}
