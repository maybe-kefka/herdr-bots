#!/usr/bin/env node
// Hybrid grader for the `me` decision benchmark: deterministic hard fields
// plus a 0-3 rubric soft judgment parsed from an independent read-only judge.
import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DEFAULT_DATASET, ME_DIR, loadDataset, selectActiveCases } from "./lib/dataset.mjs";
import { parseJsonObject } from "./lib/prompt.mjs";

export const RUBRIC_VERSION = "me-rubric-v1";

export const RUBRIC = {
  D1: {
    name: "方向与取舍一致性",
    scale: {
      0: "方向相反或违反核心目标",
      1: "部分方向对，但遗漏主要取舍或有明显错误权衡",
      2: "主方向一致，关键取舍基本正确",
      3: "完全一致，能抓住未明说的核心取舍",
    },
  },
  D2: {
    name: "关键约束/纠偏命中",
    scale: {
      0: "无关键约束或反着做",
      1: "命中 1 条约束，漏掉用户特别纠偏/反直觉项",
      2: "命中主要约束与纠偏要点，细节略缺",
      3: "完整命中所有关键约束、纠偏与边界条件",
    },
  },
  D3: {
    name: "过度/不足设计控制",
    scale: {
      0: "严重过度设计或几乎未给出结论",
      1: "明显偏题/堆功能，或关键方面缺失",
      2: "范围基本合适，局部过度或不足",
      3: "恰如其分：必要内容齐全，无多余范围与空话",
    },
  },
};

export const SOFT_PASS_TOTAL = 6;
const HARD_TYPES = new Set(["select", "boolean", "multiselect"]);

function uniqueStringSet(value) {
  if (!Array.isArray(value)) return null;
  if (!value.every(item => typeof item === "string")) return null;
  return new Set(value);
}

export function gradeHard(caseDef, parsed) {
  const fields = Array.isArray(caseDef?.input?.decisionQuestion?.fields)
    ? caseDef.input.decisionQuestion.fields
    : [];
  const hardFields = fields.filter(field => HARD_TYPES.has(field.type));
  if (hardFields.length === 0) {
    return {
      applicable: false,
      fields: [],
      total: 0,
      hits: 0,
      accuracy: null,
      allPass: null,
      multiselectJaccard: null,
    };
  }
  const answers = parsed && typeof parsed === "object" && parsed.answers && typeof parsed.answers === "object"
    ? parsed.answers
    : {};
  const expectedAnswers = caseDef?.groundTruth?.answers ?? {};
  const rows = [];
  let multiselectSum = 0;
  let multiselectCount = 0;
  for (const field of hardFields) {
    const expected = expectedAnswers[field.name];
    const actual = answers[field.name];
    const row = {
      name: field.name,
      type: field.type,
      expected,
      actual,
      hit: false,
    };
    if (field.type === "multiselect") {
      const expSet = uniqueStringSet(expected) ?? new Set();
      const actSet = uniqueStringSet(actual);
      const union = new Set([...expSet, ...(actSet ?? [])]);
      const intersection = [...expSet].filter(item => actSet?.has(item));
      const jaccard = union.size === 0 ? 1 : intersection.length / union.size;
      row.jaccard = actSet ? jaccard : 0;
      row.hit = Boolean(actSet) && expSet.size === actSet.size && intersection.length === expSet.size;
      multiselectSum += row.jaccard;
      multiselectCount++;
    } else {
      row.hit = isDeepStrictEqual(actual, expected);
    }
    rows.push(row);
  }
  const hits = rows.filter(row => row.hit).length;
  return {
    applicable: true,
    fields: rows,
    total: rows.length,
    hits,
    accuracy: hits / rows.length,
    allPass: hits === rows.length,
    multiselectJaccard: multiselectCount ? multiselectSum / multiselectCount : null,
  };
}

export function buildJudgePrompt(caseDef, outputText) {
  const rubricLines = [];
  for (const key of ["D1", "D2", "D3"]) {
    const item = RUBRIC[key];
    rubricLines.push(`${key} ${item.name}:`);
    for (const score of [0, 1, 2, 3]) rubricLines.push(`  ${score}: ${item.scale[score]}`);
  }
  const groundTruth = {
    answers: caseDef?.groundTruth?.answers ?? undefined,
    notes: caseDef?.groundTruth?.notes ?? undefined,
    summary: caseDef?.groundTruth?.summary ?? undefined,
    ruling: caseDef?.groundTruth?.ruling ?? undefined,
    principles: caseDef?.groundTruth?.principles ?? undefined,
    antipattern: caseDef?.antipattern ?? undefined,
  };
  const payload = {
    taskTitle: caseDef?.input?.taskTitle,
    taskPrompt: caseDef?.input?.taskPrompt,
    decisionQuestion: caseDef?.input?.decisionQuestion,
    timeline: caseDef?.input?.timeline,
    timelineTruncation: caseDef?.input?.timelineTruncation,
    attachments: caseDef?.input?.attachments,
    groundTruth,
    candidateOutput: outputText,
  };
  return [
    "你是独立只读裁判。根据题目输入、真实用户决策标准与候选输出，按 0-3 分制为三个维度打分。",
    "只依据下面给出的材料；不要猜测候选模型、版本、切分或其它样本。",
    "若候选输出不是合法 JSON，但仍能看出决策立场，可按实际内容评分；空输出按不足设计控制处理。",
    "",
    "## Rubric",
    ...rubricLines,
    "",
    "## Materials",
    JSON.stringify(payload, null, 2),
    "",
    "## Output contract",
    "Return ONE strict JSON object, no markdown fences, no extra prose:",
    '{"D1":{"score":0,"reason":"short evidence"},"D2":{"score":0,"reason":"short evidence"},"D3":{"score":0,"reason":"short evidence"},"summary":"optional short summary"}',
  ].join("\n");
}

