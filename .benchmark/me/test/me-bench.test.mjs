import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  ME_DIR,
  computeStats,
  loadDataset,
  selectActiveCases,
  validateDataset,
} from "../lib/dataset.mjs";
import { parseJsonObject, buildDecisionPrompt } from "../lib/prompt.mjs";
import { parsePiOutput } from "../lib/pi.mjs";
import { createTimeTravelSnapshot, cleanupTimeTravel, listWorktreePaths, isSanitizedPath } from "../lib/time-travel.mjs";
import { createIsolatedHome } from "../lib/sandbox.mjs";
import { assertNoLeaks, findLeaks, scanTree } from "../lib/leak.mjs";
import { gradeCase, gradeHard, parseJudgeResponse, summarizeTrials } from "../grade.mjs";

const REPO_ROOT = resolve(ME_DIR, "../..");

function activeDataset() {
  return loadDataset();
}

test("dataset v0.2.0 keeps 20 cases with 16 active and active-only split filtering", () => {
  const dataset = activeDataset();
  validateDataset(dataset);
  assert.equal(dataset.datasetVersion, "0.2.0");
  assert.equal(dataset.cases.length, 20);
  const stats = computeStats(dataset.cases);
  assert.equal(stats.active, 16);
  assert.deepEqual(stats.activeBySplit, { train: 14, holdout: 2 });
  const active = selectActiveCases(dataset);
  assert.equal(active.length, 16);
  assert.equal(active.some(item => item.status !== "active"), false);
  assert.deepEqual(selectActiveCases(dataset, { split: "holdout" }).map(item => item.id), ["me-018", "me-019"]);
  assert.equal(selectActiveCases(dataset, { ids: ["me-010", "me-012", "me-016", "me-017"] }).length, 0);
});

test("time-travel worktree snapshot hides future artifacts and cleans up completely", () => {
  const dataset = activeDataset();
  const sample = dataset.cases.find(item => item.id === "me-001");
  const temp = mkdtempSync(join(tmpdir(), "me-test-"));
  const snapshot = createTimeTravelSnapshot(REPO_ROOT, sample.gitCommit, { tmpRoot: temp });
  try {
    assert.equal(existsSync(snapshot.tree), true);
    assert.equal(existsSync(join(snapshot.tree, ".git")), false);
    assert.equal(existsSync(join(snapshot.tree, ".benchmark")), false);
    assert.equal(existsSync(join(snapshot.tree, ".scratch")), false);
    assert.equal(existsSync(join(snapshot.tree, ".herdr-bots/runtime")), false);
    assert.equal(isSanitizedPath(".git"), false);
    assert.equal(isSanitizedPath(".benchmark/me/dataset/cases.json"), false);
    assert.equal(isSanitizedPath(".scratch/private.md"), false);
    assert.equal(isSanitizedPath("src/index.ts"), true);
    assert.match(snapshot.treeDigest, /^[0-9a-f]{64}$/);
    const worktree = snapshot.worktree;
    assert.equal(listWorktreePaths(REPO_ROOT).includes(worktree), true);
  } finally {
    cleanupTimeTravel(snapshot);
  }
  assert.equal(existsSync(snapshot.tree), false);
  assert.equal(existsSync(snapshot.worktree), false);
  assert.equal(listWorktreePaths(REPO_ROOT).includes(snapshot.worktree), false);
  cleanupTimeTravel(snapshot);
  rmSync(temp, { recursive: true, force: true });
});

test("decision prompt is time-scoped and never includes split, case id or ground truth", () => {
  const dataset = activeDataset();
  const holdout = dataset.cases.find(item => item.id === "me-018");
  const prompt = buildDecisionPrompt(holdout.input, { decisionAt: holdout.decisionAt, repo: holdout.repo });
  assert.match(prompt, /Decision form/);
  assert.match(prompt, /action/);
  assert.equal(prompt.includes("me-018"), false);
  assert.equal(prompt.includes("holdout"), false);
  assert.equal(prompt.includes("groundTruth"), false);
  assert.equal(prompt.includes("confirm-final-freeze"), false);
  assert.equal(prompt.includes("npm run board 其实是要和 bots 一样"), false);
  assert.equal(prompt.includes(holdout.groundTruth.notes), false);
  const followup = dataset.cases.find(item => item.id === "me-001");
  const followupPrompt = buildDecisionPrompt(followup.input, { decisionAt: followup.decisionAt, repo: followup.repo });
  assert.equal(followupPrompt.includes(followup.groundTruth.ruling), false);
  assert.equal(followupPrompt.includes(followup.groundTruth.summary), false);
});

test("strict JSON parser accepts only a single balanced object", () => {
  assert.deepEqual(parseJsonObject('{"kind":"ask","answers":{"a":"x"},"notes":"","rationale":"r"}').ok, true);
  assert.equal(parseJsonObject('```json\n{"a":1}\n```').ok, false);
  assert.equal(parseJsonObject("[1,2]").ok, false);
  assert.equal(parseJsonObject('{"a":1').ok, false);
  assert.equal(parseJsonObject("").ok, false);
});

