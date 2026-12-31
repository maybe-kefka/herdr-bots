import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { SourceMap } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { changes, git, runTests } from "./changed-tests.mjs";
import { ensureTmpdir } from "./tmpdir.mjs";

ensureTmpdir();

function collect(files) {
  const coverageDir = mkdtempSync(join(tmpdir(), "diff-coverage-"));
  try {
    runTests(files, { coverageDir });
    return readdirSync(coverageDir).map(name => readFileSync(join(coverageDir, name), "utf8")).join("\n");
  } finally {
    rmSync(coverageDir, { recursive: true, force: true });
  }
}

function executableLines(file) {
  const source = readFileSync(file, "utf8");
  const code = source.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, comment => comment.replace(/[^\n]/g, ""));
  return code.split("\n").map(line => !/^\s*(?:$|\/\/|[{};,]+\s*$)/.test(line));
}

function changedSources({ tree, files, untracked }) {
  const sources = new Map();
  for (const file of files) {
    if (!/^packages\/[^/]+\/src\/.*\.[cm]?[jt]sx?$/.test(file) || file.endsWith(".d.ts") || !existsSync(file)) continue;
    const executable = executableLines(file);
    const lines = new Set();
    if (untracked.has(file)) {
      executable.forEach((code, index) => { if (code) lines.add(index + 1); });
    } else {
      const patch = git("--literal-pathspecs", "diff", "--no-ext-diff", "--no-renames", "--unified=0", tree, "--", file);
      for (const [, start, count = "1"] of patch.matchAll(/^@@ -[\d,]+ \+(\d+)(?:,(\d+))? @@/gm)) {
        for (let i = Number(start); i < Number(start) + Number(count); i++) {
          if (executable[i - 1]) lines.add(i);
        }
      }
    }
    if (lines.size) sources.set(file, lines);
  }
  return sources;
}

function readLcovDir(dir) {
  let names;
  try {
    names = readdirSync(dir).filter(name => name.endsWith(".info")).sort();
  } catch (error) {
    throw new Error(`Cannot read LCOV directory ${dir}: ${error instanceof Error ? error.message : error}`);
  }
  if (!names.length) throw new Error(`No LCOV .info files in ${dir}`);
  return names.map(name => readFileSync(join(dir, name), "utf8")).join("\n");
}

function parseLcov(text) {
  const records = new Map();
  let hits;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("SF:")) {
      const raw = line.slice(3);
      const file = relative(".", raw.startsWith("file:") ? fileURLToPath(raw) : raw).replaceAll("\\", "/");
      hits = records.get(file) ?? new Map();
      records.set(file, hits);
    } else if (line.startsWith("DA:")) {
      const match = /^DA:([1-9]\d*),(\d+)(?:,.*)?$/.exec(line);
      if (!hits || !match) throw new Error(`Invalid LCOV line ${line}`);
      const number = Number(match[1]);
      hits.set(number, hits.get(number) || Number(match[2]) > 0);
    } else if (line === "end_of_record") hits = undefined;
  }
  return records;
}

// Re-emit with the workspace compiler. Derive executable lines from the entire
// mapping before looking at DA records so incomplete reports cannot shrink the diff.
function compileMaps(pkg, files, output) {
  const root = `packages/${pkg}`;
  const inputs = existsSync(`${root}/tsconfig.json`)
    ? ["--project", root, "--tsBuildInfoFile", join(output, "tsconfig.tsbuildinfo"), "--incremental"]
    : ["--rootDir", `${root}/src`, "--target", "ES2022", "--module", "ESNext", "--jsx", "react-jsx", "--noResolve", ...files];
  execFileSync(process.execPath, [
    join(import.meta.dirname, "../node_modules/typescript/bin/tsc"), "--sourceMap", "--noCheck", "--outDir", output, ...inputs,
  ], { stdio: "inherit" });
}