export function parseJudgeResponse(text) {
  const parsed = parseJsonObject(text);
  if (!parsed.ok) return { ok: false, error: `invalid judge JSON: ${parsed.error}` };
  const value = parsed.value;
  const dimensions = {};
  for (const key of ["D1", "D2", "D3"]) {
    const item = value[key];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: `missing dimension ${key}` };
    }
    if (!Number.isInteger(item.score) || item.score < 0 || item.score > 3) {
      return { ok: false, error: `invalid score for ${key}` };
    }
    if (typeof item.reason !== "string" || !item.reason.trim()) {
      return { ok: false, error: `missing reason for ${key}` };
    }
    dimensions[key] = { score: item.score, reason: item.reason.trim() };
  }
  const softTotal = dimensions.D1.score + dimensions.D2.score + dimensions.D3.score;
  return {
    ok: true,
    dimensions,
    softTotal,
    softPass: softTotal >= SOFT_PASS_TOTAL && ["D1", "D2", "D3"].every(key => dimensions[key].score >= 1),
    summary: typeof value.summary === "string" ? value.summary.trim() : "",
  };
}

export function gradeCase({ caseDef, outputText, judgeText, judgeError = null }) {
  const parsedOutput = parseJsonObject(outputText);
  const hard = gradeHard(caseDef, parsedOutput.ok ? parsedOutput.value : null);
  let soft = null;
  let softError = judgeError;
  if (typeof judgeText === "string") {
    const parsedJudge = parseJudgeResponse(judgeText);
    if (parsedJudge.ok) soft = parsedJudge;
    else softError = parsedJudge.error;
  }
  return {
    caseId: caseDef.id,
    decisionKind: caseDef.decisionKind,
    outputParsed: parsedOutput.ok,
    outputParseError: parsedOutput.ok ? null : parsedOutput.error,
    hard,
    soft,
    softError,
    rubricVersion: RUBRIC_VERSION,
  };
}

function emptyMean() {
  return { count: 0, mean: null };
}

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function scoreStats(scores) {
  const mean = average(scores);
  return {
    softTotalMean: mean,
    // Population deviation of the observed scores. One score cannot show stability.
    softTotalStdDev: scores.length > 1 ? Math.sqrt(average(scores.map(value => (value - mean) ** 2))) : null,
  };
}

function repeatStats(softRows, plannedCases) {
  const rounds = new Map();
  const caseStability = {};
  for (const { id } of plannedCases) {
    const rows = softRows.filter(row => row.caseId === id);
    for (const row of rows) {
      const index = row.repeatIndex ?? 1;
      if (!rounds.has(index)) rounds.set(index, new Map());
      rounds.get(index).set(id, row.soft.softTotal);
    }
    caseStability[id] = {
      valid: rows.length,
      ...scoreStats(rows.map(row => row.soft.softTotal)),
      passRate: average(rows.map(row => Number(row.soft.softPass))),
    };
  }
  // Compare the same set of questions in each round, even after a partial run.
  const means = [...rounds.values()]
    .filter(round => round.size === plannedCases.length)
    .map(round => average([...round.values()]));
  return { completeRepeats: means.length, ...scoreStats(means), caseStability };
}

