import { execFileSync, spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, readdirSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

function install() {
  if (process.env.GIT_DIR || process.env.GIT_WORK_TREE || process.env.GIT_COMMON_DIR ||
      realpathSync(git("rev-parse", "--show-toplevel")) !== realpathSync(root)) {
    throw new Error("Run npm run hooks:install in a standalone repository checkout with Git overrides unset.");
  }
  const target = ".githooks";
  accessSync(resolve(root, target, "pre-commit"), constants.X_OK);
  const configured = spawnSync("git", ["config", "--show-scope", "--get-all", "core.hooksPath"], { cwd: root, encoding: "utf8" });
  if (configured.error) throw configured.error;
  if (configured.status === 0) {
    if (configured.stdout === `local\t${target}\n`) return;
    throw new Error("Existing core.hooksPath. Inspect git config --show-origin --get-all core.hooksPath and integrate the hook manually.");
  }
  if (configured.status !== 1) throw new Error(configured.stderr);

  const hooks = resolve(root, git("rev-parse", "--git-common-dir"), "hooks");
  const custom = existsSync(hooks) ? readdirSync(hooks).filter(name => !name.endsWith(".sample")) : [];
  if (custom.length) {
    throw new Error(`Existing Git hooks in ${hooks}: ${custom.join(", ")}. Integrate .githooks/pre-commit manually.`);
  }
  git("config", "--local", "core.hooksPath", target);
}

try {
  install();
  console.log("Local core.hooksPath is .githooks");
} catch (error) {
  console.error("Hook installation failed:", error.message);
  process.exitCode = 1;
}
