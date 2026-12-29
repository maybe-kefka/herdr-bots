import { memoryFile } from "./memory-paths.mjs";
import { privateStoreOwner } from "./memory-access.mjs";

// A single view page must cover the longest body accepted by the writer.
export const MAX_BODY_CHARS = 1500;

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

export function memoryStores(home, { layer = "all", bot } = {}) {
  const target = privateStoreOwner(layer, bot);

  const stores = [];
  if (layer !== "bot") stores.push({ layer: "repo", bot: null, file: memoryFile(home, "repo.mv2") });
  if (layer !== "repo" && target) {
    stores.push({ layer: "bot", bot: target, file: memoryFile(home, "bots", `${target}.mv2`) });
  }
  return stores;
}
