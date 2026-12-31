import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseSkillFrontmatter } from "@herdr-bots/bots/workspace";
import type { Metafile } from "esbuild";

const root = join(import.meta.dirname, "..");
const scripts = "skills/herdr-bots/scripts";

test("herdr-bots is the only public Skill and supplies both root commands", () => {
  const skills = readdirSync(join(root, "skills"), { withFileTypes: true });
  assert.deepEqual(skills.filter(entry => entry.isDirectory() || entry.isSymbolicLink()).map(entry => entry.name), ["herdr-bots"]);
  const manual = readFileSync(join(root, "skills/herdr-bots/SKILL.md"), "utf8");
  assert.equal(parseSkillFrontmatter(manual).name, "herdr-bots");

  const { bin, scripts: commands } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.deepEqual(bin, { bots: `./${scripts}/bots.mjs` });
  for (const entry of ["bots", "board"]) assert.equal(commands[entry], `node ./${scripts}/${entry}.mjs`);
});

test("production metafiles cover both shipped entries with disjoint chunks and zero forbidden bots inputs", t => {
  for (const [project, name, chunks] of [["cli", "bots", "chunks"], ["board", "board", "board-chunks"]]) {
    const meta: Metafile = JSON.parse(readFileSync(join(root, "packages", project, "dist/skill-metafile.json"), "utf8"));
    const entry = `${scripts}/${name}.mjs`;
    assert.equal(meta.outputs[entry].entryPoint, `packages/${project}/dist/entry.js`);
    const outputs = Object.keys(meta.outputs);
    assert.ok(outputs.length > 1);
    for (const path of outputs) {
      assert.ok(path === entry || path.startsWith(`${scripts}/${chunks}/`), path);
      const data = readFileSync(join(root, path));
      // The executable banner is added after esbuild writes its metafile.
      const banner = path === entry ? data.toString().match(/^#!.*\nimport .*\nconst require = .*\n/)?.[0] : "";
      assert.ok(banner !== undefined);
      assert.equal(data.length - Buffer.byteLength(banner), meta.outputs[path].bytes, path);
    }
    const inputs = Object.keys(meta.inputs);
    if (name === "bots") {
      assert.ok(inputs.includes("packages/bots/dist/runner/collab-core.js"));
      for (const info of [...Object.values(meta.inputs), ...Object.values(meta.outputs)]) {
        for (const edge of info.imports) {
          if (edge.external) assert.ok(isBuiltin(edge.path), edge.path);
        }
      }
      for (const path of inputs) {
        assert.doesNotMatch(path, /(?:^|\/)(?:packages|@herdr-bots)\/collab(?:\/|$)/);
        assert.doesNotMatch(path, /(?:^|[\\/_.-])(?:board|tasks?|asks?|inbox|artifacts?|liveness|server|tui|pi-tui|preact|@xterm|marked|@?tailwindcss)(?:[\\/_.-]|$)/i);
      }
    } else {
      assert.ok(inputs.some(path => path.startsWith("packages/board/dist/server/")));
      assert.ok(inputs.includes("packages/collab/dist/delivery/batch.js"));
      assert.ok(inputs.every(path => !path.startsWith("packages/cli/")));
    }
    t.diagnostic(`${name}: ${inputs.length} inputs across ${outputs.length} files`);
  }
});

test("the shipped bots CLI rejects all five collaboration commands and board owns them", t => {
  const cwd = mkdtempSync(join(tmpdir(), "skill-entry-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (entry: string, ...args: string[]) => spawnSync(process.execPath,
    [join(root, scripts, `${entry}.mjs`), ...args], { cwd, encoding: "utf8", timeout: 10_000 });
  for (const command of ["board", "task", "ask", "inbox", "artifact"]) {
    const result = run("bots", command);
    assert.equal(result.status, 1, `bots ${command} must fail`);
    assert.match(result.stderr, new RegExp(`(?:unknown command|too many arguments).*${command}`));
    const board = command === "board" ? run("board", "--help") : run("board", command, "--help");
    assert.equal(board.status, 0, board.stderr);
    assert.match(board.stdout, new RegExp(`Usage: ${command === "board" ? "board" : `board ${command}`} `));
  }
});
