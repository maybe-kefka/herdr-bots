import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { loadConfig, runtimeEntries, withRuntimeEntries } from "@herdr-bots/bots/config";
import { loadConfig as loadBoardConfig, resolveBoardConfig, resolveSettingLayers } from "@herdr-bots/board/config";

const root = join(import.meta.dirname, "..");
const entry = join(root, "skills/herdr-bots/scripts/bots.mjs");

test("existing settings allow task skill reads while pure previews keep the core session", t => {
  const cwd = mkdtempSync(join(tmpdir(), "bots-config-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const cli = (args: string[], env = process.env) => JSON.parse(execFileSync(process.execPath, [entry, ...args, "--json"], {
    cwd, env, encoding: "utf8", timeout: 10_000,
  }));
  const { localConfigFile } = cli(["setup", "--with-implementer"]);
  writeFileSync(localConfigFile, JSON.stringify({ defaults: { launch: { cli: "pi" }, board: false } }));
  const skill = cli(["skills", "read", "board-cli"], {
    ...process.env, BOTS_CURRENT_BOT: "implementer", BOTS_CURRENT_MODE: "ro",
    BOTS_SESSION_SKILL_DIRS: JSON.stringify([join(root, "skills/herdr-bots/scripts/assets/board-cli")]),
  });
  assert.equal(skill.name, "board-cli");
  assert.equal(skill.source, "extension");
  const plan = cli(["resolve", "implementer", "--mode", "ro"]);
  assert.equal(plan.sessionProfile.mode, "ro");
  assert.doesNotMatch(JSON.stringify(plan), /"board\w*":|board-cli|BOTS_SESSION_SKILL_DIRS/i);
});

test("pure config retains core overrides and skips declared extension keys in every layer", t => {
  const home = mkdtempSync(join(tmpdir(), "bots-inherit-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const parent = join(home, "base.jsonc");
  writeFileSync(parent, JSON.stringify({
    defaults: { board: false, trust: "never" },
    board: { host: "localhost", port: 0, publicUrl: null },
  }));
  const candidate = JSON.stringify({
    extends: "../base.jsonc",
    board: { defaultWorkspace: ".." },
    bots: { reader: { board: true, spawn: false } },
    roles: { "crew/member": { board: false, bot: "reader" } },
  });
  const config = loadConfig(home, candidate);
  assert.deepEqual(config.layers, [
    { file: parent, defaults: { trust: "never" } },
    {
      file: config.file, extends: "../base.jsonc",
      bots: { reader: { spawn: false } }, roles: { "crew/member": { bot: "reader" } },
    },
  ]);
  const board = loadBoardConfig(home, candidate);
  assert.deepEqual(resolveBoardConfig(board), { host: "localhost", port: 0, publicUrl: null, defaultWorkspace: home });
  assert.equal(resolveSettingLayers(board).board?.value, false);
  assert.equal(resolveSettingLayers(board, "reader").board?.value, true);
  assert.equal(resolveSettingLayers(board, "reader", { team: "crew", role: "member" }).board?.value, false);
});

test("extension declarations keep unknown keys, trust, spawn and launch environment checks strict", () => {
  const parse = (value: object) => loadConfig(root, JSON.stringify(value));
  assert.throws(() => parse({ borad: {} }), /borad: unknown setting/);
  assert.throws(() => parse({ defaults: { board: "false" } }), /defaults\.board: expected a boolean/);
  assert.throws(() => parse({ board: false }), /board: expected an object/);
  assert.throws(() => loadConfig(root, '{"board":{"__proto__":{}}}'), /board\.__proto__: reserved property/);
  assert.throws(() => parse({ board: { prot: 0 } }), /board\.prot: unknown setting/);
  assert.throws(() => parse({ defaults: { boar: true } }), /defaults\.boar: unknown setting/);
  assert.throws(() => parse({ bots: { reader: { boardX: true } } }), /reader\.boardX: unknown setting/);
  assert.throws(() => parse({ roles: { "crew/member": { Board: false } } }), /member\.Board: unknown setting/);
  assert.throws(() => parse({ defaults: { board: true, trust: "yes" } }), /defaults\.trust/);
  assert.throws(() => parse({ bots: { reader: { board: false, spawn: "yes" } } }), /reader\.spawn/);
  const launch = { cli: "pi", env: { BOTS_CURRENT_MODE: "rw" } };
  assert.throws(() => parse({ defaults: { board: false, launch } }), /reserved variable "BOTS_CURRENT_MODE"/);
  assert.throws(() => loadBoardConfig(root, '{"defaults":{"board":"false"}}'), /defaults\.board: expected a boolean/);
  assert.throws(() => loadBoardConfig(root, '{"board":{"port":-1}}'), /board\.port/);
});

test("invalid distribution extension declarations report a configuration error", t => {
  const home = mkdtempSync(join(tmpdir(), "bots-declarations-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  withRuntimeEntries({ ...runtimeEntries(), assetsRoot: home }, () => {
    const file = join(home, "config-extensions.json");
    for (const content of [
      "{", "null", "[]", '{"unexpected":[]}', '{"booleanSettings":"board"}',
      '{"booleanSettings":["board",null]}', '{"sections":[]}', '{"sections":{"board":[1]}}',
      '{"sections":{"__proto__":[]}}', '{"sections":{"board":[" "]}}',
    ]) {
      writeFileSync(file, content);
      assert.throws(() => loadConfig(home, '{"defaults":{"board":false}}'),
        /^Error: Invalid config .*config-extensions\.json/, content);
    }
    writeFileSync(file, '{"sections":{"custom":["enabled"]}}');
    assert.doesNotThrow(() => loadConfig(home, '{"custom":{"enabled":true}}'));
    assert.throws(() => loadConfig(home, '{"custom":{"other":true}}'), /custom\.other: unknown setting/);
  });
});

test("standalone consumers keep core settings and cannot opt into keys through a workspace schema", t => {
  const home = mkdtempSync(join(tmpdir(), "bots-standalone-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const schema = join(home, "config-extensions.json");
  writeFileSync(schema, JSON.stringify({ booleanSettings: ["board", "typo"] }));
  const candidate = JSON.stringify({ $schema: schema, defaults: { typo: true } });
  assert.throws(() => loadConfig(home, candidate), /typo: unknown setting/);
  withRuntimeEntries({ ...runtimeEntries(), assetsRoot: home }, () => {
    assert.deepEqual(loadConfig(home, candidate).layers[0].defaults, {});
  });
  withRuntimeEntries({ ...runtimeEntries(), assetsRoot: join(home, "missing") }, () => {
    assert.deepEqual(loadConfig(home, '{"defaults":{"trust":"never"}}').layers[0].defaults, { trust: "never" });
    assert.throws(() => loadConfig(home, '{"defaults":{"board":false}}'), /board: unknown setting/);
  });
});
