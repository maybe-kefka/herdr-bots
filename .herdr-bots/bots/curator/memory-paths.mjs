import { lstatSync } from "node:fs";
import { join } from "node:path";

// Check every component, including dangling links. A missing path is valid for a new store
// or an optional harvest source. Backup sources must already exist.
export function workspaceEntry(home, parts, { directory = false, required = false, unsafe }) {
  let path = home;
  let stat;
  for (const [index, part] of parts.entries()) {
    if (!part || part === "." || part === ".." || /[\\/:\0]/.test(part)) throw new Error(unsafe);
    path = join(path, part);
    stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat && !required) continue;
    const file = !directory && index === parts.length - 1;
    if (!stat || (file ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory())) throw new Error(unsafe);
  }
  return { path, stat };
}

export function memoryFile(home, ...names) {
  const parts = [".herdr-bots", "runtime", "memory", ...names];
  return workspaceEntry(home, parts, { unsafe: "Unsafe memory path." }).path;
}
