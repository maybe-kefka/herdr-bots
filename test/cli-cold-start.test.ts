import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import type { Metafile } from "esbuild";

const root = join(import.meta.dirname, "..");
const entry = join(root, "skills/herdr-bots/scripts/bots.mjs");
const meta: Metafile = JSON.parse(readFileSync(join(root, "packages/cli/dist/skill-metafile.json"), "utf8"));

const manualInput = "packages/cli/dist/skill-manual.js";
const configInput = "packages/cli/dist/config/actions.js";

test("the shipped CLI loads manual and configuration code on demand", t => {
  const cwd = mkdtempSync(join(tmpdir(), "bots-cold-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const log = join(cwd, "loads");
  const hook = `
    import { appendFileSync } from 'node:fs';
    import { registerHooks } from 'node:module';
    registerHooks({ load(url, context, next) {
      if (url.startsWith('file:')) appendFileSync(${JSON.stringify(log)}, url + '\\n');
      return next(url, context);
    }});
  `;
  function run(...args: string[]) {
    rmSync(log, { force: true });
    const stdout = execFileSync(process.execPath, [`--import=data:text/javascript,${encodeURIComponent(hook)}`, entry, ...args], {
      cwd, encoding: "utf8", timeout: 15000, env: { ...process.env, PATH: cwd, HERDR_BOTS_HOME: cwd },
    });
    const urls = new Set(readFileSync(log, "utf8").trim().split(/\r?\n/));
    assert.ok(urls.has(pathToFileURL(entry).href));
    const loaded = Object.entries(meta.outputs).filter(([path]) => urls.has(pathToFileURL(join(root, path)).href));
    const inputs = new Set(loaded.flatMap(([, output]) => Object.keys(output.inputs)));
    const bytes = [...urls].reduce((sum, url) => sum + statSync(new URL(url)).size, 0);
    t.diagnostic(`bots ${args[0]} loaded ${bytes} bytes`);
    return { stdout, inputs, bytes };
  }

  // P2 entry size and the first P3 build's cold loads, including shared chunks.
  assert.ok(statSync(entry).size < 276672);
  const skill = run("--skill", "--all");
  assert.match(skill.stdout, /bots team resolve/);
  assert.ok(skill.inputs.has(manualInput));
  run("setup", "--with-implementer", "--json");
  const config = run("config", "--json");
  assert.equal(typeof JSON.parse(config.stdout).launch, "object");
  assert.ok(config.inputs.has(configInput));
  for (const args of [["--help"], ["--version"], ["resolve", "implementer", "--json"]]) {
    const { inputs, bytes } = run(...args);
    for (const path of [manualInput, configInput]) assert.ok(!inputs.has(path), `${args[0]} loaded ${path}`);
    const baseline = args[0] === "resolve" ? 298568 : 284559;
    assert.ok(bytes < baseline, `${args[0]} loaded ${bytes} bytes`);
  }
});

test("library callers can still print the manual with synchronous Command.parse", () => {
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { createBotsProgram, BOTS_SKILL_MANUAL, renderManual } from "@herdr-bots/cli";
    if (BOTS_SKILL_MANUAL !== renderManual()) throw new Error("Inconsistent manual");
    createBotsProgram().parse(["--skill"], { from: "user" });
    console.log("parsed");
  `], { cwd: root, encoding: "utf8", timeout: 15000 });
  assert.match(output, /^# bots manual .*\nparsed\n$/s);
});
