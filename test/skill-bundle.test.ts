import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync,
  symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const output = "skills/herdr-bots/scripts";
const workspaces = ["protocol", "hc", "bots", "cli", "collab", "board", "board-ui"];
const workspaceEntry = [
  'import { protocol } from "@herdr-bots/protocol";',
  'import { cli } from "./index.js";',
  'console.log(protocol, cli);',
].join("\n");

function createEnv(root: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  env.GIT_CONFIG_NOSYSTEM = "1";
  env.GIT_CONFIG_GLOBAL = join(root, "global-config");
  env.npm_config_offline = "true";
  return env;
}

function createCommands(root: string) {
  const path = (file: string) => join(root, file);
  const write = (file: string, text: string) => writeFileSync(path(file), text);
  const env = createEnv(root);
  function run(ok: boolean, cmd: string, ...args: string[]) {
    const result = spawnSync(cmd, args, { cwd: root, env, encoding: "utf8", timeout: 30_000 });
    assert.ifError(result.error);
    const log = result.stdout + result.stderr;
    assert.equal(result.status, ok ? 0 : 1, `${cmd} ${args.join(" ")}\n${log}`);
    return log.trim();
  }
  const git = (...args: string[]) => run(true, "git", ...args);
  return { path, write, run, git };
}

function linkNodeModules(root: string) {
  const modules = resolve("node_modules");
  const target = join(root, "node_modules");
  mkdirSync(target);
  for (const entry of readdirSync(modules, { withFileTypes: true })) {
    const destination = join(target, entry.name);
    if (entry.name === "@herdr-bots") {
      // Workspace links stay relative so the copied fixture resolves its own packages.
      cpSync(join(modules, entry.name), destination, { recursive: true, verbatimSymlinks: true });
    } else {
      symlinkSync(join(modules, entry.name), destination, entry.isDirectory() ? "junction" : "file");
    }
  }
}

