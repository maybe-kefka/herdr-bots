import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { cleanupSandbox, prepareEvidenceDir } from "../test/windows-regression-fs.mjs";

function temp(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-win-fs-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("default evidence runs use fresh exclusive directories and never touch earlier evidence", t => {
  const root = temp(t);
  const tempRoot = join(root, "temp");
  mkdirSync(tempRoot);
  const first = prepareEvidenceDir({ tempRoot });
  assert.equal(first.mode, "default");
  assert.equal(first.dir.startsWith(join(tempRoot, "hb-win-regression-evidence-")), true);
  assert.equal(existsSync(first.dir), true);

  mkdirSync(join(first.dir, "logs"));
  const sentinels = {
    "logs/01-existing.json": '{"old":true}\n',
    "logs/02-sentinel.json": "keep-me\n",
    "transcript.log": "existing transcript\n",
    "summary.json": '{"status":"old"}\n',
  };
  for (const [rel, content] of Object.entries(sentinels)) {
    writeFileSync(join(first.dir, rel), content, "utf8");
  }
  const before = Object.fromEntries(Object.keys(sentinels).map(rel => [rel, readFileSync(join(first.dir, rel), "utf8")]));

  const second = prepareEvidenceDir({ tempRoot });
  assert.equal(second.mode, "default");
  assert.notEqual(second.dir, first.dir);
  assert.equal(existsSync(second.dir), true);
  assert.deepEqual(readdirSync(second.dir), [], "a fresh default evidence directory starts empty");
  for (const [rel, content] of Object.entries(before)) {
    assert.equal(readFileSync(join(first.dir, rel), "utf8"), content, `earlier evidence changed: ${rel}`);
  }
  assert.deepEqual(readdirSync(join(first.dir, "logs")).sort(), ["01-existing.json", "02-sentinel.json"]);
});

test("explicit evidence directory refuses existing data and accepts a new path", t => {
  const root = temp(t);
  const tempRoot = join(root, "temp");
  mkdirSync(tempRoot);
  const existing = join(root, "existing evidence");
  mkdirSync(join(existing, "logs"), { recursive: true });
  const sentinels = {
    "logs/sentinel.json": '{"sentinel":1}\n',
    "transcript.log": "old transcript\n",
    "summary.json": '{"status":"old"}\n',
    "unrelated.txt": "leave me\n",
  };
  for (const [rel, content] of Object.entries(sentinels)) writeFileSync(join(existing, rel), content, "utf8");
  const listingBefore = readdirSync(existing).sort();

  assert.throws(
    () => prepareEvidenceDir({ tempRoot, evidenceDir: existing }),
    (err: unknown) => (err as NodeJS.ErrnoException).code === "EEXIST_EVIDENCE" &&
      /already exists/i.test(String((err as Error).message))
  );
  assert.deepEqual(readdirSync(existing).sort(), listingBefore);
  for (const [rel, content] of Object.entries(sentinels)) {
    assert.equal(readFileSync(join(existing, rel), "utf8"), content, `existing evidence changed: ${rel}`);
  }

  const fresh = join(root, "nested", "new evidence");
  const prepared = prepareEvidenceDir({ tempRoot, evidenceDir: fresh });
  assert.equal(prepared.mode, "explicit");
  assert.equal(prepared.dir, resolve(fresh));
  assert.equal(existsSync(fresh), true);
  assert.deepEqual(readdirSync(fresh), []);
  assert.throws(
    () => prepareEvidenceDir({ tempRoot, evidenceDir: fresh }),
    (err: unknown) => (err as NodeJS.ErrnoException).code === "EEXIST_EVIDENCE"
  );
  assert.deepEqual(readdirSync(fresh), [], "refused explicit path stays empty");
});

test("cleanupSandbox reports requested, executed, removed, kept and failure states accurately", t => {
  const root = temp(t);
  const kept = join(root, "kept sandbox");
  mkdirSync(kept);
  writeFileSync(join(kept, "file.txt"), "keep\n", "utf8");
  let state = cleanupSandbox({ sandboxBase: kept, keepSandbox: true });
  assert.deepEqual(state, {
    requested: false, executed: false, removed: false, kept: true, sandboxExists: true, error: null,
  });
  assert.equal(readFileSync(join(kept, "file.txt"), "utf8"), "keep\n");

  const removedDir = join(root, "removed sandbox");
  mkdirSync(join(removedDir, "nested"), { recursive: true });
  writeFileSync(join(removedDir, "nested", "file.txt"), "delete\n", "utf8");
  state = cleanupSandbox({ sandboxBase: removedDir, keepSandbox: false });
  assert.deepEqual(state, {
    requested: true, executed: true, removed: true, kept: false, sandboxExists: false, error: null,
  });
  assert.equal(existsSync(removedDir), false);

  const failedDir = join(root, "failed sandbox");
  mkdirSync(failedDir);
  writeFileSync(join(failedDir, "file.txt"), "still here\n", "utf8");
  state = cleanupSandbox({
    sandboxBase: failedDir,
    keepSandbox: false,
    remove: () => {
      throw new Error("simulated cleanup failure");
    },
  });
  assert.deepEqual(state, {
    requested: true, executed: true, removed: false, kept: false, sandboxExists: true,
    error: "simulated cleanup failure",
  });
  assert.equal(readFileSync(join(failedDir, "file.txt"), "utf8"), "still here\n");

  state = cleanupSandbox({ sandboxBase: "", keepSandbox: false });
  assert.deepEqual(state, {
    requested: true, executed: false, removed: false, kept: false, sandboxExists: false, error: null,
  });
});
