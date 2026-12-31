import { createRequire } from "node:module";
import { relaxedWorkflow } from "./audit-workflow.mjs";

const require = createRequire(import.meta.url);

// Compare snapshots as data. Never import a candidate's executable lint config.
const levels = new Map([["off", 0], ["warn", 1], ["error", 2]]);
const ruleSetting = /["']?([@\w/-]+)["']?\s*:\s*\[?\s*(?:["'](off|warn|error)["']|([012])\b)(?:\s*,\s*(?:\{\s*["']?max["']?\s*:\s*)?([\d_]+))?/g;
const limit = /\b(MAX_\w+|[A-Z_]+(?:LIMIT|LINES|BYTES|BUDGET|SIZE|MAX)\w*|(?:manual|bundle|baseline)\w*|[\w.-]+\.md)["']?\s*[:=]\s*([\d_]+)\b/g;
const comparison = /\b(lines|size|bytes|manual\w*|total\w*|length|byteLength)\s*(<=?)\s*(?:(baseline\w+)\s*\*\s*)?([\d_]+(?:\.\d+)?)\b/g;

function number(value) {
  return Number(value.replaceAll("_", ""));
}

function* lintIgnores(source) {
  if (!source.includes("ignores")) return;
  const ts = require("typescript");
  const tree = ts.createSourceFile("eslint.config.mjs", source, ts.ScriptTarget.Latest);
  const settings = [];
  function visit(node) {
    if (!ts.isPropertyAssignment(node) || node.name.text !== "ignores") return ts.forEachChild(node, visit);
    const value = node.initializer;
    for (const entry of ts.isArrayLiteralExpression(value) ? value.elements : [value]) {
      const pattern = ts.isStringLiteralLike(entry) ? entry.text : entry.getText(tree);
      settings.push({ key: "ignores", scope: pattern, index: entry.getStart(tree), exclusion: !pattern.startsWith("!") });
    }
  }
  visit(tree);
  yield* settings;
}

function* lintLimits(source) {
  const depth = /\bfunction\s+limits\s*\([^)]*?\bdepth\s*=\s*([\d_]+)/.exec(source);
  if (depth) yield { key: "default max-depth", max: number(depth[1]), index: depth.index };
  const calls = /\blimits\s*\(\s*\[([^\]]*)\]\s*,\s*([\d_]+)\s*,\s*([\d_]+)(?:\s*,\s*([\d_]+))?\s*,?\s*\)/dg;
  const keys = ["complexity", "max-lines-per-function", "max-depth"];
  for (const call of source.matchAll(calls)) {
    const scope = call[1].replace(/[\s"']/g, "");
    for (const [i, key] of keys.entries()) {
      const argument = call[i + 2];
      const value = argument ?? depth?.[1];
      if (!value) continue;
      const index = call.indices[i + 2]?.[0] ?? call.indices[3][0];
      yield { key, scope, max: number(value), index, implicit: !argument };
    }
  }
}

// Recognize the two assertions structurally so changing every to some or
// appending arithmetic to a literal cannot preserve a matching text prefix.
function* budgets(file, source, ranges) {
  if (!/\b(?:appLines|boardSizes)\b/.test(source)) return;
  const ts = require("typescript");
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  const settings = [];
  function bound(expression, variable, gate) {
    const node = ts.skipParentheses(expression);
    if (!ts.isBinaryExpression(node)) return;
    const op = node.operatorToken.getText(tree);
    if (op === "&&") {
      bound(node.left, variable, gate);
      bound(node.right, variable, gate);
      return;
    }
    if (ts.skipParentheses(node.left).text !== variable || !["<", "<=", ">", ">="].includes(op)) return;
    const value = ts.skipParentheses(node.right);
    if (!ts.isNumericLiteral(value)) return;
    // Both line counts and byte lengths are integers.
    if (op.startsWith(">")) gate.min = Math.max(gate.min, Number(value.text) + Number(op === ">"));
    else gate.max = Math.min(gate.max, Number(value.text) - Number(op === "<"));
  }
  function visit(node) {
    if (!ts.isCallExpression(node) || !node.arguments.length || !/^assert(?:\.ok)?$/.test(node.expression.getText(tree))) {
      return ts.forEachChild(node, visit);
    }
    const condition = ts.skipParentheses(node.arguments[0]);
    const gate = { key: "appLines", index: condition.getStart(tree), min: -Infinity, max: Infinity };
    if (ts.isCallExpression(condition) && ts.isPropertyAccessExpression(condition.expression)
      && condition.expression.expression.text === "boardSizes" && condition.expression.name.text === "every") {
      const callback = condition.arguments[0];
      if (!callback || !ts.isArrowFunction(callback) || !callback.parameters[0]) return;
      ranges.push([gate.index, condition.end]);
      gate.key = "boardSizes";
      bound(callback.body, callback.parameters[0].name.text, gate);
    } else bound(condition, "appLines", gate);
    if (gate.max !== Infinity || gate.min !== -Infinity) settings.push(gate);
  }
  visit(tree);
  yield* settings;
}

function* settings(file, source) {
  if (file.endsWith("eslint.config.mjs")) {
    yield* lintIgnores(source);
    yield* lintLimits(source);
    for (const match of source.matchAll(ruleSetting)) {
      const [, key, label, level, max] = match;
      const selector = key === "no-restricted-syntax" &&
        /^[^:]+:\s*\[[^\]]*["']TSAsExpression\s*>\s*TSAsExpression["']/.test(source.slice(match.index));
      yield { key, level: levels.get(label) ?? Number(level), max: max && number(max), selector, index: match.index };
    }
    for (const match of source.matchAll(/["'](ts-ignore|ts-expect-error|ts-nocheck)["']\s*:\s*(true|false)\b/g)) {
      yield { key: match[1], level: Number(match[2] === "true"), index: match.index };
    }
    return;
  }
  for (const match of source.matchAll(limit)) {
    yield { key: match[1], max: number(match[2]), index: match.index };
  }
  const ranges = [];
  yield* budgets(file, source, ranges);
  for (const match of source.matchAll(comparison)) {
    if (ranges.some(([start, end]) => start <= match.index && match.index < end)) continue;
    const [, key, op, baseline, value] = match;
    yield { key: baseline ? `${key}/${baseline}` : key, max: number(value), inclusive: op === "<=", index: match.index };
  }
}

function gates(file, lines) {
  const source = lines.map(line => /^\s*\/\//.test(line) ? "" : line).join("\n");
  const counts = new Map();
  const gates = new Map();
  for (const setting of settings(file, source)) {
    const { key, scope, index, ...values } = setting;
    const id = scope ? `${key}:${scope}` : key;
    const occurrence = counts.get(id) ?? 0;
    counts.set(id, occurrence + 1);
    const line = source.slice(0, index).split("\n").length;
    const reason = lines[line - 1].match(/\/\/\s*audit:allow-relaxation\s+(.+\S)\s*$/)?.[1];
    gates.set(`${id}:${occurrence}`, { key, line, ...values, reason });
  }
  return gates;
}

function relaxed(old, next) {
  if (!old) return next.exclusion && !next.reason;
  if (next?.reason && next.reason !== old.reason) return false;
  if (old.key === "ignores") return !next && !old.exclusion;
  if (!next || next.level < old.level || next.min < old.min || (old.selector && !next.selector)) return true;
  if (old.max == null || (old.implicit && next.implicit)) return false;
  if (next.max == null || next.max > old.max) return true;
  return next.max === old.max && next.inclusive && !old.inclusive;
}

export function relaxedGates(file, lines) {
  // Numeric comparisons in runtime code and built chunks are application logic.
  // This repository defines its budgets in root config, tests and build scripts.
  const workflow = /^\.github\/workflows\/[^/]+\.ya?ml$/.test(file);
  if (!workflow && (!/^(?:test\/|scripts\/|[^/]+$)/.test(file) || !/\.[cm]?[jt]sx?$/.test(file))) return [];
  const previous = lines.filter(raw => /^[ -]/.test(raw)).map(raw => raw.slice(1));
  const after = lines.filter(raw => /^[ +]/.test(raw)).map(raw => raw.slice(1));
  if (workflow) return relaxedWorkflow(file, previous, after);
  const before = gates(file, previous);
  const current = gates(file, after);
  const violations = [];
  for (const id of new Set([...before.keys(), ...current.keys()])) {
    const next = current.get(id);
    // A new flat-config override inherits the existing rule's baseline.
    const old = before.get(id) ?? (next?.level != null && before.get(`${next.key}:0`));
    if (!relaxed(old, next)) continue;
    const gate = next ?? old;
    violations.push({ file, line: gate.line, rule: `relaxed ${gate.key}` });
  }
  return violations;
}
