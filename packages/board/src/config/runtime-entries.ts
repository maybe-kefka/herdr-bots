import { AsyncLocalStorage } from "node:async_hooks";
import { dirname, join } from "node:path";
import {
  assignmentTemplates, runtimeEntries as coreEntries, runtimeEntriesFor as coreEntriesFor,
  withRuntimeEntries as withCoreEntries, type RuntimeEntries as CoreEntries,
} from "@herdr-bots/bots/config";
import { withBoardConfig } from "./local-config.js";

export interface RuntimeEntries extends CoreEntries {
  readonly boardEntry: string;
  readonly boardAssetsDir: string;
}

export function runtimeEntriesFor(boardEntry: string): RuntimeEntries {
  const bundled = boardEntry.endsWith(".mjs");
  const core = bundled ? coreEntriesFor(join(dirname(boardEntry), "bots.mjs")) : coreEntries();
  const scripts = bundled ? dirname(boardEntry) : join(dirname(core.referencesDir), "scripts");
  return Object.freeze({
    ...core, setupAssets: ".", sessionAssets: ".", sessionRulesFile: "session-rules.md",
    templates: Object.freeze(["router", "supervisor", ...assignmentTemplates]),
    boardEntry,
    boardAssetsDir: join(scripts, "assets", "board"),
  });
}

const defaults = runtimeEntriesFor(join(import.meta.dirname, "..", "entry.js"));
export const PACKAGE_ROOT = defaults.packageRoot;
const scope = new AsyncLocalStorage<RuntimeEntries>();

export function withRuntimeEntries<T>(entries: RuntimeEntries, run: () => T): T {
  return scope.run(entries, () => withCoreEntries(entries, () => withBoardConfig(run)));
}

export function runtimeEntries(): RuntimeEntries {
  return scope.getStore() ?? defaults;
}

export function bindRuntime<Args extends unknown[], Result>(fn: (...args: Args) => Result) {
  return (...args: Args) => withRuntimeEntries(runtimeEntries(), () => fn(...args));
}