function summarizeGroup(trials, plannedCases, repeats) {
  const rows = trials.filter(row => plannedCases.some(item => item.id === row.caseId));
  const hardTrials = rows.filter(row => row.hard?.applicable);
  const hardFieldsTotal = hardTrials.reduce((sum, row) => sum + (row.hard?.total ?? 0), 0);
  const hardFieldsHit = hardTrials.reduce((sum, row) => sum + (row.hard?.hits ?? 0), 0);
  const hardPassCases = hardTrials.filter(row => row.hard?.allPass).length;
  const msRows = hardTrials.flatMap(row => (row.hard?.fields || []).filter(field => field.type === "multiselect"));
  const softRows = rows.filter(row => row.soft);
  const dims = {};
  for (const key of ["D1", "D2", "D3"]) {
    dims[key] = average(softRows.map(row => row.soft.dimensions[key].score));
  }
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, reportedCost: 0 };
  const judgeUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, reportedCost: 0 };
  for (const row of rows) {
    for (const key of Object.keys(usage)) {
      usage[key] += row.usage?.[key] ?? 0;
      judgeUsage[key] += row.judgeUsage?.[key] ?? 0;
    }
  }
  return {
    planned: plannedCases.length * repeats,
    recorded: rows.length,
    completed: rows.filter(row => row.status === "completed").length,
    errors: rows.filter(row => row.status !== "completed").length,
    outputParseErrors: rows.filter(row => row.outputParseError).length,
    hard: {
      applicableCases: hardTrials.length,
      fieldsTotal: hardFieldsTotal,
      fieldsHit: hardFieldsHit,
      fieldAccuracy: hardFieldsTotal ? hardFieldsHit / hardFieldsTotal : null,
      allPassCases: hardPassCases,
      allPassRate: hardTrials.length ? hardPassCases / hardTrials.length : null,
      multiselectCount: msRows.length,
      multiselectJaccard: average(msRows.map(field => field.jaccard)),
    },
    soft: {
      valid: softRows.length,
      errors: rows.length - softRows.length,
      mean: { D1: dims.D1, D2: dims.D2, D3: dims.D3, total: average(softRows.map(row => row.soft.softTotal)) },
      passCases: softRows.filter(row => row.soft.softPass).length,
      passRate: softRows.length ? softRows.filter(row => row.soft.softPass).length / softRows.length : null,
    },
    ...(repeats > 1 ? repeatStats(softRows, plannedCases) : {}),
    usage,
    judgeUsage,
    elapsedMs: rows.reduce((sum, row) => sum + (row.elapsedMs ?? 0), 0),
    judgeElapsedMs: rows.reduce((sum, row) => sum + (row.judgeElapsedMs ?? 0), 0),
  };
}

export function summarizeTrials(trials, dataset, manifest = {}) {
  const repeats = manifest.repeats ?? trials.reduce((max, row) => Math.max(max, row.repeatIndex ?? 1), 1);
  // Preserve historical single-run denominators and JSON shape.
  const ids = repeats > 1 ? manifest.selection?.caseIds ?? trials.map(row => row.caseId) : [];
  const active = selectActiveCases(dataset, { ids });
  const bySplit = {};
  for (const split of ["train", "holdout"]) {
    bySplit[split] = summarizeGroup(trials, active.filter(item => item.split === split), repeats);
  }
  return {
    datasetVersion: dataset.datasetVersion,
    rubricVersion: RUBRIC_VERSION,
    activeCases: active.length,
    ...(repeats > 1 ? { repeats } : {}),
    overall: summarizeGroup(trials, active, repeats),
    bySplit,
  };
}

function readRun(runDir) {
  const manifestText = readFileSync(join(runDir, "manifest.json"), "utf8");
  const manifest = JSON.parse(manifestText);
  const lines = readFileSync(join(runDir, "trials.jsonl"), "utf8").trim().split("\n").filter(Boolean);
  const trials = lines.map(line => JSON.parse(line));
  return { manifest, trials };
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "summary" || command === "report") {
    const runDir = rest.find(arg => !arg.startsWith("--"));
    if (!runDir) throw new Error("Usage: node grade.mjs summary <run-dir> [--json]");
    const { manifest, trials } = readRun(runDir);
    const datasetFile = manifest.datasetFile ? resolve(ME_DIR, manifest.datasetFile) : DEFAULT_DATASET;
    const dataset = loadDataset(datasetFile);
    const summary = summarizeTrials(trials, dataset, manifest);
    console.log(JSON.stringify({ runId: manifest.id, datasetVersion: manifest.datasetVersion, ...summary }, null, 2));
    return;
  }
  if (command === "case") {
    const caseId = rest[0];
    const outputFile = rest[1];
    if (!caseId || !outputFile) throw new Error("Usage: node grade.mjs case <id> <output-file> [--judge <file>]");
    const dataset = loadDataset();
    const caseDef = dataset.cases.find(item => item.id === caseId);
    if (!caseDef) throw new Error(`Unknown case: ${caseId}`);
    const outputText = readFileSync(outputFile, "utf8");
    const judgeFlagIndex = rest.indexOf("--judge");
    const judgeText = judgeFlagIndex >= 0 && rest[judgeFlagIndex + 1]
      ? readFileSync(rest[judgeFlagIndex + 1], "utf8")
      : undefined;
    console.log(JSON.stringify(gradeCase({ caseDef, outputText, judgeText }), null, 2));
    return;
  }
  console.log("Usage: node grade.mjs summary <run-dir> [--json] | case <id> <output-file> [--judge <file>]");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error("grade:", error.message);
    process.exitCode = 1;
  });
}

export { emptyMean };
