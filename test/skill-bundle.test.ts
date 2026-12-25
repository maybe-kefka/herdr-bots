import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";

const output = "skills/herdr-bots/scripts";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "skill guard "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = (file: string) => join(root, file);
  const write = (file: string, text: string) => writeFileSync(path(file), text);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  env.GIT_CONFIG_NOSYSTEM = "1";
  env.GIT_CONFIG_GLOBAL = path("global-config");
  env.npm_config_offline = "true";
  function run(ok: boolean, cmd: string, ...args: string[]) {
    const result = spawnSync(cmd, args, { cwd: root, env, encoding: "utf8", timeout: 15000 });
    assert.ifError(result.error);
    const log = result.stdout + result.stderr;
    assert.equal(result.status, ok ? 0 : 1, `${cmd} ${args.join(" ")}\n${log}`);
    return log.trim();
  }
  const git = (...args: string[]) => run(true, "git", ...args);
  const install = (ok = true) => run(ok, "npm", "run", "hooks:install");
  const bundle = () => run(true, process.execPath, "scripts/bundle-skill.mjs");
  git("init", "-q", "--template=");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.org");
  for (const file of [".githooks", "scripts", "package.json", "package-lock.json", "tsconfig.json", "tsconfig.board-ui.json"]) {
    cpSync(file, path(file), { recursive: true });
  }
  cpSync("node_modules", path("node_modules"), { recursive: true, verbatimSymlinks: true });
  write(".gitignore", "node_modules\nglobal-config\n");
  mkdirSync(path("src/adapters"), { recursive: true });
  mkdirSync(path("assets"));
  write("src/entry.ts", 'import colors from "picocolors"; console.log(colors.green(__HERDR_BOTS_VERSION__));');
  write("src/adapters/old.ts", "export default 1;");
  write("assets/a file", "original");
  mkdirSync(path("src/board-ui/app/styles"), { recursive: true });
  write("src/board-ui/index.html", "<!doctype html><title>fixture board</title><div id=\"app-root\"></div>");
  write("src/board-ui/main.tsx", 'import { render } from "preact";\nrender(<div class="fixture">board</div>, document.getElementById("app-root")!);\n');
  write("src/board-ui/app/styles/index.css", '@import "tailwindcss";\n@import "@xterm/xterm/css/xterm.css";\n.fixture { color: #111; }\n');
  bundle();
  git("add", ".");
  git("commit", "-qm", "baseline");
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

test("bundling removes obsolete adapters after a rename and deletion", t => {
  const { path, bundle } = fixture(t);
  renameSync(path("src/adapters/old.ts"), path("src/adapters/new.ts"));
  bundle();
  assert.equal(existsSync(path(`${output}/adapters/old.mjs`)), false);
  assert.ok(existsSync(path(`${output}/adapters/new.mjs`)));
  rmSync(path("src/adapters/new.ts"));
  bundle();
  assert.equal(existsSync(path(`${output}/adapters/new.mjs`)), false);
});

test("npm run build cleans stale dist files before compiling current sources", t => {
  const { path, write, run } = fixture(t);
  write("src/entry.ts", 'export const value = 1;\n');
  mkdirSync(path("dist/adapters"), { recursive: true });
  write("dist/adapters/stale.js", "stale");
  write("dist/entry.js", "stale");
  run(true, "npm", "run", "build");
  assert.equal(existsSync(path("dist/adapters/stale.js")), false);
  assert.equal(existsSync(path("dist/entry.js")), true);
  assert.ok(readFileSync(path("dist/entry.js"), "utf8").includes("value"));
  assert.equal(existsSync(path("dist/adapters/old.js")), true);
  rmSync(path("src/adapters/old.ts"));
  run(true, "npm", "run", "build");
  assert.equal(existsSync(path("dist/adapters/old.js")), false);
  assert.equal(existsSync(path("dist/adapters/stale.js")), false);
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
  write("src/entry.ts", "console.log(123);");
  git("add", "src");
  reject(/bots.mjs/);
  rmSync(path("node_modules"), { recursive: true });
  write("README.md", "docs");
  git("add", "README.md");
  git("commit", "-qm", "docs only", "--", "README.md");
  assert.equal(git("diff", "--cached", "--name-only"), "src/entry.ts");
  git("restore", "--staged", "src");
  for (const file of ["package-lock.json", "scripts/bundle-skill.mjs", "scripts/clean-dist.mjs", "tsconfig.json", "tsconfig.board-ui.json"]) {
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
  git("mv", "src/adapters/old.ts", "src/adapters/new.ts");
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

test("frontend source changes participate in staged bundle verification", t => {
  const { git, install, write, reject, bundle } = fixture(t);
  install();
  write("src/board-ui/main.tsx", 'import { render } from "preact";\nrender(<div class="changed">changed</div>, document.body);\n');
  git("add", "src/board-ui/main.tsx");
  reject(/assets\/board\/app\.js|assets\/board/);
  bundle();
  git("add", ".");
  git("commit", "-qm", "update board ui");
});
