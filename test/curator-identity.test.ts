import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { stores, uri } from "./support/curator-stores.ts";

function peerWorkspace(t: TestContext) {
  const fixture = stores(t);
  const { home, meta, json } = fixture;
  json(["setup"]);
  const peer = join(home, "peer B");
  const bots = join(peer, ".herdr-bots/bots");
  cpSync(join(meta, "bots/curator"), join(bots, "curator"), { recursive: true });
  cpSync(join(import.meta.dirname, "../.herdr-bots/bots/inspector"), join(bots, "inspector"), { recursive: true });
  writeFileSync(join(meta, "peers.jsonc"), JSON.stringify({ other: peer }));
  return { ...fixture, peer };
}

test("borrowed Bots search only the caller Workspace's shared store under the launch plan identity", t => {
  const { peer, json, seed, calls, memory } = peerWorkspace(t);
  for (const name of ["curator", "inspector"]) seed(`bots/${name}`, [{ uri, text: "private", score: 3 }]);

  for (const ref of ["./peer B:inspector", "other:curator"]) {
    const { childEnvVars } = json(["resolve", ref, "--no-board"]);
    assert.equal(childEnvVars.BOTS_CURRENT_BOT, ref.startsWith(".") ? `${peer}:inspector` : ref);
    const search = (input: object, status = 0) => json(["tools", "run", "memory-search", "--input",
      JSON.stringify(input)], childEnvVars, status);
    assert.deepEqual(search({ query: "shared" }).data.hits.map((hit: { snippet: string }) => hit.snippet), ["shared"]);
    assert.equal(search({ action: "view", uri, layer: "all" }).data.frames.length, 1);
    assert.equal(search({ action: "timeline", layer: "repo" }).data.entries.length, 1);
    for (const request of [{ layer: "bot" }, { bot: "inspector" }, { bot: "curator" }, { bot: "alpha" }]) {
      assert.match(search({ query: "private", ...request }, 1).error, /bot/i);
    }
  }
  assert.deepEqual(new Set(calls().map(([, file]) => file)), new Set([join(memory, "repo.mv2")]));
});

test("only an unset identity grants direct operator access to workspace evidence", t => {
  const { home, meta, json, run } = stores(t);
  mkdirSync(join(home, ".scratch/pass"), { recursive: true });
  writeFileSync(join(home, ".scratch/pass/result.md"), "private evidence");
  writeFileSync(join(meta, "bots/curator/AGENTS.local.md"), "`private/file.md`");
  const harvest = ["tools", "run", "harvest-records", "--bot", "curator"];
  const audit = ["tools", "run", "audit-l1", "--bot", "curator"];
  const { digest, nextWatermark } = json(harvest).data;
  assert.match(digest, /private evidence/);
  assert.equal(json(audit).data.files[0].findings[0].reference, "private/file.md");
  json(["setup"]);
  const { childEnvVars } = json(["resolve", "curator", "--no-board"]);
  const write = ["tools", "run", "memory-write", "--bot", "curator", "--input",
    JSON.stringify({ nextWatermark })];
  for (const bot of ["", "  ", " curator", "curator ", "../curator", ":curator", "peer:", " peer:curator"]) {
    const env = { ...childEnvVars, BOTS_CURRENT_BOT: bot };
    assert.match(run({ query: "shared" }, env, 1).error, /bot|identity/i);
    for (const command of [harvest, audit, write]) assert.match(json(command, env, 1).error, /bot|identity/i);
  }
});

test("selecting curator tools cannot grant workspace access to business or borrowed sessions", t => {
  const { meta, json, memory } = peerWorkspace(t);
  cpSync(join(import.meta.dirname, "../.herdr-bots/bots/implementer"), join(meta, "bots/implementer"), { recursive: true });
  const nextWatermark = json(["tools", "run", "harvest-records", "--bot", "curator"]).data.nextWatermark;
  for (const ref of ["implementer", "other:curator", "./peer B:curator"]) {
    const { childEnvVars } = json(["resolve", ref, "--no-board"]);
    assert.equal(childEnvVars.BOTS_CURRENT_MODE, "rw");
    for (const tool of ["audit-l1", "harvest-records", "memory-write"]) {
      const input = tool === "memory-write" ? { nextWatermark } : {};
      const denied = json(["tools", "run", tool, "--bot", "curator", "--input", JSON.stringify(input)], childEnvVars, 1);
      assert.match(denied.error, /only.*curator/i);
    }
    assert.equal(existsSync(join(memory, "watermark.json")), false);
  }
});

test("drive-qualified peer identities grant shared access only", t => {
  const { run } = stores(t);
  const windows = { BOTS_CURRENT_BOT: "D:\\peer B:curator" };
  assert.equal(run({ query: "shared" }, windows).data.hits[0].snippet, "shared");
  assert.match(run({ query: "private", bot: "alpha" }, windows, 1).error, /bot/i);
});