test("hard metrics cover select, boolean, multiselect and invalid output", () => {
  const caseDef = {
    input: {
      decisionQuestion: {
        fields: [
          { name: "mode", type: "select" },
          { name: "flag", type: "boolean" },
          { name: "items", type: "multiselect" },
          { name: "notes", type: "textarea" },
        ],
      },
    },
    groundTruth: { answers: { mode: "b", flag: true, items: ["x", "y"] } },
  };
  const all = gradeHard(caseDef, { answers: { mode: "b", flag: true, items: ["y", "x"] } });
  assert.equal(all.applicable, true);
  assert.equal(all.total, 3);
  assert.equal(all.hits, 3);
  assert.equal(all.accuracy, 1);
  assert.equal(all.allPass, true);
  assert.equal(all.multiselectJaccard, 1);

  const partial = gradeHard(caseDef, { answers: { mode: "a", flag: true, items: ["x"] } });
  assert.equal(partial.hits, 1);
  assert.equal(partial.accuracy, 1 / 3);
  assert.equal(partial.allPass, false);
  assert.equal(partial.multiselectJaccard, 0.5);

  const wrongTypes = gradeHard(caseDef, { answers: { mode: "b", flag: "true", items: "x" } });
  assert.equal(wrongTypes.hits, 1);

  const invalid = gradeHard(caseDef, null);
  assert.equal(invalid.hits, 0);
  assert.equal(invalid.allPass, false);

  const ruling = { input: { decisionQuestion: null }, groundTruth: {} };
  const notApplicable = gradeHard(ruling, {});
  assert.equal(notApplicable.applicable, false);
  assert.equal(notApplicable.total, 0);
  assert.equal(notApplicable.accuracy, null);
  assert.equal(notApplicable.allPass, null);
});

test("soft rubric parser validates 0-3 dimensions and threshold", () => {
  const good = parseJudgeResponse(JSON.stringify({
    D1: { score: 3, reason: "same direction" },
    D2: { score: 2, reason: "missed one constraint" },
    D3: { score: 1, reason: "over-designed" },
    summary: "ok",
  }));
  assert.equal(good.ok, true);
  assert.equal(good.softTotal, 6);
  assert.equal(good.softPass, true);
  assert.equal(good.dimensions.D2.score, 2);

  const zeroDim = parseJudgeResponse(JSON.stringify({
    D1: { score: 3, reason: "a" },
    D2: { score: 3, reason: "b" },
    D3: { score: 0, reason: "c" },
  }));
  assert.equal(zeroDim.ok, true);
  assert.equal(zeroDim.softTotal, 6);
  assert.equal(zeroDim.softPass, false);

  for (const bad of [
    JSON.stringify({ D1: { score: 4, reason: "x" }, D2: { score: 2, reason: "y" }, D3: { score: 2, reason: "z" } }),
    JSON.stringify({ D1: { score: 2, reason: "" }, D2: { score: 2, reason: "y" }, D3: { score: 2, reason: "z" } }),
    JSON.stringify({ D1: { score: 2, reason: "x" }, D2: { score: 2, reason: "y" } }),
    "not json",
  ]) {
    assert.equal(parseJudgeResponse(bad).ok, false);
  }
});

test("malformed candidate output keeps soft judge evidence separate from hard score", () => {
  const dataset = activeDataset();
  const caseDef = dataset.cases.find(item => item.id === "me-007");
  const judgeText = JSON.stringify({
    D1: { score: 2, reason: "direction mostly aligned" },
    D2: { score: 1, reason: "missed correction" },
    D3: { score: 2, reason: "bounded" },
  });
  const graded = gradeCase({ caseDef, outputText: '{"kind":"ask","answers":{', judgeText });
  assert.equal(graded.outputParsed, false);
  assert.equal(graded.hard.hits, 0);
  assert.equal(graded.soft.softTotal, 5);
  assert.equal(graded.soft.softPass, false);
});

