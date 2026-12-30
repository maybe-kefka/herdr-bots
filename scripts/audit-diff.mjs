import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { unusedExports } from "./audit-exports.mjs";
import { relaxedGates } from "./audit-gates.mjs";

const checks = [
  ["test selection", /\.\s*(?:skip|only)\b|\b(?:todo|skip|only)["']?\s*:\s*true\b/],
  ["unsafe cast", /\bas\s+(?:any|unknown\s+as)\b/],
  ["private path", /\/(?:home|Users)\/[\w.-]+|\/root\/|[a-z]:[\\/]+Users[\\/]+[\w.-]+/i],
  ["private address", /\b(?:10\.\d{1,3}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])|172\.(?:1[6-9]|2\d|3[01])|192\.168)(?:\.\d{1,3}){2}\b/],
];

const privateHost = /(?<![^/]\/)(?<![\w.-])(?:[\w-]+\.)+(?:internal|corp|lan|local|intranet|private|ts\.net)(?![\w.-])/i;
const hostMatches = new RegExp(privateHost, "gi");
// Bare workspace directory names are also valid DNS labels. Retain URL,
// user@host and host:port forms, including endpoints with those names.
const workspaceDirectory = /(?<![\w./@-])(?:bots|teams)\.local(?=[/\\\s"'`]|$)/g;

const text = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\/.*|\/\*.*?\*\/|\/\*.*|^\+\s*\*.*/g;

function suppression(raw) {
  if (!/eslint[-]disable|@ts-/.test(raw)) return;
  for (const [token] of raw.matchAll(text)) {
    if (/^(?:\/[/ *]+|\+\s*\*)\s*eslint[-]disable\b/.test(token)) return "disabled lint rule";
    if (/^(?:\/[/ *]+|\+\s*\*)\s*@ts-(?:ignore|expect-error|nocheck)\b/.test(token)) return "suppressed type check";
  }
}

function leaksHost(raw, script) {
  const content = raw.replace(workspaceDirectory, "");
  if (!privateHost.test(content)) return false;
  if (!script) return true;
  for (const [token] of content.matchAll(text)) {
    const literal = token.startsWith("`") ? token.replace(/\$\{[^{}]*\}/g, "") : token;
    // Minified templates and regexp endings can look like opening quotes or
    // comments. Require a host boundary even inside these apparent literals.
    for (const match of literal.matchAll(hostMatches)) {
      if (/[\s"'`/@]/.test(literal[match.index - 1]) || /^['"]/.test(token)) return true;
    }
  }
  return false;
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 128 * 1024 * 1024 });
}

function packageSources({ staged }) {
  const sources = new Map();
  try {
    const data = git("grep", "-z", "-I", ...(staged ? ["--cached"] : []), "^", "--",
      "packages/*/src/*.ts", "packages/*/src/*.tsx", "packages/*/src/*.js", "packages/*/src/*.mjs");
    for (const [, file, line] of data.matchAll(/([^\0]+)\0([^\n]*)\n/g)) {
      sources.set(file, (sources.get(file) ?? "") + line + "\n");
    }
  } catch (error) {
    if (error.status !== 1) throw error; // git grep returns 1 for no matches.
  }
  return sources;
}

function changes({ staged, base }) {
  const refs = base ? [git("rev-parse", "--verify", "--end-of-options", `${base}^{tree}`).trim()] : [];
  // NUL-separated stats give exact filenames, even with whitespace and non-ASCII names.
  const diff = git("diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames",
    "--numstat", "-z", "--patch", "--unified=1000000", ...(staged ? ["--cached"] : []),
    ...(staged || base ? refs : ["HEAD"]), "--");
  if (!diff) return [];
  const [stats, patch] = diff.split("\0\0");
  const files = stats.split("\0").map(stat => stat.split("\t").slice(2).join("\t"));
  const sections = patch.split(/^diff --git /m).slice(1);
  if (sections.length !== files.length) throw new Error("Cannot match patches to paths");
  return sections.map((section, index) => {
    const lines = section.split("\n");
    const start = lines.findIndex(line => line.startsWith("@@ "));
    return { file: files[index], lines: start < 0 ? [] : lines.slice(start + 1) };
  });
}

function findClones(added, seen, clones) {
  const width = 8;
  for (let i = 0; i <= added.length - width; i++) {
    const { file, line } = added[i];
    if (added[i + width - 1].line !== line + width - 1) continue;
    const block = added.slice(i, i + width).map(item => item.text);
    const code = block.filter(text => /\w/.test(text) && !text.startsWith("//"));
    if (new Set(code).size < 3) continue;
    const key = block.join("\n");
    const original = seen.get(key);
    if (!original) {
      seen.set(key, { file, line });
      continue;
    }
    if (original.file === file && line - original.line < width) continue;
    const previous = clones.at(-1);
    if (previous?.duplicate.file === file && previous.duplicate.line + previous.lines === line + width - 1
      && previous.original.file === original.file && previous.original.line + previous.lines === original.line + width - 1) {
      previous.lines++;
    } else {
      clones.push({ original, duplicate: { file, line }, lines: width });
    }
  }
}

function audit(options) {
  const report = { added: 0, deleted: 0, deletedAssertions: 0, clones: [], violations: [] };
  const seen = new Map();
  for (const { file, lines } of changes(options)) {
    report.violations.push(...relaxedGates(file, lines));
    const script = /\.[cm]?[jt]sx?$/.test(file);
    const added = [];
    let line = 0;
    for (const raw of lines) {
      if (raw.startsWith("-")) {
        report.deleted++;
        if (/\b(?:assert(?:\.\w+)?|expect)\s*\(/.test(raw)) report.deletedAssertions++;
      }
      if (raw.startsWith(" ")) line++;
      if (!raw.startsWith("+")) continue;
      line++;
      added.push({ file, line, text: raw.slice(1).trim() });
      const directive = suppression(raw);
      if (directive) report.violations.push({ file, line, rule: directive });
      if (leaksHost(raw, script)) report.violations.push({ file, line, rule: "private host" });
      for (const [rule, pattern] of checks) {
        if (pattern.test(raw)) report.violations.push({ file, line, rule });
      }
    }
    report.added += added.length;
    if (script) findClones(added, seen, report.clones);
  }
  return { ...report, net: report.added - report.deleted, unusedExports: unusedExports(packageSources(options)) };
}

try {
  const { values } = parseArgs({ options: { staged: { type: "boolean" }, base: { type: "string" } } });
  const report = audit(values);
  console.log(JSON.stringify(report, null, 2));
  if (report.violations.length) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
