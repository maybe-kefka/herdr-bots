import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, executeLaunchPlan, initBot, launcherFiles, setupHome } from "@herdr-bots/bots/runner";

function workspace(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "bots-launch-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  setupHome({ homeDir: home });
  initBot("reader", { homeOpts: home, callerCwd: home, mode: "ro" });
  return { homeOpts: home, callerCwd: home };
}

test("standalone preview adds host metadata, labels, environment and rules without writing launch files", async t => {
  const options = { ...workspace(t), bg: true, asyncDelivery: true, task: "review", env: { BOTS_TASK_ID: "ignored" } };
  const plain = await buildLaunchPlan("reader", options);
  assert.equal(plain.taskEnvelope, "[TASK] review");
  assert.equal(plain.childEnvVars.BOTS_TASK_ID, undefined);
  assert.ok(!("board" in plain));
  const skill = plain.skills.find(skill => skill.name === "bots-cli");
  assert.doesNotMatch(readFileSync(skill.location, "utf8"), /board|bots (ask|inbox|artifact|task)\b/i);
  const extended = await buildLaunchPlan("reader", { ...options, extension: {
    extraEnv: { REVIEW_ID: "42" }, extraLabels: { review: "42" },
    extraSessionRules: ["Inspect the checklist."], preview: { checklist: "local" },
  } });
  assert.deepEqual(extended.preview, { checklist: "local" });
  assert.equal(extended.childEnvVars.REVIEW_ID, "42");
  assert.ok(extended.hcCommand.args.includes("review=42"));
  assert.ok(extended.hcCommand.args.includes("mode=ro"));
  assert.ok(extended.watcher.labels.includes("review=42"));
  assert.notEqual(plain.sessionRulesPath, extended.sessionRulesPath);
  const rules = extended.cliCommand.context.promptFiles[0].rendered;
  assert.match(rules, /Inspect the checklist\./);
  assert.match(rules, /read-only/);
  assert.doesNotMatch(rules, /board|taskRole|taskId|bots (ask|inbox|artifact|task)\b/i);
  for (const plan of [plain, extended]) assert.equal(existsSync(plan.sessionRulesPath), false);
});

test("extensions preserve harness permissions and the selected runtime entry", async t => {
  const options = workspace(t);
  const entry = join(options.homeOpts, "custom.mjs");
  for (const extension of [
    { extraEnv: { BOTS_CURRENT_MODE: "rw" } },
    { extraEnv: { Path: "/other" } },
    { extraLabels: { owner: "t1" } },
    { extraLabels: { "bots.launch_id": "other" } },
    { extraBinShims: { bots: entry } },
    { extraBinShims: { "../review": entry } },
    { extraBinShims: { review: "relative.mjs" } },
  ]) {
    await assert.rejects(buildLaunchPlan("reader", { ...options, extension }), /invalid|reserved/i);
  }
});

test("a named Windows shim references its own launcher helper", () => {
  const files = launcherFiles({ platform: "win32", nodePath: "node.exe", cliPath: "review.mjs", name: "review" });
  assert.deepEqual(files.map(file => file.name), ["review", "review.cmd", "herdr-review-launcher.ps1"]);
  assert.match(files[1].content, /%~dp0herdr-review-launcher\.ps1/);
});

test("launch materializes the host command and runs hooks around the child", async t => {
  const options = workspace(t);
  const home = options.homeOpts;
  const entry = join(home, "review command.mjs");
  const result = join(home, "result.txt");
  writeFileSync(entry, `import { writeFileSync } from "node:fs";
    writeFileSync("result.txt", [process.env.REVIEW_ID, process.env.BOTS_CURRENT_MODE, process.argv[2]].join(":"));`);
  const plan = await buildLaunchPlan("reader", { ...options, extension: {
    extraBinShims: { review: entry }, extraEnv: { REVIEW_ID: "42" },
  } });
  const shim = join(plan.childEnvVars.PATH.split(delimiter)[0], "review");
  assert.equal(existsSync(shim), false);
  plan.cliCommand.cmd = process.execPath;
  plan.cliCommand.args = ["-e", `require("node:child_process").execFileSync("review", ["sample"], { shell: process.platform === "win32" })`];
  const calls: string[] = [];
  assert.equal(executeLaunchPlan(plan, false, {
    beforeLaunch() { calls.push("start"); assert.equal(existsSync(shim), false); },
    afterLaunch() { calls.push("end"); assert.equal(readFileSync(result, "utf8"), "42:ro:sample"); },
  }), 0);
  assert.deepEqual(calls, ["start", "end"]);
  assert.ok(existsSync(plan.sessionRulesPath));
});
