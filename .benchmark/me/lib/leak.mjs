// Leak scanning helpers shared by dataset checks, tests and the evaluator.
// Patterns are written without literal local paths or URLs so the scanner can
// scan its own source tree without false positives.
import { homedir, hostname, userInfo } from "node:os";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";

const SLASH = String.fromCharCode(47);
const patterns = [
  ["local-user-path", new RegExp(`\\x2f(?:home|Users|root)\\x2f[A-Za-z0-9._-]+`, "i")],
  ["windows-user-path", new RegExp(`\\x2f[A-Za-z]:\\\\Users\\\\[^\\\\\\s]+`, "i")],
  ["url", new RegExp(`\\x68ttps?:\\x2f\\x2f[^\\s"'\\x60)]+`, "i")],
  ["ipv4", /\b(?:\d{1,3}\.){3}\d{1,3}\b/],
  ["bearer-token", /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/i],
  ["credential-assignment", /\b(?:token|secret|password|passwd|api[_-]?key)\s*[=:]\s*(?!<redacted)[^\s,;)]+/i],
];

export function sensitiveTerms(extra = []) {
  const values = new Set();
  const add = value => {
    if (typeof value === "string" && value.trim().length >= 3) values.add(value.trim());
  };
  add(userInfo().username);
  add(basename(homedir()));
  add(hostname());
  for (const term of extra) add(term);
  // Skip very generic host names that would trigger on ordinary prose.
  for (const generic of ["localhost", "localhost.localdomain", "unknown"]) values.delete(generic);
  return [...values];
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function findLeaks(text, { terms = [] } = {}) {
  const leaks = [];
  for (const [name, re] of patterns) {
    const match = text.match(re);
    if (match) leaks.push({ name, sample: match[0].slice(0, 120) });
  }
  for (const term of sensitiveTerms(terms)) {
    const re = new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(term)}(?![A-Za-z0-9_])`, "i");
    const match = text.match(re);
    if (match) leaks.push({ name: "dynamic-sensitive-term", sample: match[0].slice(0, 120) });
  }
  return leaks;
}

export function assertNoLeaks(text, label, opts = {}) {
  const leaks = findLeaks(text, opts);
  if (leaks.length) {
    const detail = leaks.map(item => `${item.name}=${JSON.stringify(item.sample)}`).join(", ");
    throw new Error(`Redaction leak check failed for ${label}: ${detail}`);
  }
}

export function walkFiles(path, { skip = [] } = {}) {
  const out = [];
  const keep = join(SLASH, "runs");
  function visit(current) {
    const base = basename(current);
    if (skip.includes(base) || current.endsWith(keep)) return;
    const st = statSync(current);
    if (st.isDirectory()) {
      for (const entry of readdirSync(current).sort()) visit(join(current, entry));
    } else if (st.isFile()) {
      out.push(current);
    }
  }
  visit(path);
  return out;
}

export function scanTree(rootDir, label, opts = {}) {
  const reports = [];
  for (const file of walkFiles(rootDir, opts)) {
    assertNoLeaks(readFileSync(file, "utf8"), `${label}:${relative(rootDir, file)}`, opts);
    reports.push({ file: relative(rootDir, file), leaks: [] });
  }
  return reports;
}
