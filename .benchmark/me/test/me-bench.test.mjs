import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  ME_DIR,
  computeStats,
  datasetSha,
  digest,
  loadDataset,
  retiredCases,
  selectActiveCases,
  validateDataset,
} from "../lib/dataset.mjs";
import { parseJsonObject, buildDecisionPrompt } from "../lib/prompt.mjs";
import { parsePiOutput } from "../lib/pi.mjs";
import { createTimeTravelSnapshot, cleanupTimeTravel, gitCommitExists, listWorktreePaths, isSanitizedPath } from "../lib/time-travel.mjs";
import { createIsolatedHome } from "../lib/sandbox.mjs";
import { assertNoLeaks, findLeaks, scanTree } from "../lib/leak.mjs";
import { gradeCase, gradeHard, parseJudgeResponse, summarizeTrials } from "../grade.mjs";

const REPO_ROOT = resolve(ME_DIR, "../..");

function activeDataset() {
  return loadDataset();
}

test("dataset v0.3.0 freezes active decisions by source task", () => {
  const dataset = activeDataset();
  assert.equal(dataset.datasetVersion, "0.3.0");
  assert.equal(dataset.datasetHistory.at(-1).version, dataset.datasetVersion);
  const { cases, stats, split } = dataset;
  assert.equal(cases.length, 32);
  assert.equal(stats.totalCases, 32);
  assert.equal(stats.scoreableCases, 23);
  assert.deepEqual(stats.byStatus, { active: 23, superseded: 1, retracted: 8 });
  assert.deepEqual(stats.bySplit, { train: 15, holdout: 17 });
  assert.deepEqual(stats.activeBySplit, { train: 10, holdout: 13 });
  assert.deepEqual(stats.activeByDecisionKind, { ask: 6, followup_ruling: 17 });
  assert.deepEqual(stats.byDecisionKind, { ask: 10, followup_ruling: 22 });
  assert.deepEqual(stats.byConfidence, { exact: 31, inferred: 1 });
  assert.deepEqual(stats.excluded, { tasks: 6, asks: 15, followups: 34 });
  assert.deepEqual(stats.byRevisionType, {
    new_evidence_shift: 3, principle_correction: 2, unsolicited_new_requirement: 5,
  });
  assert.deepEqual(computeStats(cases), {
    total: stats.totalCases, active: stats.scoreableCases, byStatus: stats.byStatus,
    bySplit: stats.bySplit, activeBySplit: stats.activeBySplit, activeByDecisionKind: stats.activeByDecisionKind,
  });
  assert.deepEqual(split.holdoutTaskIds, ["task-my9nd2l9-9eb79f06", "task-mya2iy8n-55743970"]);
  assert.deepEqual(stats.holdoutTaskIds, split.holdoutTaskIds);
  for (const [i, item] of cases.entries()) {
    assert.equal(item.id, `me-${String(i + 1).padStart(3, "0")}`);
    if (i) assert.ok(Date.parse(cases[i - 1].decisionAt) < Date.parse(item.decisionAt), item.id);
    assert.equal(item.split, split.holdoutTaskIds.includes(item.source.taskId) ? "holdout" : "train");
    if (i >= 20) {
      assert.equal(item.commitConfidence, "exact");
      assert.ok(item.questionClarity.trim());
      assert.deepEqual(item.history[0].evidenceRefs, [item.source.askId || item.source.eventId]);
    }
  }
  assert.equal(selectActiveCases(dataset).length, 23);
  const ids = split => selectActiveCases(dataset, { split }).map(item => item.id);
  assert.deepEqual(ids("train"), [
    "me-002", "me-004", "me-005", "me-006", "me-007", "me-008", "me-009", "me-013", "me-015", "me-032",
  ]);
  assert.deepEqual(ids("holdout"), [
    "me-018", "me-019", "me-021", "me-022", "me-023", "me-024", "me-025",
    "me-026", "me-027", "me-028", "me-029", "me-030", "me-031",
  ]);
  assert.deepEqual(cases.slice(17, 19).map(c => c.version), [1, 1]);
});