function createBaseline() {
  const root = mkdtempSync(join(tmpdir(), "skill guard baseline "));
  try {
    const { path, write, run, git } = createCommands(root);
    git("init", "-q", "--template=");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.org");
    for (const file of [".githooks", "scripts", "package.json", "package-lock.json", "tsconfig.json", "tsconfig.board-ui.json"]) {
      cpSync(file, path(file), { recursive: true });
    }
    // Use real manifests and project references with a small, self-contained import chain.
    for (const name of workspaces) {
      mkdirSync(path(`packages/${name}/src`), { recursive: true });
      for (const file of ["package.json", "tsconfig.json"]) {
        const input = `packages/${name}/${file}`;
        cpSync(input, path(input));
      }
    }
    write("packages/protocol/src/index.ts", 'export const protocol = "protocol fixture";\n');
    write("packages/hc/src/index.ts", 'export const hc = "hc fixture";\n');
    write("packages/bots/src/index.ts", 'import { hc } from "@herdr-bots/hc";\nexport const core = hc + " bots";\n');
    write("packages/cli/src/index.ts", 'import { core } from "@herdr-bots/bots";\nexport const cli = core + " cli";\n');
    linkNodeModules(root);
    write(".gitignore", "node_modules\ndist\nglobal-config\n");
    mkdirSync(path("packages/bots/src/adapters"), { recursive: true });
    mkdirSync(path("assets"));
    write("packages/cli/src/entry.ts", [
      'declare const __HERDR_BOTS_VERSION__: string;',
      'import colors from "picocolors";',
      'if (process.argv.includes("--lazy")) {',
      '  const mod = await import("./lazy.js");',
      '  console.log(mod.lazy);',
      '}',
      'console.log(colors.green(__HERDR_BOTS_VERSION__));',
    ].join("\n"));
    write("packages/cli/src/lazy.ts", 'export const lazy = "lazy-chunk";\n');
    write("packages/bots/src/adapters/old.ts", "export default 1;");
    write("assets/a file", "original");
    mkdirSync(path("packages/collab/src/model"));
    mkdirSync(path("packages/collab/src/application"));
    write("packages/collab/src/model/inputs.ts", "export interface TaskInput { eventId: string }\n");
    write("packages/collab/src/application/deliver.ts", 'export const label = "board fixture";\n');
    write("packages/board/src/index.ts", 'export { label } from "@herdr-bots/collab/delivery";\n');
    write("packages/board/src/entry.ts", 'console.log((await import("./index.js")).label);\n');
    mkdirSync(path("packages/board-ui/src/shared/api"), { recursive: true });
    write("packages/board-ui/src/shared/api/client.ts", 'export const ui = "board ui";\n');
    mkdirSync(path("packages/board-ui/src/app/styles"), { recursive: true });
    write("packages/board-ui/src/index.html", "<!doctype html><title>fixture board</title><div id=\"app-root\"></div>");
    write("packages/board-ui/src/main.tsx", 'import { render } from "preact";\nrender(<div class="fixture">board</div>, document.getElementById("app-root")!);\n');
    write("packages/board-ui/src/app/styles/index.css", '@import "tailwindcss";\n@import "@xterm/xterm/css/xterm.css";\n.fixture { color: #111; }\n');
    run(true, "npm", "run", "bundle:skill");
    git("add", ".");
    git("commit", "-qm", "baseline");
    return root;
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
}

let baseline: string | undefined;
function getBaseline() {
  baseline ??= createBaseline();
  return baseline;
}

after(() => {
  if (baseline) rmSync(baseline, { recursive: true, force: true });
});

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "skill guard "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(getBaseline(), root, { recursive: true, verbatimSymlinks: true });
  const { path, write, run, git } = createCommands(root);
  const install = (ok = true) => run(ok, "npm", "run", "hooks:install");
  const bundle = () => run(true, process.execPath, "scripts/bundle-skill.mjs");
  assert.equal(JSON.parse(readFileSync(path("skills/herdr-bots/package.json"), "utf8")).version,
    JSON.parse(readFileSync(path("package.json"), "utf8")).version);
  function reject(expected: RegExp) {
    const before = git("ls-files", "--stage");
    const diff = git("diff", "--binary");
    const message = run(false, "git", "commit", "-qm", "stale");
    assert.match(message, expected);
    assert.match(message, /npm run build/);
    assert.equal(git("ls-files", "--stage"), before);
    assert.equal(git("diff", "--binary"), diff);
  }
  return { path, write, run, git, install, bundle, reject };
}

