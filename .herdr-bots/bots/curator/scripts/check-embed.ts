// Run with `node --test .herdr-bots/bots/curator/scripts/check-embed.ts` on a host with Python.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { MODEL, EMBEDDING_DIMENSION } from "../embeddings.mjs";

const python = process.platform === "win32" ? "python" : "python3";
const script = join(import.meta.dirname, "embed.py");

test("the standalone Python helper and memvid adapter agree on the Qwen model", () => {
  const model = execFileSync(python, ["-I", "-B", "-S", "-c",
    'import runpy, sys; print(runpy.run_path(sys.argv[1])["MODEL"])', script], {
    encoding: "utf8", timeout: 5000,
  }).trim();
  assert.equal(model, "Qwen/Qwen3-Embedding-0.6B");
  assert.equal(MODEL, model);
  assert.equal(EMBEDDING_DIMENSION, 1024);
});

function runHelper(input: string, disabled = false) {
  const cache = mkdtempSync(join(tmpdir(), "curator-embed-"));
  try {
    const result = spawnSync(python, ["-I", "-B", "-S", script], {
      cwd: cache,
      input,
      encoding: "utf8",
      timeout: 5000,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        HOME: cache,
        XDG_CACHE_HOME: cache,
        HERDR_MEMORY_NO_EMBED: disabled ? "1" : "0",
      },
    });
    assert.ifError(result.error);
    assert.equal(result.stdout, "");
    assert.deepEqual(readdirSync(cache), []);
    return result;
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
}

test("disabled embedding stops before reading private input or loading dependencies", () => {
  const result = runHelper("private text", true);
  assert.equal(result.status, 1);
  assert.equal(result.stderr.trim(), "Embedding disabled");
});

test("unprepared embeddings leave the empty model cache untouched", () => {
  const result = runHelper(JSON.stringify({ kind: "document", text: "private text" }));
  assert.equal(result.status, 1);
  assert.equal(result.stderr.trim(), "Local embedding model unavailable");
});

test("embedding rejects malformed requests before loading the model and keeps input private", () => {
  for (const input of ["private text", "null", '{"kind":"other","text":"private"}', '{"kind":"query","text":" "}']) {
    const result = runHelper(input);
    assert.equal(result.status, 1);
    assert.equal(result.stderr.trim(), "Invalid embedding request");
  }
});
