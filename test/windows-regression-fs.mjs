import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

function existingEvidenceError(target) {
  const error = new Error(`Evidence directory already exists; choose a new path or omit --evidence-dir: ${target}`);
  error.code = "EEXIST_EVIDENCE";
  return error;
}

export function prepareEvidenceDir({ tempRoot, evidenceDir = null }) {
  if (evidenceDir) {
    const dir = resolve(evidenceDir);
    if (existsSync(dir)) throw existingEvidenceError(dir);
    mkdirSync(dirname(dir), { recursive: true });
    try {
      mkdirSync(dir);
    } catch (error) {
      if (error && error.code === "EEXIST") throw existingEvidenceError(dir);
      throw error;
    }
    return { dir, mode: "explicit", created: true };
  }
  const dir = mkdtempSync(join(tempRoot, "hb-win-regression-evidence-"));
  return { dir, mode: "default", created: true };
}

export function cleanupSandbox({ sandboxBase, keepSandbox = false, remove = rmSync }) {
  const hasBase = Boolean(sandboxBase);
  const state = {
    requested: !keepSandbox,
    executed: false,
    removed: false,
    kept: false,
    sandboxExists: Boolean(hasBase && existsSync(sandboxBase)),
    error: null,
  };
  if (keepSandbox) {
    state.kept = state.sandboxExists;
    return state;
  }
  if (!hasBase) return state;
  state.executed = true;
  try {
    remove(sandboxBase, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
  }
  state.sandboxExists = existsSync(sandboxBase);
  state.removed = !state.sandboxExists && !state.error;
  return state;
}