function javascript(file) {
  return readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(/\n\/\/# sourceMappingURL=.*\s*$/, "\n");
}

function generatedLines(emitted, changed) {
  const map = new SourceMap(JSON.parse(readFileSync(`${emitted}.map`, "utf8")));
  const code = javascript(emitted);
  const lines = new Map();
  for (const [row, text] of code.split("\n").entries()) {
    // One generated line can span multiple TS/TSX lines, and vice versa.
    for (let column = 0; column < text.length; column++) {
      const entry = map.findEntry(row, column);
      const original = entry.originalLine + 1;
      if (entry.generatedLine !== row || entry.generatedColumn !== column || !changed.has(original)) continue;
      if (!lines.has(original)) lines.set(original, new Set());
      lines.get(original).add(row + 1);
    }
  }
  return { code, lines };
}

function mapSources(sources) {
  const mappings = new Map();
  const typed = [...sources.keys()].filter(file => /\.[cm]?tsx?$/.test(file));
  for (const [pkg, files] of Map.groupBy(typed, file => file.split("/")[1])) {
    const output = mkdtempSync(join(tmpdir(), "diff-maps-"));
    try {
      compileMaps(pkg, files, output);
      for (const file of files) {
        const js = file.slice(`packages/${pkg}/src/`.length).replace(/tsx?$/, "js");
        const mapping = generatedLines(join(output, js), sources.get(file));
        if (!mapping.lines.size) sources.delete(file);
        else {
          sources.set(file, new Set(mapping.lines.keys()));
          mappings.set(file, { ...mapping, dist: `packages/${pkg}/dist/${js}` });
        }
      }
    } finally {
      rmSync(output, { recursive: true, force: true });
    }
  }
  return mappings;
}

function mapDistRecords(mappings, records) {
  for (const [file, { dist, code, lines }] of mappings) {
    const generated = records.get(dist);
    if (!generated) continue;
    if (code !== javascript(dist)) throw new Error(`Stale build for ${dist}. Run npm run build and collect coverage again.`);
    const hits = records.get(file) ?? new Map();
    for (const [original, rows] of lines) {
      for (const row of rows) {
        if (generated.has(row)) hits.set(original, hits.get(original) || generated.get(row));
      }
    }
    records.set(file, hits);
  }
}

// Native LCOV omits modules that the runner never loaded separately. A source
// or mapped dist record still has to account for every changed executable line.
function countUnloadedModules(sources, records) {
  if (![...records.values()].some(hits => hits.size)) throw new Error("No LCOV line data collected");
  for (const [file, lines] of sources) {
    if (records.has(file)) continue;
    console.warn(`No LCOV record for ${file}. Counting all changed executable lines as uncovered.`);
    records.set(file, new Map([...lines].map(line => [line, false])));
  }
}

function report(sources, records, threshold) {
  let covered = 0;
  let total = 0;
  for (const [file, lines] of sources) {
    const hits = records.get(file);
    const missed = [];
    for (const line of lines) {
      if (!hits?.has(line)) throw new Error(`Missing LCOV data for ${file}:${line}`);
      total++;
      if (hits.get(line)) covered++;
      else missed.push(line);
    }
    if (missed.length) console.log(`${file} uncovered lines ${missed.join(", ")}`);
  }
  if (!total) return console.log("Diff coverage 0/0. No changed executable lines.");
  const percent = 100 * covered / total;
  console.log(`Diff coverage ${covered}/${total} (${percent.toFixed(2)}%), threshold ${threshold}%`);
  if (percent < threshold) process.exitCode = 1;
}

const { values } = parseArgs({ options: {
  base: { type: "string" }, lcov: { type: "string" }, "lcov-dir": { type: "string" }, threshold: { type: "string" },
} });
if (values.lcov !== undefined && values["lcov-dir"] !== undefined) {
  throw new Error("--lcov and --lcov-dir are mutually exclusive");
}
const raw = values.threshold ?? process.env.DIFF_COVERAGE_THRESHOLD ?? "80";
if (!/^\d+(?:\.\d+)?$/.test(raw) || Number(raw) > 100) throw new Error("Threshold must be a percentage from 0 to 100");
const diff = changes(values.base);
const sources = changedSources(diff);
const mappings = mapSources(sources);
const externalDir = values["lcov-dir"];
const collected = values.lcov === undefined && externalDir === undefined;
let records = new Map();
if (!sources.size) {
  if (externalDir !== undefined) {
    records = parseLcov(readLcovDir(externalDir));
    if (![...records.values()].some(hits => hits.size)) throw new Error("No LCOV line data collected");
  }
} else if (collected) records = parseLcov(collect(diff.files));
else if (externalDir !== undefined) records = parseLcov(readLcovDir(externalDir));
else records = parseLcov(readFileSync(values.lcov, "utf8"));
mapDistRecords(mappings, records);
if ((collected || externalDir !== undefined) && sources.size) countUnloadedModules(sources, records);
report(sources, records, Number(raw));
