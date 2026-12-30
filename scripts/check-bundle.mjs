import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const output = "skills/herdr-bots/scripts";
const manifest = "skills/herdr-bots/package.json";
const inputs = [
  "src", "packages", "assets", "scripts/bundle-skill.mjs", "scripts/clean-dist.mjs", "scripts/build-workspaces.mjs",
  "package.json", "package-lock.json", "npm-shrinkwrap.json", "tsconfig.json", "tsconfig.board-ui.json",
];
const products = [`${output}/bots.mjs`, `${output}/chunks`, `${output}/adapters`, `${output}/assets`, manifest];

function check(dir) {
  // Read the index Git supplied, including a temporary index for a path-limited commit.
  const entries = execFileSync("git", ["ls-files", "--stage", "-z", "--", ...inputs, ...products], { encoding: "utf8" });
  const files = entries.split("\0").filter(Boolean).map(entry => {
    const file = entry.slice(entry.indexOf("\t") + 1);
    if (!/^100(644|755) \w+ 0\t/.test(entry)) throw new Error(`Expected a regular staged file: ${file}`);
    return file;
  });
  execFileSync("git", ["-c", "core.autocrlf=false", "checkout-index", "--ignore-skip-worktree-bits",
    `--prefix=${dir}/`, "--stdin", "-z"], { input: files.join("\0") + "\0" });

  // Start with empty generated outputs so stale and missing files are both visible.
  const staged = join(dir, "staged");
  const stagedManifest = join(dir, "staged-package.json");
  mkdirSync(join(dir, output), { recursive: true });
  renameSync(join(dir, output), staged);
  if (existsSync(join(dir, manifest))) renameSync(join(dir, manifest), stagedManifest);
  if (!existsSync("node_modules")) throw new Error("Missing dependencies. Run npm ci before committing.");
  // esbuild emits relative module paths in the bundle. Keep the same dependency layout.
  const modules = realpathSync("node_modules");
  cpSync(modules, join(dir, "node_modules"), {
    recursive: true,
    verbatimSymlinks: true,
    // Recreate workspace links from the staged tree, including on Windows with absolute junctions.
    filter: file => file !== join(modules, "@herdr-bots"),
  });
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  execFileSync(process.execPath, ["scripts/build-workspaces.mjs"], { cwd: dir, env, stdio: "inherit" });
  execFileSync(process.execPath, ["scripts/bundle-skill.mjs"], { cwd: dir, env, stdio: ["ignore", "ignore", "inherit"] });
  const diff = spawnSync("git", ["diff", "--no-index", "--no-renames", "--name-status", "--", "staged", output],
    { cwd: dir, env, encoding: "utf8" });
  if (diff.error) throw diff.error;
  if (diff.status === 1) throw new Error(`Staged ${output} differs from a clean rebuild:\n${diff.stdout}`);
  if (diff.status !== 0) throw new Error(diff.stderr);
  if (!existsSync(stagedManifest)) throw new Error(`Missing staged ${manifest}. Run npm run build and stage it.`);
  const built = spawnSync("git", ["diff", "--no-index", "--no-renames", "--", "staged-package.json", manifest],
    { cwd: dir, env, encoding: "utf8" });
  if (built.error) throw built.error;
  if (built.status === 1) throw new Error(`Staged ${manifest} differs from a clean rebuild:\n${built.stdout}`);
  if (built.status !== 0) throw new Error(built.stderr);
}

const dir = mkdtempSync(join(tmpdir(), "herdr-bundle-"));
try {
  check(dir);
} catch (error) {
  console.error(error.message);
  console.error(`Check staged inputs and dependencies (npm ci), run npm run build, then review and stage matching changes under ${output} and ${manifest} with git add -A before retrying.`);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