test("splitting emits entry-only shebang and deterministic chunks that run standalone", t => {
  const { path, bundle, run, git } = fixture(t);
  const entry = path(`${output}/bots.mjs`);
  assert.ok(existsSync(path(`${output}/chunks`)), "splitting must emit scripts/chunks");
  const chunkFiles = readdirSync(path(`${output}/chunks`)).filter(name => name.endsWith(".mjs")).sort();
  assert.ok(chunkFiles.length > 0, "dynamic import must emit at least one chunk");
  const entrySource = readFileSync(entry, "utf8");
  assert.ok(entrySource.startsWith("#!/usr/bin/env node\n"), "entry keeps the shebang");
  assert.match(entrySource, /import\("\.\/chunks\//, "entry points to split chunks");
  for (const name of chunkFiles) {
    const source = readFileSync(path(`${output}/chunks/${name}`), "utf8");
    assert.equal(source.startsWith("#!"), false, `${name} must not carry the entry shebang`);
    assert.equal(source.includes("__herdrCreateRequire"), false, `${name} must not repeat the entry createRequire banner`);
  }
  const snapshot = () => ({
    entry: readFileSync(entry),
    chunks: chunkFiles.map(name => [name, readFileSync(path(`${output}/chunks/${name}`))] as const),
  });
  const first = snapshot();
  bundle();
  const second = snapshot();
  assert.deepEqual(second.chunks.map(([name]) => name), first.chunks.map(([name]) => name), "chunk names stay deterministic");
  assert.equal(Buffer.compare(second.entry, first.entry), 0, "entry bytes stay deterministic");
  for (let index = 0; index < first.chunks.length; index += 1) {
    assert.equal(Buffer.compare(second.chunks[index][1], first.chunks[index][1]), 0, `${first.chunks[index][0]} bytes stay deterministic`);
  }
  const version = run(true, process.execPath, `${output}/bots.mjs`);
  assert.match(version, /0\.1\.0/);
  const lazy = run(true, process.execPath, `${output}/bots.mjs`, "--lazy");
  assert.match(lazy, /lazy-chunk/);
  const board = readFileSync(path(`${output}/board.mjs`), "utf8");
  assert.ok(board.startsWith("#!/usr/bin/env node\n"));
  assert.match(board, /import\("\.\/board-chunks\//);
  assert.doesNotMatch(board, /"\.\/chunks\//);
  assert.equal(run(true, process.execPath, `${output}/board.mjs`), "board fixture");
  assert.ok(git("ls-files", "--stage").length > 0);
});

test("build and staged verification reject forbidden inputs even in a lazy bots import", t => {
  const { git, run, write } = fixture(t);
  write("packages/cli/dist/entry.js", 'console.log(await import("@herdr-bots/collab/delivery"));');
  assert.match(run(false, process.execPath, "scripts/bundle-skill.mjs"),
    /Forbidden bots\.mjs inputs:[\s\S]*packages\/collab\/dist\/application\/deliver\.js/);
  write("packages/cli/src/task.ts", "export const value = 1;");
  write("packages/cli/src/entry.ts", 'console.log((await import("./task.js")).value);');
  const forbidden = /Forbidden bots\.mjs inputs:[\s\S]*packages\/cli\/dist\/task\.js/;
  assert.match(run(false, "npm", "run", "build"), forbidden);
  git("add", "packages/cli/src");
  assert.match(run(false, "npm", "run", "check:bundle"), forbidden);
});

test("real commits reject missing, stale and tampered split chunks", t => {
  const { git, install, write, path, reject } = fixture(t);
  install();
  const boardDir = `${output}/board-chunks`;
  git("rm", `${boardDir}/${readdirSync(path(boardDir))[0]}`);
  reject(/board-chunks/);
  git("restore", "--source=HEAD", "--staged", "--worktree", output);

  const chunkDir = `${output}/chunks`;
  const chunkNames = readdirSync(path(chunkDir)).filter(name => name.endsWith(".mjs")).sort();
  assert.ok(chunkNames.length > 0, "fixture must have at least one chunk");
  const chunkFile = `${chunkDir}/${chunkNames[0]}`;
  git("rm", chunkFile);
  reject(/chunks|bots\.mjs/);
  git("restore", "--source=HEAD", "--staged", "--worktree", output);

  write(`${chunkDir}/stale-000.mjs`, "export const stale = true;\n");
  git("add", `${chunkDir}/stale-000.mjs`);
  reject(/stale-000/);
  rmSync(path(`${chunkDir}/stale-000.mjs`), { force: true });
  git("restore", "--source=HEAD", "--staged", "--worktree", output);

  write(chunkFile, `${readFileSync(path(chunkFile), "utf8")}\n// tampered\n`);
  git("add", chunkFile);
  reject(new RegExp(chunkNames[0].replace(/\./g, "\\.")));
  git("restore", "--source=HEAD", "--staged", "--worktree", output);
});

test("bundling removes obsolete adapters after a rename and deletion", t => {
  const { path, bundle } = fixture(t);
  renameSync(path("packages/bots/src/adapters/old.ts"), path("packages/bots/src/adapters/new.ts"));
  bundle();
  assert.equal(existsSync(path(`${output}/adapters/old.mjs`)), false);
  assert.ok(existsSync(path(`${output}/adapters/new.mjs`)));
  rmSync(path("packages/bots/src/adapters/new.ts"));
  bundle();
  assert.equal(existsSync(path(`${output}/adapters/new.mjs`)), false);
});

test("offline builds resolve local workspace declarations and clean obsolete outputs", t => {
  const { path, write, run } = fixture(t);
  rmSync(path("node_modules/@herdr-bots"), { recursive: true, force: true });
  mkdirSync(path("node_modules/@herdr-bots"));
  symlinkSync(path("packages/protocol"), path("node_modules/@herdr-bots/hc"), "junction");
  for (const name of workspaces) {
    mkdirSync(path(`packages/${name}/dist`), { recursive: true });
    write(`packages/${name}/dist/stale.js`, "stale");
  }
  write("packages/cli/src/entry.ts", workspaceEntry);
  run(true, "npm", "run", "build");
  for (const name of workspaces) {
    assert.equal(existsSync(path(`packages/${name}/dist/stale.js`)), false);
    const manifest = JSON.parse(readFileSync(path(`packages/${name}/package.json`), "utf8"));
    assert.ok(existsSync(path(`packages/${name}/${manifest.exports["."].types}`)));
  }
  for (const entry of ["packages/cli/dist/entry.js", `${output}/bots.mjs`]) {
    assert.equal(run(true, process.execPath, entry), "protocol fixture hc fixture bots cli");
  }
});

test("check:bundle rebuilds workspaces from the index even with absolute npm links", t => {
  const { git, path, run, write } = fixture(t);
  const source = "packages/hc/src/index.ts";
  write(source, 'export const hc = "staged";\n');
  write("packages/cli/src/entry.ts", workspaceEntry);
  run(true, "npm", "run", "bundle:skill");
  git("add", source, "packages/cli/src/entry.ts", output);
  for (const name of workspaces) {
    const link = path(`node_modules/@herdr-bots/${name}`);
    rmSync(link);
    symlinkSync(path(`packages/${name}`), link, "junction");
  }
  write(source, 'export const hc = "unstaged";\n');
  run(true, "npm", "run", "bundle:skill");
  assert.equal(run(true, process.execPath, `${output}/bots.mjs`), "protocol fixture unstaged bots cli");
  run(true, "npm", "run", "check:bundle");
  git("add", source);
  assert.match(run(false, "npm", "run", "check:bundle"), /bots\.mjs/);
});

test("npm run build cleans stale dist files before compiling current sources", t => {
  const { path, write, run } = fixture(t);
  write("packages/cli/src/entry.ts", 'export const value = 1;\n');
  mkdirSync(path("packages/bots/dist/adapters"), { recursive: true });
  write("packages/bots/dist/adapters/stale.js", "stale");
  run(true, "npm", "run", "build");
  assert.equal(existsSync(path("packages/bots/dist/adapters/stale.js")), false);
  assert.equal(existsSync(path("packages/cli/dist/entry.js")), true);
  assert.ok(readFileSync(path("packages/cli/dist/entry.js"), "utf8").includes("value"));
  assert.equal(existsSync(path("packages/bots/dist/adapters/old.js")), true);
  rmSync(path("packages/bots/src/adapters/old.ts"));
  run(true, "npm", "run", "build");
  assert.equal(existsSync(path("packages/bots/dist/adapters/old.js")), false);
  assert.equal(existsSync(path("packages/bots/dist/adapters/stale.js")), false);
});

test("hook installation respects configured paths and custom hooks, and is local and idempotent", t => {
  const { git, install, write, path, run } = fixture(t);
  git("config", "--global", "core.hooksPath", "shared");
  assert.match(install(false), /core.hooksPath/);
  assert.equal(git("config", "--get-all", "core.hooksPath"), "shared");
  git("config", "--global", "core.hooksPath", ".githooks");
  assert.match(install(false), /core.hooksPath/);
  git("config", "--global", "--unset", "core.hooksPath");
  git("config", "--local", "core.hooksPath", "custom");
  assert.match(install(false), /core.hooksPath/);
  assert.equal(git("config", "--local", "core.hooksPath"), "custom");
  git("config", "--local", "--unset", "core.hooksPath");
  mkdirSync(path(".git/hooks"), { recursive: true });
  write(".git/hooks/commit-msg", "keep");
  assert.match(install(false), /commit-msg/);
  assert.equal(readFileSync(path(".git/hooks/commit-msg"), "utf8"), "keep");
  run(false, "git", "config", "--get", "core.hooksPath");
  rmSync(path(".git/hooks/commit-msg"));
  write(".git/hooks/pre-commit.sample", "sample");
  install();
  install();
  assert.equal(git("config", "--local", "--get-all", "core.hooksPath"), ".githooks");
  run(false, "git", "config", "--global", "--get", "core.hooksPath");
});

test("real commits check staged inputs and bundles independently of unstaged edits", t => {
  const { git, install, write, path, bundle, reject, run } = fixture(t);
  install();
  write("assets/a file", "staged");
  git("add", "assets");
  bundle(); // Simulate prepare or a local build after staging only the source.
  reject(/a file/);
  assert.match(run(false, "npm", "run", "check:bundle"), /a file/);
  git("add", output);
  write("assets/a file", "unstaged");
  write(`${output}/assets/a file`, "another edit");
  write("scripts/bundle-skill.mjs", 'throw new Error("unstaged script");');
  git("commit", "-qm", "matching staged pair");
  assert.equal(git("show", `HEAD:${output}/assets/a file`), "staged");
  assert.equal(readFileSync(path(`${output}/assets/a file`), "utf8"), "another edit");
  assert.equal(readFileSync(path("assets/a file"), "utf8"), "unstaged");
  git("restore", ".");
  write("packages/cli/src/entry.ts", "console.log(123);");
  git("add", "packages/cli/src");
  reject(/bots.mjs/);
  rmSync(path("node_modules"), { recursive: true });
  write("README.md", "docs");
  git("add", "README.md");
  git("commit", "-qm", "docs only", "--", "README.md");
  assert.equal(git("diff", "--cached", "--name-only"), "packages/cli/src/entry.ts");
  git("restore", "--staged", "packages/cli/src");
  for (const file of ["package-lock.json", "scripts/bundle-skill.mjs", "scripts/clean-dist.mjs", "scripts/build-workspaces.mjs",
    "packages/hc/src/index.ts", "packages/collab/src/application/deliver.ts", "tsconfig.json", "tsconfig.board-ui.json"]) {
    write(file, "{}");
    git("add", file);
    assert.match(run(false, "git", "commit", "-qm", "missing dependencies"), /npm ci/);
    git("restore", "--source=HEAD", "--staged", "--worktree", file);
  }
});

test("real commits catch missing, extra, deleted and version-dependent bundle files", t => {
  const { git, install, write, path, bundle, reject } = fixture(t);
  install();
  git("rm", `${output}/bots.mjs`);
  reject(/bots.mjs/);
  git("restore", "--source=HEAD", "--staged", "--worktree", output);
  write(`${output}/adapters/extra.mjs`, "stale");
  git("add", output);
  reject(/extra.mjs/);
  git("rm", "-f", `${output}/adapters/extra.mjs`);
  git("mv", "packages/bots/src/adapters/old.ts", "packages/bots/src/adapters/new.ts");
  git("mv", "assets/a file", "assets/new asset");
  write("assets/new asset", "new");
  git("add", "assets");
  reject(/old.mjs/);
  bundle();
  git("add", output);
  git("commit", "-qm", "replace adapter and asset");
  const pkg = JSON.parse(readFileSync(path("package.json"), "utf8"));
  write("package.json", JSON.stringify({ ...pkg, version: "99.0.0" }));
  git("add", "package.json");
  reject(/bots.mjs/);
  git("restore", "--source=HEAD", "--staged", "--worktree", "package.json");
  write("skills/herdr-bots/package.json", "{}");
  git("add", "skills/herdr-bots/package.json");
  reject(/package\.json/);
});

test("bundled agy-hook asset stays byte-identical to the source asset", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  assert.equal(
    readFileSync(join(root, output, "assets", "agy-hook.mjs"), "utf8"),
    readFileSync(join(root, "assets", "agy-hook.mjs"), "utf8")
  );
});

test("frontend source changes participate in staged bundle verification", t => {
  const { git, install, write, reject, bundle } = fixture(t);
  install();
  write("packages/board-ui/src/main.tsx", 'import { render } from "preact";\nrender(<div class="changed">changed</div>, document.body);\n');
  git("add", "packages/board-ui/src/main.tsx");
  reject(/assets\/board\/app\.js|assets\/board/);
  bundle();
  git("add", ".");
  git("commit", "-qm", "update board ui");
});
