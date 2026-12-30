import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { assertMemoryReader } from "./support/memory-reader.ts";

const bin = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/bots.mjs");
const readers = ["supervisor", "coordinator", "implementer", "inspector", "researcher", "matt"];

test("standalone business bots expose only read-only memory search from their own tools", t => {
  const home = mkdtempSync(join(tmpdir(), "hb-memory-readers-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const meta = join(home, ".herdr-bots");
  for (const bot of ["curator", ...readers, "editor", "designer", "router"]) {
    cpSync(join(PACKAGE_ROOT, ".herdr-bots/bots", bot), join(meta, "bots", bot), {
      recursive: true, filter: path => !basename(path).includes(".local."),
    });
  }
  function cli(...args: string[]) {
    return JSON.parse(execFileSync(process.execPath, [bin, ...args, "--home", home, "--json"], {
      cwd: home, encoding: "utf8", timeout: 10_000,
      env: { ...process.env, PATH: home, HERDR_MEMORY_NO_EMBED: "1" },
    }));
  }
  cli("setup");
  for (const bot of readers) {
    const tools = cli("tools", "ls", "--all", "--bot", bot);
    assert.equal(tools.length, 1, bot);
    const [{ name, mode, source, sourcePath, status }] = tools;
    assert.deepEqual([name, mode, source, status], ["memory-search", "ro", "bot", "available"], bot);
    assert.equal(sourcePath, join(meta, "bots", bot, "tools/memory-search.mjs"));
    assertMemoryReader(cli("resolve", bot, "--no-board"));
  }
  assertMemoryReader(cli("resolve", "matt", "--mode", "ro", "--no-board"));
  for (const bot of ["editor", "designer", "router"]) {
    assert.deepEqual(cli("tools", "ls", "--all", "--bot", bot), [], bot);
  }
  assert.equal(existsSync(join(meta, "runtime/memory")), false);
});
