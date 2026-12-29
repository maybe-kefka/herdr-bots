import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const MODEL = "Qwen/Qwen3-Embedding-0.6B";
export const EMBEDDING_DIMENSION = 1024;
export const MODEL_TAG = "curator.model";
export const EMBEDDING_DIMENSION_TAG = "memvid.embedding.dimension";
const EMBED_TIMEOUT_MS = 30_000;
const UNIT_NORM_TOLERANCE = 1e-5;
const script = fileURLToPath(new URL("./scripts/embed.py", import.meta.url));

export function hasEmbedding(frame) {
  return frame.extra_metadata?.[MODEL_TAG] === MODEL &&
    frame.extra_metadata[EMBEDDING_DIMENSION_TAG] === String(EMBEDDING_DIMENSION);
}

export function embed(kind, text) {
  if (process.env.HERDR_MEMORY_NO_EMBED === "1") return null;
  try {
    const output = execFileSync("uv", ["run", "--offline", "--no-config", "--no-project", "--no-python-downloads",
      "--script", script], {
      encoding: "utf8", timeout: EMBED_TIMEOUT_MS, stdio: "pipe", input: JSON.stringify({ kind, text }),
    });
    const result = JSON.parse(output);
    const vector = result.vector;
    if (result.model !== MODEL || result.dimension !== EMBEDDING_DIMENSION) return null;
    if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSION || !vector.every(Number.isFinite)) return null;
    if (Math.abs(Math.hypot(...vector) - 1) > UNIT_NORM_TOLERANCE) return null;
    return vector;
  } catch {
    // Embedding is optional. Keep private input and helper diagnostics out of tool output.
    return null;
  }
}