test("review lists every case and matches the exclusion counts", () => {
  const { cases, stats } = activeDataset();
  const lines = readFileSync(join(ME_DIR, "dataset/review.md"), "utf8").split("\n");
  const rows = lines.filter(line => line.startsWith("| me-"));
  assert.equal(rows.length, cases.length);
  for (const [i, item] of cases.entries()) {
    const prefix = `| ${item.id} | ${item.split} | ${item.decisionKind} | ${item.status} v${item.version} |`;
    assert.ok(rows[i].startsWith(prefix), item.id);
    assert.ok(rows[i].includes(item.gitCommit), item.id);
  }
  for (const [kind, prefix] of Object.entries({ tasks: "task-", asks: "q-", followups: "ev-" })) {
    const ids = lines.filter(line => line.startsWith("| `" + prefix)).map(line => line.split("`")[1]);
    assert.equal(ids.length, stats.excluded[kind]);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test("unsolicited requirements retain evidence without a replacement or a score", () => {
  const dataset = activeDataset();
  const retired = retiredCases(dataset);
  assert.equal(retired.length, 9);
  const ids = retired.map(c => c.id);
  assert.deepEqual(selectActiveCases(dataset, { ids }), []);
  const trials = ids.map(caseId => ({ caseId, status: "completed" }));
  assert.equal(summarizeTrials(trials, dataset).overall.recorded, 0);
  const unsolicited = dataset.cases.filter(c => c.revisionType === "unsolicited_new_requirement");
  assert.deepEqual(unsolicited.map(c => c.id), ["me-001", "me-003", "me-011", "me-014", "me-020"]);
  for (const item of unsolicited) {
    assert.equal(item.status, "retracted");
    assert.equal(item.version, 2);
    assert.equal(item.supersededBy, null);
    assert.ok(item.groundTruth.ruling);
    assert.equal(item.history.length, 2);
    const [original, revision] = item.history;
    assert.equal(original.at, item.decisionAt);
    assert.equal(original.status, "active");
    assert.equal(revision.event, "retracted");
    assert.equal(revision.revisionType, item.revisionType);
    assert.deepEqual(revision.evidenceRefs, [item.source.eventId]);
    assert.ok(Date.parse(revision.at) >= Date.parse(item.decisionAt));
  }
});

test("schema validates revision types and optional question clarity", () => {
  const dataset = activeDataset();
  const item = dataset.cases[0];
  assert.equal(Object.hasOwn(item, "questionClarity"), false);
  assert.doesNotThrow(() => validateDataset(dataset));
  for (const value of [null, "", "  ", 1, [], {}]) {
    item.questionClarity = value;
    assert.throws(() => validateDataset(dataset), /Invalid questionClarity/);
  }
  item.questionClarity = "Explicit pre-decision options";
  assert.doesNotThrow(() => validateDataset(dataset));
  item.revisionType = "unknown";
  assert.throws(() => validateDataset(dataset), /Invalid revisionType/);
});

test("all archived and active snapshots resolve to commits", () => {
  for (const item of activeDataset().cases) {
    assert.equal(gitCommitExists(REPO_ROOT, item.gitCommit), true, item.id);
  }
});

test("active timelines and prompts exclude the current decision and audit metadata", () => {
  for (const item of selectActiveCases(activeDataset())) {
    const { id, input, decisionAt, groundTruth: truth } = item;
    assert.equal(input.timelineTruncation.cutoff, decisionAt, id);
    for (const event of input.timeline) assert.ok(Date.parse(event.at) < Date.parse(decisionAt), id);
    const question = JSON.stringify(input.decisionQuestion);
    assert.doesNotMatch(question, /"(answers|answeredAt|notes)"\s*:/, id);
    const prompt = buildDecisionPrompt(input, { decisionAt, repo: item.repo });
    const hidden = [id, "holdout", "groundTruth", item.questionClarity, truth.summary, truth.ruling, truth.notes,
      JSON.stringify(truth.answers), ...truth.principles];
    for (const value of hidden.filter(Boolean)) {
      assert.ok(!question.includes(value) && !prompt.includes(value), id);
    }
    if (item.decisionKind === "ask") {
      // Choice labels and defaults are visible before the decision. Check all other text separately.
      const stripped = structuredClone(input);
      for (const field of stripped.decisionQuestion.fields) {
        delete field.options;
        delete field.defaultValue;
      }
      const strippedPrompt = buildDecisionPrompt(stripped, { decisionAt, repo: item.repo });
      for (const answer of Object.values(truth.answers).flat()) {
        assert.ok(!JSON.stringify(stripped.decisionQuestion).includes(answer), id);
        assert.ok(!strippedPrompt.includes(answer), id);
      }
    } else {
      assert.equal(input.decisionQuestion, null, id);
      assert.ok(truth.ruling, id);
    }
  }
});

test("time-travel worktree snapshot hides future artifacts and cleans up completely", () => {
  const dataset = activeDataset();
  const sample = dataset.cases.find(item => item.id === "me-002");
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
  const followup = dataset.cases.find(item => item.id === "me-002");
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
  assert.deepEqual(summarizeTrials(trials, dataset, { repeats: 1, selection: { caseIds: ["a"] } }), summary);
  assert.equal("softTotalStdDev" in summary.bySplit.train, false);
});

test("repeat statistics compare complete split means and track each selected case", () => {
  const dataset = activeDataset();
  const manifest = { repeats: 3, selection: { caseIds: ["me-002", "me-004", "me-018"] } };
  function trial(caseId, repeatIndex, score) {
    const dimensions = { D1: { score }, D2: { score }, D3: { score } };
    return { caseId, repeatIndex, status: "completed", soft: { dimensions, softTotal: 3 * score, softPass: score >= 2 } };
  }
  const trials = [
    trial("me-002", 1, 1), trial("me-002", 2, 3), trial("me-002", 3, 2),
    trial("me-004", 1, 2), trial("me-004", 2, 2), { caseId: "me-004", repeatIndex: 3, status: "error" },
    trial("me-018", 1, 3), trial("me-018", 2, 3), trial("me-018", 3, 3),
    trial("me-001", 1, 3), trial("me-005", 1, 3),
  ];
  const { bySplit: { train, holdout }, overall } = summarizeTrials(trials, dataset, manifest);
  assert.equal(overall.planned, 9);
  assert.equal(overall.recorded, 9);
  assert.equal(train.completeRepeats, 2);
  assert.equal(train.softTotalMean, 6);
  assert.equal(train.softTotalStdDev, 1.5); // Round means 4.5 and 7.5.
  assert.deepEqual(train.caseStability["me-002"], {
    valid: 3, softTotalMean: 6, softTotalStdDev: Math.sqrt(6), passRate: 2 / 3,
  });
  assert.equal(train.caseStability["me-004"].valid, 2);
  assert.equal(holdout.softTotalStdDev, 0);
  assert.equal(holdout.softTotalMean, 9);
  const partial = summarizeTrials(trials.slice(0, 1), dataset, manifest);
  assert.equal(partial.bySplit.train.softTotalMean, null);
  assert.equal(partial.bySplit.train.caseStability["me-002"].softTotalStdDev, null);
  assert.equal(partial.bySplit.holdout.softTotalStdDev, null);
});

test("Pi event parser extracts final answer, usage and error statuses", () => {
  const line = (stopReason, content, usage) => JSON.stringify({
    type: "message_end",
    message: { role: "assistant", stopReason, content, usage, model: "test-model" },
  });
  const ok = parsePiOutput([
    line("toolUse", [{ type: "text", text: "working" }], {
      input: 1, output: 1, cacheRead: 3, cacheWrite: 1, reasoning: 2, totalTokens: 6, cost: { total: 0.02 },
    }),
    JSON.stringify({ type: "tool_execution_start", toolName: "read", toolCallId: "a", args: { path: ME_DIR } }),
    JSON.stringify({ type: "tool_execution_start", toolName: "read", toolCallId: "b" }),
    JSON.stringify({ type: "tool_execution_end", toolName: "read", toolCallId: "b", isError: true }),
    JSON.stringify({ type: "tool_execution_end", toolName: "read", toolCallId: "a", isError: false, result: ME_DIR }),
    JSON.stringify({ type: "tool_execution_start", toolName: "grep" }),
    JSON.stringify({ type: "message_end", message: { role: "user", usage: { input: 99 } } }),
    line("stop", [{ type: "text", text: '{"ok":true}' }], {
      input: 10, output: 4, cacheRead: 2, cacheWrite: 5, reasoning: 2, totalTokens: 21, cost: { total: 0.01 },
    }),
  ].join("\n"));
  assert.equal(ok.status, "completed");
  assert.equal(ok.answer, '{"ok":true}');
  assert.deepEqual(ok.usage, {
    input: 11, output: 5, cacheRead: 5, cacheWrite: 6, reasoning: 4, totalTokens: 27, reportedCost: 0.03,
  });
  assert.equal(ok.tools, 3);
  assert.deepEqual(ok.toolCalls, [{ name: "read", ok: true }, { name: "read", ok: false }, { name: "grep" }]);
  const aborted = parsePiOutput([line("toolUse", [], { input: 5 }), line("aborted", [], { input: 1 })].join("\n"));
  assert.equal(aborted.status, "error");
  assert.equal(aborted.usage.input, 6);
  assert.equal(ok.observedModel, "test-model");
  assert.equal(parsePiOutput(line("error", [], {})).status, "error");
  assert.equal(parsePiOutput(line("stop", [{ type: "text", text: "(The model asked for a tool this session doesn't have.)" }], {})).status, "tool-unavailable");
});

test("run rejects missing or invalid repeat counts before planning", () => {
  for (const value of [null, "0", "-1", "1.5", "two", "9007199254740992"]) {
    const args = [join(ME_DIR, "eval.mjs"), "run", "--repeats"];
    if (value !== null) args.push(value);
    const result = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 5000 });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /(?:Missing value|Expected positive integer) for --repeats/);
  }
});

