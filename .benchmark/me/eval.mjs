#!/usr/bin/env node
// Time-travel evaluator for the `me` decision-alignment benchmark.
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { ME_DIR, computeStats, datasetSha, digest, isScoreable, loadDataset, selectActiveCases, validateDataset } from "./lib/dataset.mjs";
import { assertNoLeaks, scanTree } from "./lib/leak.mjs";
import { buildDecisionPrompt } from "./lib/prompt.mjs";
import { createIsolatedHome, prepareSanitizedPiConfig, resolveMePlan, runJudgeInSandbox, runPiInSandbox } from "./lib/sandbox.mjs";
import { cleanupTimeTravel, createTimeTravelSnapshot, gitCommitExists, isSanitizedPath, listWorktreePaths } from "./lib/time-travel.mjs";
import { RUBRIC_VERSION, buildJudgePrompt, gradeCase, parseJudgeResponse, summarizeTrials } from "./grade.mjs";

const REPO_ROOT = resolve(ME_DIR, "../..");
const MAX_OUTPUT_STORED = 128 * 1024;

const HELP = `me decision benchmark · node .benchmark/me/eval.mjs <command>
  plan [--split all|train|holdout] [--case id,id] [--home <workspace>] [--config <file>] [launch flags]
  check [--json]
  run [--execute] [--split ...] [--case ...] [options]
  report <run-id> [--json]

Run previews by default; add --execute to call real agents and judges.
  --home <dir>            Workspace containing .herdr-bots/bots/me (default: repo root)
  --config <file>         Isolated launch config source (default: workspace config.local.jsonc)
  --launch <name> | --cli <name> --provider <p> --model <m> --thinking <level>
  --judge-launch <name> | --judge-cli ... --judge-provider ... --judge-model ... --judge-thinking ...
  --timeout <seconds>     Per-case me deadline (default 180)
  --judge-timeout <sec>   Per-attempt judge deadline (default 180)
  --judge-retries <n>     Extra judge attempts after invalid output (default 1)
  --no-judge              Skip soft grading (hard metrics only)
  --json                  Machine-readable stdout`;

const STRING_FLAGS = new Set([
  "split", "case", "home", "config", "launch", "cli", "provider", "model", "thinking",
  "judge-launch", "judge-cli", "judge-provider", "judge-model", "judge-thinking",
  "timeout", "judge-timeout", "judge-retries",
]);
const BOOLEAN_FLAGS = new Set(["execute", "json", "no-judge", "help"]);