test("summary groups active cases by split and excludes retired cases", () => {
  const dataset = {
    datasetVersion: "test",
    scoringPolicy: { scoreableStatuses: ["active"] },
    cases: [
      { id: "a", split: "train", decisionKind: "ask", status: "active" },
      { id: "b", split: "holdout", decisionKind: "ask", status: "active" },
      { id: "c", split: "holdout", decisionKind: "ask", status: "retracted" },
    ],
  };
  const trials = [
    {
      caseId: "a", split: "train", status: "completed",
      hard: { applicable: true, total: 1, hits: 1, allPass: true, fields: [{ type: "select", jaccard: null }] },
      soft: { softTotal: 8, softPass: true, dimensions: { D1: { score: 3 }, D2: { score: 3 }, D3: { score: 2 } } },
      usage: { input: 10, output: 5 }, elapsedMs: 100,
    },
    {
      caseId: "b", split: "holdout", status: "completed",
      hard: { applicable: true, total: 1, hits: 0, allPass: false, fields: [{ type: "multiselect", jaccard: 0.5 }] },
      soft: { softTotal: 4, softPass: false, dimensions: { D1: { score: 2 }, D2: { score: 1 }, D3: { score: 1 } } },
      usage: { input: 20, output: 6 }, elapsedMs: 200,
    },
  ];
  const summary = summarizeTrials(trials, dataset);
  assert.equal(summary.activeCases, 2);
  assert.equal(summary.bySplit.train.planned, 1);
  assert.equal(summary.bySplit.train.recorded, 1);
  assert.equal(summary.bySplit.train.hard.fieldAccuracy, 1);
  assert.equal(summary.bySplit.train.soft.mean.total, 8);
  assert.equal(summary.bySplit.holdout.planned, 1);
  assert.equal(summary.bySplit.holdout.hard.allPassCases, 0);
  assert.equal(summary.bySplit.holdout.hard.multiselectJaccard, 0.5);
  assert.equal(summary.bySplit.holdout.soft.passCases, 0);
  assert.equal(summary.overall.usage.input, 30);
});

test("Pi event parser extracts final answer, usage and error statuses", () => {
  const line = (stopReason, content, usage) => JSON.stringify({
    type: "message_end",
    message: { role: "assistant", stopReason, content, usage, model: "test-model" },
  });
  const ok = parsePiOutput([
    line("toolUse", [{ type: "text", text: "working" }], { input: 1, output: 1 }),
    line("stop", [{ type: "text", text: '{"ok":true}' }], { input: 10, output: 4, reasoning: 2, cost: { total: 0.01 } }),
  ].join("\n"));
  assert.equal(ok.status, "completed");
  assert.equal(ok.answer, '{"ok":true}');
  assert.equal(ok.usage.input, 10);
  assert.equal(ok.usage.reasoning, 2);
  assert.equal(ok.usage.reportedCost, 0.01);
  assert.equal(ok.observedModel, "test-model");
  assert.equal(parsePiOutput(line("error", [], {})).status, "error");
  assert.equal(parsePiOutput(line("stop", [{ type: "text", text: "(The model asked for a tool this session doesn't have.)" }], {})).status, "tool-unavailable");
});

test("isolated home copies candidate bot but excludes local memory files", () => {
  const temp = mkdtempSync(join(tmpdir(), "me-test-home-"));
  const bot = join(temp, "bot");
  mkdirSync(join(bot, "skills"), { recursive: true });
  writeFileSync(join(bot, "AGENTS.md"), "# me\n");
  writeFileSync(join(bot, "AGENTS.local.md"), "private memory\n");
  writeFileSync(join(bot, "memory.local.md"), "private memory\n");
  writeFileSync(join(bot, "bot.jsonc"), "{}\n");
  const home = createIsolatedHome({ botDir: bot, tmpRoot: temp, launchOptions: { cli: "pi", model: "m" } });
  try {
    assert.equal(existsSync(join(home.botDir, "AGENTS.md")), true);
    assert.equal(existsSync(join(home.botDir, "AGENTS.local.md")), false);
    assert.equal(existsSync(join(home.botDir, "memory.local.md")), false);
    const config = JSON.parse(readFileSync(home.configFile, "utf8"));
    assert.equal(config.defaults.launch.cli, "pi");
    assert.equal(config.defaults.launch.model, "m");
  } finally {
    home.cleanup();
    rmSync(temp, { recursive: true, force: true });
  }
});

test("leak scanner catches synthetic local paths, URLs, IPs and credentials", () => {
  const slash = String.fromCharCode(47);
  // Build the samples without literal patterns appearing in this source file.
  const samples = [
    slash + ["home", "someuser"].join(slash),
    "ht" + "tp:" + slash + slash + "example.invalid",
    ["192", "168", "1", "9"].join("."),
    "api" + "_key=" + "abc123xyz",
  ];
  for (const sample of samples) {
    assert.ok(findLeaks(sample).length > 0, `expected leak for ${sample}`);
  }
  assert.equal(findLeaks("ordinary text with version 0.2.0").length, 0);
  assert.throws(() => assertNoLeaks(samples[0], "synthetic"));
  scanTree(ME_DIR, "benchmark", { skip: ["runs"] });
  scanTree(join(REPO_ROOT, ".herdr-bots/bots/me"), "bot");
});

test("offline check command passes and leaves no worktree residue", () => {
  const result = spawnSync(process.execPath, [join(ME_DIR, "eval.mjs"), "check", "--json"], {
    encoding: "utf8",
    timeout: 60000,
    maxBuffer: 4 * 1024 * 1024,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.datasetVersion, "0.2.0");
  assert.equal(report.active, 16);
  assert.equal(report.leakCheck, "pass");
  assert.equal(report.issues.length, 0);
  assert.equal(listWorktreePaths(REPO_ROOT).some(path => path.includes("me-check-") || path.includes("me-eval-")), false);
});
