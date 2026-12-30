import { AsyncLocalStorage } from "node:async_hooks";
import { dirname, join } from "node:path";

export interface RuntimeEntries {
  readonly botsEntry: string;
  readonly boardEntry: string;
  readonly boardPrefix?: readonly string[];
  readonly packageRoot: string;
  readonly assetsRoot: string;
  readonly referencesDir: string;
  readonly boardAssetsDir: string;
  readonly adaptersDir: string;
  readonly adapterExtension: ".mjs" | ".js";
}

export function runtimeEntriesFor(botsEntry: string): RuntimeEntries {
  const bundled = botsEntry.endsWith(".mjs");
  const entryDir = dirname(botsEntry);
  const packageRoot = bundled ? entryDir : dirname(entryDir);
  const skillRoot = bundled ? dirname(entryDir) : join(packageRoot, "skills", "herdr-bots");
  return Object.freeze({
    botsEntry, boardEntry: botsEntry, boardPrefix: Object.freeze(["board"]),
    packageRoot,
    assetsRoot: join(packageRoot, "assets"),
    boardAssetsDir: join(bundled ? entryDir : join(skillRoot, "scripts"), "assets", "board"),
    referencesDir: join(skillRoot, "references"),
    adaptersDir: join(entryDir, "adapters"),
    adapterExtension: bundled ? ".mjs" : ".js",
  });
}

// Direct library consumers use the compiled development layout.
const defaults = /* @__PURE__ */ runtimeEntriesFor(join(import.meta.dirname, "..", "entry.js"));
export const PACKAGE_ROOT = defaults.packageRoot;

// Trusted local callers scope their layout to one invocation and its async descendants.
const scope = /* @__PURE__ */ new AsyncLocalStorage<RuntimeEntries>();

export function withRuntimeEntries<T>(entries: RuntimeEntries, run: () => T): T {
  return scope.run(entries, run);
}

export function runtimeEntries(): RuntimeEntries {
  return scope.getStore() ?? defaults;
}

export function boardCommand(): string[] {
  const { boardEntry, boardPrefix = [] } = runtimeEntries();
  return [boardEntry, ...boardPrefix];
}