function parseOptions(argv) {
  const opts = { split: "all", cases: [], timeout: 180, "judge-timeout": 180, "judge-retries": 1 };
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    let key = arg.slice(2);
    let value;
    const eq = key.indexOf("=");
    if (eq >= 0) {
      value = key.slice(eq + 1);
      key = key.slice(0, eq);
    }
    if (BOOLEAN_FLAGS.has(key)) {
      opts[key] = value === undefined ? true : !["0", "false", "no"].includes(value);
      continue;
    }
    if (!STRING_FLAGS.has(key)) throw new Error(`Unknown option: --${key}`);
    if (value === undefined) {
      value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for --${key}`);
    }
    if (key === "case") opts.cases.push(...value.split(",").map(item => item.trim()).filter(Boolean));
    else if (["timeout", "judge-timeout", "judge-retries"].includes(key)) {
      if (!/^\d+$/.test(value)) throw new Error(`Expected integer for --${key}`);
      opts[key] = Number(value);
    } else opts[key] = value;
  }
  return { opts, positionals };
}

function launchOptions(prefix, opts) {
  const result = {};
  const keyMap = prefix
    ? { launch: "judge-launch", cli: "judge-cli", provider: "judge-provider", model: "judge-model", thinking: "judge-thinking" }
    : { launch: "launch", cli: "cli", provider: "provider", model: "model", thinking: "thinking" };
  for (const [target, source] of Object.entries(keyMap)) {
    if (opts[source] !== undefined) result[target] = opts[source];
  }
  return result;
}

function hashDirectory(dir) {
  const hash = createHash("sha256");
  function visit(current) {
    for (const name of readdirSync(current).sort()) {
      if (name === "AGENTS.local.md" || /^memory.*\.md$/i.test(name) || name.includes(".local.")) continue;
      const full = join(current, name);
      const rel = relative(dir, full).split(sep).join("/");
      const st = statSync(full);
      if (st.isDirectory()) visit(full);
      else if (st.isFile()) {
        hash.update(rel);
        hash.update("\0");
        hash.update(readFileSync(full));
        hash.update("\0");
      }
    }
  }
  visit(dir);
  return hash.digest("hex");
}

function graderFingerprint() {
  const files = ["grade.mjs", "lib/prompt.mjs", "lib/pi.mjs", "lib/dataset.mjs"];
  return digest(JSON.stringify(files.map(file => [file, digest(readFileSync(join(ME_DIR, file)))])));
}

function datasetSummary(dataset, cases) {
  const stats = computeStats(dataset.cases);
  const selected = cases.map(item => ({ id: item.id, split: item.split, decisionKind: item.decisionKind }));
  return {
    schemaVersion: dataset.schemaVersion,
    datasetVersion: dataset.datasetVersion,
    datasetSha: datasetSha(dataset),
    stats,
    selected,
  };
}

function checkStats(dataset) {
  const computed = computeStats(dataset.cases);
  const expected = dataset.stats ?? {};
  const mismatches = [];
  const canonical = value => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
    }
    return value;
  };
  const check = (key, actual, declared) => {
    if (declared !== undefined && JSON.stringify(canonical(actual)) !== JSON.stringify(canonical(declared))) {
      mismatches.push({ key, actual, declared });
    }
  };
  check("totalCases", computed.total, expected.totalCases);
  check("scoreableCases", computed.active, expected.scoreableCases);
  check("byStatus", computed.byStatus, expected.byStatus);
  check("bySplit", computed.bySplit, expected.bySplit);
  check("activeBySplit", computed.activeBySplit, expected.activeBySplit);
  check("activeByDecisionKind", computed.activeByDecisionKind, expected.activeByDecisionKind);
  const byKind = {};
  const byConfidence = {};
  for (const item of dataset.cases) {
    byKind[item.decisionKind] = (byKind[item.decisionKind] ?? 0) + 1;
    byConfidence[item.commitConfidence] = (byConfidence[item.commitConfidence] ?? 0) + 1;
  }
  check("byDecisionKind", byKind, expected.byDecisionKind);
  check("byConfidence", byConfidence, expected.byConfidence);
  return mismatches;
}

export function runCheck({ json = false } = {}) {
  const dataset = loadDataset();
  const issues = [];
  const statsMismatches = checkStats(dataset);
  if (statsMismatches.length) issues.push({ name: "stats-mismatch", detail: statsMismatches });
  const invalidCommits = dataset.cases.filter(item => !gitCommitExists(REPO_ROOT, item.gitCommit));
  if (invalidCommits.length) issues.push({ name: "invalid-git-commits", detail: invalidCommits.map(item => item.id) });
  const leakTargets = [
    ["benchmark", ME_DIR, { skip: ["runs"] }],
    ["bot", join(REPO_ROOT, ".herdr-bots/bots/me"), {}],
  ];
  for (const [label, dir, scanOpts] of leakTargets) {
    if (!existsSync(dir)) {
      issues.push({ name: `${label}-missing`, detail: dir });
      continue;
    }
    try {
      scanTree(dir, label, scanOpts);
    } catch (error) {
      issues.push({ name: `${label}-leak`, detail: error.message });
    }
  }
  const active = selectActiveCases(dataset);
  const retired = dataset.cases.filter(item => !isScoreable(item, dataset));
  const tempRoot = mkdtempSync(join(tmpdir(), "me-check-"));
  let worktreeProbe = null;
  try {
    const sample = active[0];
    if (sample) {
      const snapshot = createTimeTravelSnapshot(REPO_ROOT, sample.gitCommit, { tmpRoot: tempRoot });
      try {
        if (!existsSync(snapshot.tree)) issues.push({ name: "worktree-tree-missing", detail: sample.id });
        if (existsSync(join(snapshot.tree, ".git")) || existsSync(join(snapshot.tree, ".benchmark"))) {
          issues.push({ name: "worktree-unsanitized", detail: sample.id });
        }
        worktreeProbe = {
          caseId: sample.id,
          commit: snapshot.commit,
          treeDigest: snapshot.treeDigest,
          sanitized: isSanitizedPath(".build") && !isSanitizedPath(".git") && !isSanitizedPath(".benchmark"),
        };
      } finally {
        cleanupTimeTravel(snapshot);
      }
      if (listWorktreePaths(REPO_ROOT).includes(snapshot.worktree)) {
        issues.push({ name: "worktree-not-cleaned", detail: snapshot.worktree });
      }
    }
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
  const report = {
    ok: issues.length === 0,
    schemaVersion: dataset.schemaVersion,
    datasetVersion: dataset.datasetVersion,
    total: dataset.cases.length,
    active: active.length,
    activeBySplit: computeStats(dataset.cases).activeBySplit,
    retired: retired.map(item => ({ id: item.id, status: item.status, revisionType: item.revisionType })),
    stats: computeStats(dataset.cases),
    leakCheck: issues.some(item => item.name.endsWith("-leak")) ? "fail" : "pass",
    worktreeProbe,
    issues,
  };
  if (json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`dataset ${dataset.schemaVersion} / ${dataset.datasetVersion}: ${dataset.cases.length} cases, active=${active.length} (${JSON.stringify(report.activeBySplit)})`);
    console.log(`leak check: ${report.leakCheck}`);
    console.log(`worktree probe: ${worktreeProbe ? `${worktreeProbe.caseId} @ ${worktreeProbe.commit.slice(0, 8)} cleaned` : "none"}`);
    for (const issue of issues) console.log(`FAIL ${issue.name}: ${JSON.stringify(issue.detail)}`);
    if (!issues.length) console.log("check PASS");
  }
  return report;
}

function preview({ opts, selected, dataset, workspaceRoot, botDir, configSource, meLaunch, judgeEnabled, judgeLaunch }) {
  const preview = {
    previewOnly: true,
    dataset: datasetSummary(dataset, selected),
    workspace: {
      botDigest: hashDirectory(botDir),
      configSource: configSource ? "provided" : "generated-minimal",
    },
    launch: {
      cli: meLaunch.cli,
      provider: meLaunch.provider,
      model: meLaunch.model,
      thinking: meLaunch.thinking,
      mode: "ro",
    },
    judge: judgeEnabled ? {
      cli: judgeLaunch.cli,
      provider: judgeLaunch.provider,
      model: judgeLaunch.model,
      thinking: judgeLaunch.thinking,
      rubricVersion: RUBRIC_VERSION,
      retries: opts["judge-retries"],
    } : null,
    timeoutsSeconds: { me: opts.timeout, judge: opts["judge-timeout"] },
    plannedCases: selected.map(item => ({ id: item.id, split: item.split, decisionKind: item.decisionKind })),
    maxCalls: selected.length * (1 + (judgeEnabled ? 1 + opts["judge-retries"] : 0)),
    worstCaseSeconds: selected.length * (opts.timeout + (judgeEnabled ? (1 + opts["judge-retries"]) * opts["judge-timeout"] : 0)),
  };
  return preview;
}

function resolveRunLaunch({ opts, botDir, configSource, workspaceRoot }) {
  const meOpts = launchOptions(false, opts);
  const judgeOpts = launchOptions(true, opts);
  const judgeEnabled = !opts["no-judge"];
  const effectiveJudgeOpts = Object.keys(judgeOpts).length ? judgeOpts : meOpts;
  const tempRoot = mkdtempSync(join(tmpdir(), "me-plan-"));
  let meHome;
  let judgeHome;
  try {
    const planCwd = join(tempRoot, "cwd");
    mkdirSync(planCwd);
    meHome = createIsolatedHome({ botDir, configSource, launchOptions: meOpts, tmpRoot: tempRoot });
    const mePlan = resolveMePlan({ home: meHome.home, cwd: planCwd, launchOptions: meOpts, repoRoot: workspaceRoot });
    prepareSanitizedPiConfig({ home: meHome.home, plan: mePlan });
    let judgePlan = mePlan;
    if (judgeEnabled) {
      judgeHome = createIsolatedHome({ botDir, configSource, launchOptions: effectiveJudgeOpts, tmpRoot: tempRoot });
      judgePlan = resolveMePlan({ home: judgeHome.home, cwd: planCwd, launchOptions: effectiveJudgeOpts, repoRoot: workspaceRoot });
      prepareSanitizedPiConfig({ home: judgeHome.home, plan: judgePlan });
    }
    return { mePlan, judgePlan, judgeEnabled };
  } finally {
    if (meHome) meHome.cleanup();
    if (judgeHome) judgeHome.cleanup();
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

function runPreviewOrPlan({ opts, json }) {
  const dataset = loadDataset();
  const selected = selectActiveCases(dataset, { split: opts.split, ids: opts.cases });
  if (!selected.length) throw new Error("No active cases selected");
  const workspaceRoot = opts.home ? resolve(opts.home) : REPO_ROOT;
  const botDir = join(workspaceRoot, ".herdr-bots/bots/me");
  if (!existsSync(botDir)) throw new Error(`me bot not found at ${botDir}`);
  const defaultConfig = join(workspaceRoot, ".herdr-bots/config.local.jsonc");
  const configSource = opts.config ? resolve(opts.config) : (existsSync(defaultConfig) ? defaultConfig : null);
  const { mePlan, judgePlan, judgeEnabled } = resolveRunLaunch({ opts, botDir, configSource, workspaceRoot });
  const previewData = preview({
    opts, selected, dataset, workspaceRoot, botDir, configSource,
    meLaunch: mePlan.launch, judgeEnabled, judgeLaunch: judgePlan.launch,
  });
  if (json) console.log(JSON.stringify(previewData, null, 2));
  else {
    console.log("Preview only. Add --execute to start agents and judges.");
    console.log(`dataset ${dataset.datasetVersion}: ${selected.length} active cases (${selected.filter(c => c.split === "train").length} train, ${selected.filter(c => c.split === "holdout").length} holdout)`);
    console.log(`launch: ${mePlan.launch.cli} / ${mePlan.launch.provider ?? "default"} / ${mePlan.launch.model ?? "(default)"} / thinking=${mePlan.launch.thinking ?? "-"} / mode=ro`);
    console.log(`judge: ${judgeEnabled ? `${judgePlan.launch.cli} / ${judgePlan.launch.provider ?? "default"} / ${judgePlan.launch.model ?? "(default)"} / thinking=${judgePlan.launch.thinking ?? "-"}` : "disabled"}`);
    console.log(`cases: ${selected.map(c => c.id).join(", ")}`);
    console.log(`plan: max ${previewData.maxCalls} model calls, worst case ${previewData.worstCaseSeconds}s`);
  }
  return { previewData, selected, dataset };
}

function makeRunId() {
  return new Date().toISOString().replace(/[:.]/g, "-") + "-" + randomUUID().slice(0, 8);
}

async function executeRun({ opts, json }) {
  const dataset = loadDataset();
  const selected = selectActiveCases(dataset, { split: opts.split, ids: opts.cases });
  if (!selected.length) throw new Error("No active cases selected");
  const workspaceRoot = opts.home ? resolve(opts.home) : REPO_ROOT;
  const botDir = join(workspaceRoot, ".herdr-bots/bots/me");
  if (!existsSync(botDir)) throw new Error(`me bot not found at ${botDir}`);
  const defaultConfig = join(workspaceRoot, ".herdr-bots/config.local.jsonc");
  const configSource = opts.config ? resolve(opts.config) : (existsSync(defaultConfig) ? defaultConfig : null);
  const meOpts = launchOptions(false, opts);
  const judgeOpts = launchOptions(true, opts);
  const judgeEnabled = !opts["no-judge"];
  const effectiveJudgeOpts = Object.keys(judgeOpts).length ? judgeOpts : meOpts;

  const runId = makeRunId();
  const runDir = join(ME_DIR, "runs", runId);
  mkdirSync(runDir, { recursive: true, mode: 0o700 });
  const trialsFile = join(runDir, "trials.jsonl");
  writeFileSync(trialsFile, "", { mode: 0o600 });

  const tempRoot = mkdtempSync(join(tmpdir(), "me-eval-run-"));
  const planCwd = join(tempRoot, "plan-cwd");
  const judgeWorkDir = join(tempRoot, "judge-cwd");
  mkdirSync(planCwd);
  mkdirSync(judgeWorkDir);
  let meHome;
  let judgeHome;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  process.on("SIGINT", onAbort);
  process.on("SIGTERM", onAbort);
  const trials = [];
  let fatal = null;
  try {
    meHome = createIsolatedHome({ botDir, configSource, launchOptions: meOpts, tmpRoot: tempRoot });
    const launchPlan = resolveMePlan({ home: meHome.home, cwd: planCwd, launchOptions: meOpts, repoRoot: workspaceRoot });
    prepareSanitizedPiConfig({ home: meHome.home, plan: launchPlan });
    let judgePlan = launchPlan;
    if (judgeEnabled) {
      judgeHome = createIsolatedHome({ botDir, configSource, launchOptions: effectiveJudgeOpts, tmpRoot: tempRoot });
      judgePlan = resolveMePlan({ home: judgeHome.home, cwd: judgeWorkDir, launchOptions: effectiveJudgeOpts, repoRoot: workspaceRoot });
      prepareSanitizedPiConfig({ home: judgeHome.home, plan: judgePlan });
    }
    const manifest = {
      version: 1,
      id: runId,
      createdAt: new Date().toISOString(),
      schemaVersion: dataset.schemaVersion,
      datasetVersion: dataset.datasetVersion,
      datasetSha: datasetSha(dataset),
      datasetFile: "dataset/cases.json",
      rubricVersion: RUBRIC_VERSION,
      graderHash: graderFingerprint(),
      evaluatorHash: digest(readFileSync(join(ME_DIR, "eval.mjs"))),
      selection: { split: opts.split, caseIds: selected.map(c => c.id) },
      plannedCases: selected.map(c => ({ id: c.id, split: c.split, decisionKind: c.decisionKind, gitCommit: c.gitCommit })),
      excludedCases: dataset.cases.filter(c => !isScoreable(c, dataset)).map(c => ({ id: c.id, status: c.status, revisionType: c.revisionType })),
      bot: { digest: hashDirectory(botDir), files: "excludes local memory" },
      launch: {
        cli: launchPlan.launch.cli,
        provider: launchPlan.launch.provider,
        model: launchPlan.launch.model,
        thinking: launchPlan.launch.thinking,
        mode: launchPlan.mode,
      },
      judge: judgeEnabled ? {
        cli: judgePlan.launch.cli,
        provider: judgePlan.launch.provider,
        model: judgePlan.launch.model,
        thinking: judgePlan.launch.thinking,
        rubricVersion: RUBRIC_VERSION,
        retries: opts["judge-retries"],
      } : null,
      timeoutsSeconds: { me: opts.timeout, judge: opts["judge-timeout"] },
      maxCalls: selected.length * (1 + (judgeEnabled ? 1 + opts["judge-retries"] : 0)),
      node: process.version,
      platform: process.platform,
    };
    writeFileSync(join(runDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600 });
    console.error(`Run ${runId}: ${selected.length} active cases`);

    for (const [index, caseDef] of selected.entries()) {
      if (controller.signal.aborted) break;
      console.error(`[${index + 1}/${selected.length}] ${caseDef.id} ${caseDef.split} ${caseDef.decisionKind}`);
      let snapshot;
      let row;
      try {
        snapshot = createTimeTravelSnapshot(workspaceRoot, caseDef.gitCommit, { tmpRoot: tempRoot });
        const casePlan = resolveMePlan({
          home: meHome.home,
          cwd: snapshot.tree,
          launchOptions: meOpts,
          repoRoot: workspaceRoot,
        });
        const prompt = buildDecisionPrompt(caseDef.input, {
          decisionAt: caseDef.decisionAt,
          repo: caseDef.repo,
        });
        const result = await runPiInSandbox({
          home: meHome.home,
          plan: casePlan,
          treeDir: snapshot.tree,
          prompt,
          timeout: opts.timeout,
          signal: controller.signal,
        });
        row = {
          caseId: caseDef.id,
          split: caseDef.split,
          decisionKind: caseDef.decisionKind,
          gitCommit: caseDef.gitCommit,
          treeDigest: snapshot.treeDigest,
          status: result.status,
          observedModel: result.observedModel ?? null,
          elapsedMs: result.elapsedMs ?? 0,
          usage: result.usage ?? {},
          output: typeof result.answer === "string"
            ? (result.answer.length > MAX_OUTPUT_STORED ? result.answer.slice(0, MAX_OUTPUT_STORED) + "\n[truncated]" : result.answer)
            : null,
          answerTruncated: typeof result.answer === "string" && result.answer.length > MAX_OUTPUT_STORED,
        };
        let judgeText;
        let judgeError = null;
        let judgeUsage = {};
        let judgeElapsedMs = 0;
        let judgeAttempts = 0;
        let judgeObservedModel = null;
        if (judgeEnabled && result.status === "completed" && !controller.signal.aborted) {
          const judgePrompt = buildJudgePrompt(caseDef, result.answer ?? "");
          const totalAttempts = 1 + opts["judge-retries"];
          for (let attempt = 1; attempt <= totalAttempts; attempt++) {
            judgeAttempts = attempt;
            const judged = await runJudgeInSandbox({
              home: judgeHome.home,
              plan: judgePlan,
              prompt: judgePrompt,
              timeout: opts["judge-timeout"],
              signal: controller.signal,
              workDir: judgeWorkDir,
            });
            judgeElapsedMs += judged.elapsedMs ?? 0;
            judgeObservedModel = judged.observedModel ?? judgeObservedModel;
            for (const key of ["input", "output", "cacheRead", "cacheWrite", "reasoning", "reportedCost"]) {
              judgeUsage[key] = (judgeUsage[key] ?? 0) + (judged.usage?.[key] ?? 0);
            }
            if (judged.status !== "completed") {
              judgeError = `judge-${judged.status}`;
              continue;
            }
            const parsedJudge = parseJudgeResponse(judged.answer);
            if (parsedJudge.ok) {
              judgeText = judged.answer;
              judgeError = null;
              break;
            }
            judgeError = parsedJudge.error;
          }
        } else if (judgeEnabled) {
          judgeError = result.status === "completed" ? "judge-skipped-aborted" : `candidate-${result.status}`;
        }
        const graded = gradeCase({
          caseDef,
          outputText: result.answer ?? "",
          judgeText,
          judgeError,
        });
        Object.assign(row, {
          outputParsed: graded.outputParsed,
          outputParseError: graded.outputParseError,
          hard: graded.hard,
          soft: graded.soft,
          softError: graded.softError,
          judgeAttempts,
          judgeUsage,
          judgeElapsedMs,
          judgeObservedModel,
        });
      } catch (error) {
        row = {
          caseId: caseDef.id,
          split: caseDef.split,
          decisionKind: caseDef.decisionKind,
          gitCommit: caseDef.gitCommit,
          status: "error",
          error: error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300),
          elapsedMs: 0,
          usage: {},
          output: null,
          outputParsed: false,
          outputParseError: "not-run",
          hard: null,
          soft: null,
          softError: "not-run",
        };
      } finally {
        if (snapshot) cleanupTimeTravel(snapshot);
      }
      trials.push(row);
      appendFileSync(trialsFile, JSON.stringify(row) + "\n");
      console.error(`  ${row.status}${row.hard?.applicable ? ` hard=${row.hard.hits}/${row.hard.total}` : ""}${row.soft ? ` soft=${row.soft.softTotal}/9` : ` soft=${row.softError ?? "n/a"}`}`);
    }
  } catch (error) {
    fatal = error;
  } finally {
    process.off("SIGINT", onAbort);
    process.off("SIGTERM", onAbort);
    if (meHome) meHome.cleanup();
    if (judgeHome) judgeHome.cleanup();
    rmSync(tempRoot, { recursive: true, force: true });
  }
  if (fatal) throw fatal;
  const summary = summarizeTrials(trials, dataset);
  writeFileSync(join(runDir, "summary.json"), JSON.stringify({ runId, ...summary }, null, 2) + "\n", { mode: 0o600 });
  if (json) console.log(JSON.stringify({ runId, runDir: relative(REPO_ROOT, runDir), aborted: controller.signal.aborted, ...summary }, null, 2));
  else {
    console.log(`Run ${runId}: recorded ${trials.length}/${selected.length}`);
    for (const split of ["train", "holdout"]) {
      const g = summary.bySplit[split];
      console.log(`${split}: recorded=${g.recorded}/${g.planned} hard=${g.hard.fieldsHit}/${g.hard.fieldsTotal} (${g.hard.fieldAccuracy === null ? "n/a" : (g.hard.fieldAccuracy * 100).toFixed(1) + "%"}) allPass=${g.hard.allPassCases}/${g.hard.applicableCases} soft=${g.soft.mean.total === null ? "n/a" : g.soft.mean.total.toFixed(2)}/9 pass=${g.soft.passCases}/${g.soft.valid}`);
    }
    console.log(`summary: .benchmark/me/runs/${runId}/summary.json`);
  }
  if (controller.signal.aborted) return 130;
  if (trials.length !== selected.length || trials.some(row => row.status !== "completed")) return 2;
  if (judgeEnabled && trials.some(row => !row.soft)) return 1;
  return 0;
}

function reportRun(runId, json) {
  if (!/^[0-9A-Za-z._-]+$/.test(runId || "")) throw new Error("Expected run ID");
  const runDir = join(ME_DIR, "runs", runId);
  const manifest = JSON.parse(readFileSync(join(runDir, "manifest.json"), "utf8"));
  const dataset = loadDataset(join(ME_DIR, manifest.datasetFile || "dataset/cases.json"));
  const lines = readFileSync(join(runDir, "trials.jsonl"), "utf8").trim().split("\n").filter(Boolean);
  const trials = lines.map(line => JSON.parse(line));
  const summary = summarizeTrials(trials, dataset);
  const output = { runId, manifest, summary, trials };
  if (json) console.log(JSON.stringify(output, null, 2));
  else {
    console.log(`Run ${runId} · dataset ${manifest.datasetVersion} · ${manifest.launch.cli}/${manifest.launch.provider}/${manifest.launch.model}/${manifest.launch.thinking}`);
    for (const split of ["train", "holdout"]) {
      const g = summary.bySplit[split];
      console.log(`${split}: recorded=${g.recorded}/${g.planned} hard=${g.hard.fieldsHit}/${g.hard.fieldsTotal} allPass=${g.hard.allPassCases}/${g.hard.applicableCases} soft=${g.soft.mean.total} pass=${g.soft.passCases}/${g.soft.valid}`);
    }
  }
  return output;
}

async function main() {
  const { opts, positionals } = parseOptions(process.argv.slice(2));
  if (opts.help || positionals.length === 0) {
    console.log(HELP);
    return 0;
  }
  const [command] = positionals;
  if (command === "check") return runCheck({ json: opts.json }).ok ? 0 : 1;
  if (command === "plan") {
    runPreviewOrPlan({ opts, json: opts.json });
    return 0;
  }
  if (command === "report") {
    reportRun(positionals[1] ?? undefined, opts.json);
    return 0;
  }
  if (command === "run") {
    if (!opts.execute) {
      runPreviewOrPlan({ opts, json: opts.json });
      return 0;
    }
    return executeRun({ opts, json: opts.json });
  }
  throw new Error(`Unknown command: ${command}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(code => {
    process.exitCode = code;
  }).catch(error => {
    console.error("eval:", error.message);
    process.exitCode = 1;
  });
}
