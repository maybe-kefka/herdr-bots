import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { LaunchPlan } from "@herdr-bots/bots/types";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

const bin = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/bots.mjs");

export function assertMemoryReader(plan: LaunchPlan) {
  const { home, cwd, team, bot, tools, childEnvVars } = plan;
  const expected = team?.tools ?? ["memory-search"];
  assert.deepEqual(tools?.available.map(tool => tool.name), expected);
  assert.deepEqual(tools?.blocked, []);
  const search = tools?.available.find(tool => tool.name === "memory-search");
  assert.equal(search?.mode, "ro");
  assert.equal(search.source, team ? "team" : "bot");
  assert.equal(search.sourcePath, join(team?.dir ?? bot.dir, "tools/memory-search.mjs"));
  assert.equal(childEnvVars.BOTS_CURRENT_BOT, bot.name);
  const memory = join(home, ".herdr-bots/runtime/memory");
  assert.equal(existsSync(memory), false);

  function run(owner: string, status: number) {
    const result = spawnSync(process.execPath, [bin, "tools", "run", "memory-search", "--home", home, "--json",
      "--arg", "query=needle", "--arg", "layer=bot", "--arg", `bot=${owner}`], {
      cwd, encoding: "utf8", timeout: 10_000,
      env: { ...process.env, ...childEnvVars, PATH: home, HERDR_MEMORY_NO_EMBED: "1" },
    });
    assert.equal(result.status, status, result.stderr + result.stdout);
    return JSON.parse(result.stdout);
  }
  const own = run(bot.name, 0);
  assert.equal(own.mode, plan.mode);
  assert.equal(own.data.empty, true);
  assert.match(run("curator", 1).error, /another Bot/i);
  assert.equal(existsSync(memory), false);
}