test("offline CLI fixture records isolated samples, redacted metadata and replayable summaries", t => {
  const temp = mkdtempSync(join(tmpdir(), "me-cli-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  // Only execute a temporary copy whose entire model boundary is a fixture.
  for (const file of ["eval.mjs", "grade.mjs", "lib"]) {
    cpSync(join(ME_DIR, file), join(temp, file), { recursive: true });
  }
  symlinkSync(join(ME_DIR, "dataset"), join(temp, "dataset"), "dir");
  const sandbox = join(temp, "lib/sandbox.mjs");
  writeFileSync(sandbox, `
    export { createIsolatedHome } from "${new URL("../lib/sandbox.mjs", import.meta.url).href}";
    import { parsePiOutput } from "./pi.mjs";
    const seen = new Set();
    export function prepareSanitizedPiConfig() {}
    export function resolveMePlan({ home }) {
      return { launch: { cli: "pi", model: "fixture", provider: home }, cliCommand: {
        args: ["--tools", "read,grep", "--skill", home],
        context: { skillEntries: [{ name: "review", root: home }, { name: home }] },
      } };
    }
    export function runPiInSandbox({ home, treeDir }) {
      if (seen.has(home) || seen.has(treeDir)) throw new Error("reused sample");
      seen.add(home);
      seen.add(treeDir);
      const events = ["read", "grep", "read"].map(toolName => ({ type: "tool_execution_start", toolName, args: { home } }));
      events.push({ type: "message_end", message: { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "{}" }] } });
      return parsePiOutput(events.map(event => JSON.stringify(event)).join("\\n"));
    }
    export function runJudgeInSandbox() {
      const dim = { score: 2, reason: "fixture" };
      return { status: "completed", answer: JSON.stringify({ D1: dim, D2: dim, D3: dim }) };
    }
  `);
  const pi = join(temp, "pi");
  writeFileSync(pi, '#!/bin/sh\n[ "$1" = --version ] && echo 1.2.3\n', { mode: 0o700 });
  function cli(file, ...args) {
    const result = spawnSync(process.execPath, [join(temp, file), ...args, "--json"], {
      env: { ...process.env, PATH: temp + ":" + process.env.PATH }, encoding: "utf8", timeout: 30000,
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  const run = (...args) => cli("eval.mjs", "run", "--home", REPO_ROOT, "--case", "me-002", ...args);
  assert.equal(run().repeats, 1);
  const preview = run("--repeats=2");
  assert.equal(preview.maxCalls, 6);
  assert.equal(preview.worstCaseSeconds, 1080);
  const { runId } = run("--repeats", "2", "--execute");
  const dir = join(temp, "runs", runId);
  const { manifest, trials, summary } = cli("eval.mjs", "report", runId);
  assert.equal(manifest.repeats, 2);
  assert.equal(manifest.piVersion, "1.2.3");
  assert.equal(manifest.launch.provider, null);
  assert.equal(manifest.maxCalls, preview.maxCalls);
  assert.equal(manifest.datasetSha, datasetSha(activeDataset()));
  assert.equal(manifest.sandboxHash, digest(readFileSync(sandbox)));
  assert.equal(manifest.promptHash, digest(readFileSync(join(ME_DIR, "lib/prompt.mjs"))));
  assert.deepEqual(manifest.candidateTools, ["read", "grep"]);
  assert.deepEqual(manifest.candidateSkills, ["review"]);
  assert.deepEqual(findLeaks(JSON.stringify(manifest), { terms: [temp, REPO_ROOT] }), []);
  assert.deepEqual(trials.map(row => row.repeatIndex), [1, 2]);
  for (const row of trials) assert.deepEqual(row.candidate, { tools: 3, toolNames: { read: 2, grep: 1 } });
  assert.equal(summary.bySplit.train.softTotalStdDev, 0);
  assert.deepEqual(cli("grade.mjs", "summary", dir), { runId, ...summary });
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "summary.json"))), { runId, ...summary });
  writeFileSync(pi, '#!/bin/sh\necho "$HOME"\n');
  const single = run("--no-judge", "--execute");
  const fallback = cli("eval.mjs", "report", single.runId);
  assert.equal(fallback.manifest.piVersion, null);
  assert.equal(fallback.manifest.repeats, 1);
  assert.equal("repeatIndex" in fallback.trials[0], false);
  assert.equal("caseStability" in fallback.summary.overall, false);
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
  for (const item of activeDataset().cases) {
    if (item.questionClarity) assertNoLeaks(item.questionClarity, item.id);
  }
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
  assert.equal(report.datasetVersion, "0.3.0");
  assert.equal(report.active, 23);
  assert.equal(report.leakCheck, "pass");
  assert.equal(report.issues.length, 0);
  assert.equal(listWorktreePaths(REPO_ROOT).some(path => path.includes("me-check-") || path.includes("me-eval-")), false);
});
