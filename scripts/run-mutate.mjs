import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";
import { relative, sep } from "node:path";
import { incrementalFile } from "../stryker.config.mjs";

function isCoreSource(file) {
  return /^packages\/(?:hc|protocol|board|bots|collab)\/src\/[\w./-]+\.ts$/.test(file) && !file.endsWith(".d.ts")
    && lstatSync(file, { throwIfNoEntry: false })?.isFile();
}

function targets(args) {
  if (!args.length) {
    const diff = execFileSync("git", ["diff", "--name-only", "-z", "--diff-filter=ACMR", "HEAD", "--", "packages"], { encoding: "utf8" });
    return diff.split("\0").filter(isCoreSource);
  }
  const files = args.map(file => relative(".", file).split(sep).join("/"));
  for (const file of files) {
    if (!isCoreSource(file)) throw new Error(`Expected a core TypeScript source file, received ${file}`);
  }
  return [...new Set(files)];
}

const mutate = targets(process.argv.slice(2));
if (!mutate.length) {
  console.log("No changed core source files to mutate.");
} else {
  console.log(`Mutating ${mutate.join(", ")}`);
  const { Stryker } = await import("@stryker-mutator/core");
  await new Stryker({ mutate, incrementalFile: incrementalFile(mutate) }).runMutationTest();
}
