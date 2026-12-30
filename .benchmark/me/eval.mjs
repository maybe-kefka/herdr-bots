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
import { safeName } from "./lib/pi.mjs";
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
  --repeats <n>           Independent samples per case (positive integer, default 1)
  --timeout <seconds>     Per-case me deadline (default 180)
  --judge-timeout <sec>   Per-attempt judge deadline (default 180)
  --judge-retries <n>     Extra judge attempts after invalid output (default 1)
  --no-judge              Skip soft grading (hard metrics only)
  --json                  Machine-readable stdout`;

const STRING_FLAGS = new Set([
  "split", "case", "home", "config", "launch", "cli", "provider", "model", "thinking",
  "judge-launch", "judge-cli", "judge-provider", "judge-model", "judge-thinking",
  "timeout", "judge-timeout", "judge-retries", "repeats",
]);
const BOOLEAN_FLAGS = new Set(["execute", "json", "no-judge", "help"]);

function parseOptions(argv) {
  const opts = { split: "all", cases: [], repeats: 1, timeout: 180, "judge-timeout": 180, "judge-retries": 1 };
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
    else if (key === "repeats") {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
        throw new Error("Expected positive integer for --repeats");
      }
      opts.repeats = Number(value);
    } else if (["timeout", "judge-timeout", "judge-retries"].includes(key)) {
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

function piVersion(cwd) {
  const result = spawnSync("pi", ["--version"], {
    cwd, env: { PATH: process.env.PATH, HOME: cwd, NO_COLOR: "1" },
    encoding: "utf8", timeout: 3000, maxBuffer: 4096, stdio: ["ignore", "pipe", "ignore"],
  });
  if (result.status !== 0) return null;
  return result.stdout.trim().match(/^(?:pi\s+)?v?(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)$/i)?.[1] ?? null;
}

function candidateMetadata(plan) {
  const { args = [], context } = plan.cliCommand;
  const flag = args.indexOf("--tools");
  const tools = flag < 0 ? plan.bot?.tools ?? [] : args[flag + 1].split(",");
  return {
    candidateTools: args.includes("--no-tools") ? [] : tools.map(safeName).filter(Boolean),
    candidateSkills: (context?.skillEntries ?? []).map(entry => safeName(entry.name)).filter(Boolean),
  };
}

function toolSummary({ tools = 0, toolCalls = [] } = {}) {
  const groups = Object.groupBy(toolCalls, call => call.name);
  return { tools, toolNames: Object.fromEntries(Object.entries(groups).map(([name, calls]) => [name, calls.length])) };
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

function runSettings({ opts, selected, mePlan, judgePlan, judgeEnabled }) {
  const meLaunch = mePlan.launch;
  const judgeLaunch = judgePlan?.launch;
  const samples = selected.length * opts.repeats;
  return {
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
    repeats: opts.repeats,
    maxCalls: samples * (1 + (judgeEnabled ? 1 + opts["judge-retries"] : 0)),
    worstCaseSeconds: samples * (opts.timeout + (judgeEnabled ? (1 + opts["judge-retries"]) * opts["judge-timeout"] : 0)),
  };
}

function preparePlans({ opts, botDir, configSource, workspaceRoot, tmpRoot, cwd }) {
  function prepare(launchOptions, dir) {
    const { home } = createIsolatedHome({ botDir, configSource, launchOptions, tmpRoot });
    const plan = resolveMePlan({ home, cwd: dir, launchOptions, repoRoot: workspaceRoot });
    prepareSanitizedPiConfig({ home, plan });
    return { home, plan };
  }
  const meOpts = launchOptions(false, opts);
  const judgeOpts = launchOptions(true, opts);
  const candidate = prepare(meOpts, cwd);
  const judgeEnabled = !opts["no-judge"];
  const judge = judgeEnabled ? prepare(Object.keys(judgeOpts).length ? judgeOpts : meOpts, tmpRoot) : null;
  return { mePlan: candidate.plan, meHome: candidate.home, judgePlan: judge?.plan, judgeHome: judge?.home, judgeEnabled };
}

function resolveRunLaunch(options) {
  const tmpRoot = mkdtempSync(join(tmpdir(), "me-plan-"));
  try {
    const { mePlan, judgePlan, judgeEnabled } = preparePlans({ ...options, tmpRoot, cwd: tmpRoot });
    return { mePlan, judgePlan, judgeEnabled };
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true });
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
  const previewData = {
    previewOnly: true,
    dataset: datasetSummary(dataset, selected),
    workspace: {
      botDigest: hashDirectory(botDir),
      configSource: configSource ? "provided" : "generated-minimal",
    },
    ...runSettings({ opts, selected, mePlan, judgeEnabled, judgePlan }),
    plannedCases: selected.map(item => ({ id: item.id, split: item.split, decisionKind: item.decisionKind })),
  };
  if (json) console.log(JSON.stringify(previewData, null, 2));
  else {
    console.log("Preview only. Add --execute to start agents and judges.");
    console.log(`dataset ${dataset.datasetVersion}: ${selected.length} active cases (${selected.filter(c => c.split === "train").length} train, ${selected.filter(c => c.split === "holdout").length} holdout)`);
    console.log(`launch: ${mePlan.launch.cli} / ${mePlan.launch.provider ?? "default"} / ${mePlan.launch.model ?? "(default)"} / thinking=${mePlan.launch.thinking ?? "-"} / mode=ro`);
    console.log(`judge: ${judgeEnabled ? `${judgePlan.launch.cli} / ${judgePlan.launch.provider ?? "default"} / ${judgePlan.launch.model ?? "(default)"} / thinking=${judgePlan.launch.thinking ?? "-"}` : "disabled"}`);
    console.log(`cases: ${selected.map(c => c.id).join(", ")}`);
    console.log(`plan: ${opts.repeats} sample(s) per case, max ${previewData.maxCalls} model calls, worst case ${previewData.worstCaseSeconds}s`);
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
  const judgeEnabled = !opts["no-judge"];
  const sampleCount = selected.length * opts.repeats;

  const runId = makeRunId();
  const runDir = join(ME_DIR, "runs", runId);
  mkdirSync(runDir, { recursive: true, mode: 0o700 });
  const trialsFile = join(runDir, "trials.jsonl");
  writeFileSync(trialsFile, "", { mode: 0o600 });

  const tempRoot = mkdtempSync(join(tmpdir(), "me-eval-run-"));
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  process.on("SIGINT", onAbort);
  process.on("SIGTERM", onAbort);
  const trials = [];
  let manifest;
  try {
    // Pin the candidate and supplied launch config before creating fresh sample homes.
    const frozen = createIsolatedHome({ botDir, configSource, tmpRoot: tempRoot });
    const options = { opts, workspaceRoot, botDir: frozen.botDir, configSource: configSource ? frozen.configFile : null };
    const plans = resolveRunLaunch(options);
    manifest = {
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
      bot: { digest: hashDirectory(frozen.botDir), files: "excludes local memory" },
      ...runSettings({ opts, selected, ...plans }),
      ...candidateMetadata(plans.mePlan),
      piVersion: piVersion(tempRoot),
      sandboxHash: digest(readFileSync(join(ME_DIR, "lib/sandbox.mjs"))),
      promptHash: digest(readFileSync(join(ME_DIR, "lib/prompt.mjs"))),
      node: process.version,
      platform: process.platform,
    };
    const manifestText = JSON.stringify(manifest, (key, value) => {
      if (typeof value === "string" && /^(?:[A-Za-z]:)?[\\/]/.test(value)) return null;
      return value;
    }, 2) + "\n";
    assertNoLeaks(manifestText, "manifest");
    writeFileSync(join(runDir, "manifest.json"), manifestText, { mode: 0o600 });
    console.error(`Run ${runId}: ${selected.length} active cases, ${opts.repeats} sample(s) each`);

    for (let index = 0; index < sampleCount; index++) {
      if (controller.signal.aborted) break;
      const caseDef = selected[index % selected.length];
      const repeatIndex = Math.floor(index / selected.length) + 1;
      console.error(`[${index + 1}/${sampleCount}] ${caseDef.id} ${caseDef.split} ${caseDef.decisionKind} repeat=${repeatIndex}`);
      const tmpRoot = mkdtempSync(join(tempRoot, "sample-"));
      let snapshot;
      let row;
      try {
        snapshot = createTimeTravelSnapshot(workspaceRoot, caseDef.gitCommit, { tmpRoot });
        const { mePlan: casePlan, meHome, judgePlan, judgeHome } = preparePlans({ ...options, tmpRoot, cwd: snapshot.tree });
        const prompt = buildDecisionPrompt(caseDef.input, {
          decisionAt: caseDef.decisionAt,
          repo: caseDef.repo,
        });
        const result = await runPiInSandbox({
          home: meHome,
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
          candidate: toolSummary(result),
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
              home: judgeHome,
              plan: judgePlan,
              prompt: judgePrompt,
              timeout: opts["judge-timeout"],
              signal: controller.signal,
              tmpRoot,
            });
            judgeElapsedMs += judged.elapsedMs ?? 0;
            judgeObservedModel = judged.observedModel ?? judgeObservedModel;
            for (const key of ["input", "output", "cacheRead", "cacheWrite", "reasoning", "totalTokens", "reportedCost"]) {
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
          candidate: row?.candidate ?? toolSummary(),
          error: error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300),
          elapsedMs: row?.elapsedMs ?? 0,
          usage: row?.usage ?? {},
          output: null,
          outputParsed: false,
          outputParseError: "not-run",
          hard: null,
          soft: null,
          softError: "not-run",
        };
      } finally {
        if (snapshot) cleanupTimeTravel(snapshot);
        rmSync(tmpRoot, { recursive: true, force: true });
      }
      if (opts.repeats > 1) row.repeatIndex = repeatIndex;
      trials.push(row);
      appendFileSync(trialsFile, JSON.stringify(row) + "\n");
      console.error(`  ${row.status}${row.hard?.applicable ? ` hard=${row.hard.hits}/${row.hard.total}` : ""}${row.soft ? ` soft=${row.soft.softTotal}/9` : ` soft=${row.softError ?? "n/a"}`}`);
    }
  } finally {
    process.off("SIGINT", onAbort);
    process.off("SIGTERM", onAbort);
    rmSync(tempRoot, { recursive: true, force: true });
  }
  const summary = summarizeTrials(trials, dataset, manifest);
  writeFileSync(join(runDir, "summary.json"), JSON.stringify({ runId, ...summary }, null, 2) + "\n", { mode: 0o600 });
  if (json) console.log(JSON.stringify({ runId, runDir: relative(REPO_ROOT, runDir), aborted: controller.signal.aborted, ...summary }, null, 2));
  else {
    console.log(`Run ${runId}: recorded ${trials.length}/${sampleCount}`);
    for (const split of ["train", "holdout"]) {
      const g = summary.bySplit[split];
      console.log(`${split}: recorded=${g.recorded}/${g.planned} hard=${g.hard.fieldsHit}/${g.hard.fieldsTotal} (${g.hard.fieldAccuracy === null ? "n/a" : (g.hard.fieldAccuracy * 100).toFixed(1) + "%"}) allPass=${g.hard.allPassCases}/${g.hard.applicableCases} soft=${g.soft.mean.total === null ? "n/a" : g.soft.mean.total.toFixed(2)}/9 pass=${g.soft.passCases}/${g.soft.valid}`);
    }
    console.log(`summary: .benchmark/me/runs/${runId}/summary.json`);
  }
  if (controller.signal.aborted) return 130;
  if (trials.length !== sampleCount || trials.some(row => row.status !== "completed")) return 2;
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
  const summary = summarizeTrials(trials, dataset, manifest);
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
