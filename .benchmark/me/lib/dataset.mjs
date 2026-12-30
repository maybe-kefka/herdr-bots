import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ME_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_DATASET = join(ME_DIR, "dataset/cases.json");
export const ACTIVE_STATUS = "active";

export const digest = value => createHash("sha256").update(value).digest("hex");

export function loadDataset(file = DEFAULT_DATASET) {
  const text = readFileSync(file, "utf8");
  const dataset = JSON.parse(text);
  validateDataset(dataset);
  return dataset;
}

export function validateDataset(dataset) {
  if (dataset?.schemaVersion !== "me-decision-bench/v2") {
    throw new Error(`Unexpected schemaVersion: ${dataset?.schemaVersion}`);
  }
  if (typeof dataset.datasetVersion !== "string" || !/^\d+\.\d+\.\d+$/.test(dataset.datasetVersion)) {
    throw new Error(`Invalid datasetVersion: ${dataset.datasetVersion}`);
  }
  if (!Array.isArray(dataset.cases) || dataset.cases.length === 0) {
    throw new Error("Dataset has no cases");
  }
  const ids = new Set();
  for (const item of dataset.cases) {
    if (!item || typeof item.id !== "string" || ids.has(item.id)) {
      throw new Error(`Duplicate or invalid case id: ${item?.id}`);
    }
    ids.add(item.id);
    if (!/^[0-9a-f]{40}$/.test(item.gitCommit || "")) {
      throw new Error(`Invalid gitCommit on ${item.id}`);
    }
    if (!["active", "superseded", "retracted"].includes(item.status)) {
      throw new Error(`Invalid status on ${item.id}: ${item.status}`);
    }
    if (![null, "principle_correction", "new_evidence_shift", "unsolicited_new_requirement"].includes(item.revisionType)) {
      throw new Error(`Invalid revisionType on ${item.id}: ${item.revisionType}`);
    }
    if (Object.hasOwn(item, "questionClarity") &&
        (typeof item.questionClarity !== "string" || !item.questionClarity.trim())) {
      throw new Error(`Invalid questionClarity on ${item.id}`);
    }
    if (!["train", "holdout"].includes(item.split)) {
      throw new Error(`Invalid split on ${item.id}: ${item.split}`);
    }
    if (!["ask", "followup_ruling"].includes(item.decisionKind)) {
      throw new Error(`Invalid decisionKind on ${item.id}: ${item.decisionKind}`);
    }
  }
  const policy = dataset.scoringPolicy ?? {};
  if (!Array.isArray(policy.scoreableStatuses) || !policy.scoreableStatuses.includes(ACTIVE_STATUS)) {
    throw new Error("scoringPolicy.scoreableStatuses must include active");
  }
  return dataset;
}

export function isScoreable(item, dataset) {
  const allowed = dataset?.scoringPolicy?.scoreableStatuses ?? [ACTIVE_STATUS];
  return item.status === ACTIVE_STATUS && allowed.includes(item.status);
}

export function selectActiveCases(dataset, { split = "all", ids = [] } = {}) {
  const wanted = new Set(ids);
  const chosen = dataset.cases.filter(item => isScoreable(item, dataset) &&
    (split === "all" || item.split === split) &&
    (wanted.size === 0 || wanted.has(item.id)));
  return chosen;
}

export function retiredCases(dataset) {
  return dataset.cases.filter(item => !isScoreable(item, dataset));
}

export function datasetSha(dataset) {
  return digest(JSON.stringify(dataset));
}

export function caseFingerprint(item) {
  return digest(JSON.stringify({
    id: item.id,
    decisionAt: item.decisionAt,
    gitCommit: item.gitCommit,
    decisionKind: item.decisionKind,
    status: item.status,
    split: item.split,
    input: item.input,
    groundTruth: item.groundTruth,
  }));
}

export function computeStats(cases) {
  const active = cases.filter(c => c.status === "active");
  const byStatus = {};
  const bySplit = {};
  const activeBySplit = {};
  const activeByKind = {};
  for (const item of cases) {
    byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;
    bySplit[item.split] = (bySplit[item.split] ?? 0) + 1;
    if (item.status === "active") {
      activeBySplit[item.split] = (activeBySplit[item.split] ?? 0) + 1;
      activeByKind[item.decisionKind] = (activeByKind[item.decisionKind] ?? 0) + 1;
    }
  }
  return { total: cases.length, active: active.length, byStatus, bySplit, activeBySplit, activeByDecisionKind: activeByKind };
}
