import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const home = process.cwd();
const loaded = new Set();
registerHooks({
  load(url, context, nextLoad) {
    const result = nextLoad(url, context);
    loaded.add(url.startsWith("file:") ? relative(home, fileURLToPath(url)).replaceAll("\\", "/") : url);
    return result;
  },
});

const bots = await import("@herdr-bots/bots");
for (const path of ["dist/index.js", "src/index.ts"]) {
  await assert.rejects(import(`@herdr-bots/bots/${path}`), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
}
const meta = join(home, ".herdr-bots");
const dir = join(meta, "bots", "reader");
mkdirSync(join(dir, "skills", "notes"), { recursive: true });
mkdirSync(join(dir, "tools"));
writeFileSync(join(meta, "config.local.jsonc"), `{
  // A consumer can use JSONC without the CLI.
  "defaults": { "launch": { "cli": "pi", "model": "local-model" }, "trust": "never" }
}`);
writeFileSync(join(dir, "bot.jsonc"), '{"mode":"ro"}');
writeFileSync(join(dir, "skills", "notes", "SKILL.md"), "---\nname: notes\ndescription: Read notes\n---\nNotes");
writeFileSync(join(dir, "tools", "inspect.mjs"), `export default {
  description: "Inspect notes", mode: "ro", inputSchema: { type: "object" }, run: () => "local notes",
};`);

const paths = bots.resolveBotsPaths();
assert.equal(paths.home, home);
assert.equal(paths.resolvedBy, "ancestor");
const config = bots.loadConfig(home);
assert.equal(bots.resolveLaunch(config, { botRef: "reader" }).model, "local-model");
const plan = await bots.buildLaunchPlan("reader", {
  homeOpts: home, callerCwd: home, extension: { extraEnv: { BOTS_REVIEW_ID: "current" } },
});
assert.equal(plan.mode, "ro");
assert.equal(plan.launch.model, "local-model");
assert.ok(plan.cliCommand.args.includes("--no-approve"));
assert.deepEqual(plan.skills.map(skill => skill.name), ["bots-cli", "notes"]);
assert.match(bots.readSkillFile(plan.skills, "bots-cli").content, /runtime\/bin-core\//);
assert.match(bots.readSkillFile(plan.skills, "notes").content, /\nNotes$/);
assert.deepEqual(plan.tools.available.map(tool => tool.name), ["inspect"]);
const { definitions } = await bots.resolveTools({ bot: plan.bot, mode: plan.mode, cwd: home });
const definition = definitions.get("inspect");
assert.ok(definition);
const ctx = {
  home, cwd: home, bot: "reader", team: null, role: null, runId: randomUUID(), mode: plan.mode, hcTerminalId: null,
};
assert.equal(await bots.executeTool({ definition, input: {}, ctx }), "local notes");
assert.match(plan.cliCommand.context.promptFiles[0].rendered, /read-only/);
assert.equal(existsSync(plan.sessionRulesPath), false);

// Reusing a preview in another session must only carry the planned identity.
Object.assign(process.env, {
  BOTS_TASK_ID: "task-parent", BOTS_TASK_DIR: home, BOTS_TASK_LAUNCH_ROLE: "owner",
  BOTS_BOARD_URL: "http://stale.invalid", bots_Current_Role: "parent", BOTS_REVIEW_ID: "parent",
});
plan.cliCommand.cmd = process.execPath;
plan.cliCommand.args = ["-e", `
  const assert = require("node:assert/strict");
  assert.deepEqual(Object.keys(process.env).filter(key => /^BOTS_(?:TASK_|BOARD_|CURRENT_ROLE)/i.test(key)), []);
  assert.equal(process.env.BOTS_REVIEW_ID, "current");
  assert.equal(process.env.BOTS_CURRENT_MODE, "ro");
`];
assert.equal(bots.executeLaunchPlan(plan), 0);

const { piObservability, readSessionFile, readSessionHead } = await import("@herdr-bots/bots/observability");
const id = randomUUID();
const sessions = join(paths.sessionsDir, "reader");
mkdirSync(sessions, { recursive: true });
writeFileSync(join(sessions, `sample_${id}.jsonl`), [
  JSON.stringify({ type: "session", id, cwd: home }),
  JSON.stringify({ type: "message", message: { role: "user", content: "inspect notes" } }),
].join("\n"));
const terminal = {
  address: "t42", createdMs: null, cwd: home, argv: ["pi", "--session-dir", sessions, "--session-id", id],
  labels: { kind: "agent", "bots.cli": "pi", "bots.launch_id": id },
};
const context = { terminal, workspace: home };
const location = await piObservability.locateSession({ ...context, readHead: readSessionHead });
assert.ok(location);
const file = readSessionFile(location);
assert.ok(file);
const transcript = await piObservability.parseSession({ ...context, file, limit: 10 });
assert.equal(transcript.sessionId, id);
assert.equal(transcript.entries[0].text, "inspect notes");

for (const entry of process.argv.slice(2)) await import(entry);
assert.ok(loaded.has("node_modules/@herdr-bots/bots/dist/index.js"));
assert.ok(loaded.has("node_modules/@herdr-bots/bots/dist/observability.js"));
for (const path of loaded) {
  if (path.startsWith("node:")) {
    assert.doesNotMatch(path, /^node:_?https?(?:2|_.*)?$/);
    continue;
  }
  if (path === ".herdr-bots/bots/reader/tools/inspect.mjs") continue;
  assert.match(path, /^node_modules\/(?:@herdr-bots\/(?:hc|bots)\/dist|jsonc-parser)\//);
  assert.doesNotMatch(path, /\/(?:board|server|tui|commands|tasks?|ask|inbox|artifacts?|liveness)(?:[./-]|$)/);
}
