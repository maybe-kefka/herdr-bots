import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, readlinkSync, symlinkSync, unlinkSync } from "node:fs";
import { basename, relative, resolve } from "node:path";
import config from "../tsconfig.json" with { type: "json" };

const root = resolve(import.meta.dirname, "..");
const modules = resolve(root, "node_modules");
const scope = resolve(modules, "@herdr-bots");
const projects = config.references.map(({ path }) => resolve(root, path));

// npm ci creates these links. An offline dependency copy can have missing or stale links.
for (const dir of [modules, scope]) {
  if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error(`Use a separate node_modules copy for this worktree: ${dir}`);
  }
}
mkdirSync(scope, { recursive: true });
for (const project of projects) {
  const link = resolve(scope, basename(project));
  const existing = lstatSync(link, { throwIfNoEntry: false });
  if (existing) {
    if (!existing.isSymbolicLink()) throw new Error(`Expected an npm workspace link: ${link}`);
    if (resolve(scope, readlinkSync(link)) === project) continue;
    unlinkSync(link);
  }
  symlinkSync(process.platform === "win32" ? project : relative(scope, project), link, "junction");
}

execFileSync(process.execPath, [resolve(modules, "typescript/bin/tsc"), "-b", ...projects], {
  cwd: root,
  stdio: "inherit",
});
