import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const model = "Qwen/Qwen3-Embedding-0.6B";
const dimension = 1024;
const EMBED_TIMEOUT_MS = 30_000;
const UNIT_NORM_TOLERANCE = 1e-5;
const script = fileURLToPath(new URL("./scripts/embed.py", import.meta.url));

export function hasEmbedding(frame) {
  return frame.extra_metadata?.["curator.model"] === model &&
    frame.extra_metadata["memvid.embedding.dimension"] === String(dimension);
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
    if (result.model !== model || result.dimension !== dimension || !Array.isArray(vector) ||
        vector.length !== dimension || !vector.every(Number.isFinite) || Math.abs(Math.hypot(...vector) - 1) > UNIT_NORM_TOLERANCE) return null;
    return vector;
  } catch {
    // Embedding is optional. Keep private input and helper diagnostics out of tool output.
    return null;
  }
}
