import { lstatSync } from "node:fs";
import { join } from "node:path";

// A single view page must cover the longest body accepted by the writer.
export const MAX_BODY_CHARS = 1500;

// Validate every existing component, including dangling links and files with a second name.
// New stores can use the same path before creation. This function never creates directories.
export function memoryFile(home, ...names) {
  const parts = [".herdr-bots", "runtime", "memory", ...names];
  let path = home;
  for (const [index, part] of parts.entries()) {
    if (!part || part === "." || part === ".." || /[\\/:\0]/.test(part)) throw new Error("Unsafe memory path.");
    path = join(path, part);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) continue;
    const file = index === parts.length - 1;
    if (file ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory()) throw new Error("Unsafe memory path.");
  }
  return path;
}

// 2.0.140 sends analytics independently of the lexical search mode.
export function memvidEnv() {
  return { ...process.env, MEMVID_OFFLINE: "1", MEMVID_TELEMETRY: "0" };
}

// On an empty store, memvid 2.0.140 may log these on either side of the lookup error.
const reloadError = "ERROR Error while loading searcher after commit was detected. ";
const emptyStoreDiagnostics = new Set([
  reloadError + 'OpenReadError(FileDoesNotExist("meta.json"))',
  reloadError + 'LockFailure(IoError(Os { code: 2, kind: NotFound, message: "No such file or directory" }), None)',
]);

export function missingFrame(stderr, uri) {
  const errors = stderr?.trimEnd().split(/\r?\n/).filter(line => !emptyStoreDiagnostics.has(line));
  return errors?.length === 1 && errors[0] === `Frame with uri '${uri}' was not found`;
}

function botName(value) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value)) throw new Error("Expected a local Bot name.");
  return value.toLowerCase();
}

// CLI flags and the selected role can change ctx.bot. Only the launching session grants access.
export function memoryStores(home, { layer = "all", bot } = {}) {
  const identity = process.env.BOTS_CURRENT_BOT;
  const caller = identity === undefined ? null : botName(identity);
  const target = bot === undefined ? caller : botName(bot);
  if (caller && caller !== "curator" && caller !== target) throw new Error("Cannot read another Bot's memory.");
  if (layer === "bot" && !target) throw new Error("Specify a Bot for the private layer.");

  const stores = [];
  if (layer !== "bot") stores.push({ layer: "repo", bot: null, file: memoryFile(home, "repo.mv2") });
  if (layer !== "repo" && target) {
    stores.push({ layer: "bot", bot: target, file: memoryFile(home, "bots", `${target}.mv2`) });
  }
  return stores;
}
