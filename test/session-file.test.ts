import assert from "node:assert/strict";
import { appendFileSync, linkSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readSessionFile, readSessionHead } from "../dist/workspace/session-file.js";

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-session-file-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root, path: join(root, "session.jsonl") };
}

test("bounded session windows keep verification headers separate from the contiguous JSONL tail", t => {
  const { root, path } = fixture(t);
  const header = '{"input":"[TASK] task_id=first"}\n';
  const tail = '{"output":"last"}\n';
  writeFileSync(path, `${header}{"large":"${"x".repeat(9 * 1024 * 1024)}"}\n${tail}`);
  const location = readSessionHead(root, path);
  assert.equal(location.head, header);
  const file = readSessionFile(location);
  assert.equal(file.head, header);
  assert.equal(file.body, tail);
  assert.equal(file.truncated, true);
  assert.equal(file.stamp, location.stamp);
});

test("a session identity permits appends but rejects replacement at the same path", t => {
  const { root, path } = fixture(t);
  writeFileSync(path, '{"id":"a"}\n');
  const location = readSessionHead(root, path);
  appendFileSync(path, '{"input":"new"}');
  const updated = readSessionFile(location);
  assert.equal(updated.body, '{"id":"a"}\n{"input":"new"}');
  assert.equal(updated.truncated, false);
  assert.notEqual(updated.stamp, location.stamp);
  renameSync(path, join(root, "previous.jsonl"));
  writeFileSync(path, '{"id":"b"}\n');
  assert.equal(readSessionFile(location), null);
});

test("session readers refuse paths outside the trusted root and linked files", t => {
  const { root, path } = fixture(t);
  const outside = fixture(t);
  writeFileSync(outside.path, '{"id":"unrelated"}');
  assert.equal(readSessionHead(root, outside.path), null);
  assert.equal(readSessionHead(root, root), null);
  assert.equal(readSessionHead(root, path), null);
  linkSync(outside.path, path);
  assert.equal(readSessionHead(root, path), null);
  rmSync(path);
  const link = join(root, "linked");
  symlinkSync(outside.root, link, process.platform === "win32" ? "junction" : "dir");
  assert.equal(readSessionHead(root, join(link, "session.jsonl")), null);
  assert.equal(readSessionHead(link, join(link, "session.jsonl")), null);
});

test("session lookup requires canonical paths, including across linked parent segments", t => {
  const { root, path } = fixture(t);
  const outside = fixture(t);
  const nested = join(outside.root, "nested");
  mkdirSync(nested);
  writeFileSync(path, '{"id":"local"}');
  writeFileSync(outside.path, '{"id":"unrelated"}');
  const link = join(root, "link");
  symlinkSync(nested, link, process.platform === "win32" ? "junction" : "dir");
  assert.equal(readSessionHead(root, `${root}/./session.jsonl`), null);
  assert.equal(readSessionHead(root, `${link}/../session.jsonl`), null);
});
