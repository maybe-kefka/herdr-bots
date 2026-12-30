import { AsyncLocalStorage } from "node:async_hooks";
import { dirname, join } from "node:path";

export const assignmentTemplates = Object.freeze(["coordinator", "implementer", "inspector"]);

export interface RuntimeEntries {
  readonly botsEntry: string;
  readonly packageRoot: string;
  readonly assetsRoot: string;
  readonly setupAssets?: string;
  readonly templates?: readonly string[];
  readonly sessionAssets?: string;
  readonly sessionRulesFile?: string;
  readonly referencesDir: string;
  readonly adaptersDir: string;
  readonly adapterExtension: ".mjs" | ".js";
}

const dist = join(import.meta.dirname, "..");
const workspace = dist.endsWith(join("packages", "bots", "dist")) ? join(dist, "../../..") : undefined;
const workspaceEntry = workspace && join(workspace, "packages", "cli", "dist", "entry.js");

export function runtimeEntriesFor(botsEntry: string): RuntimeEntries {
  const bundled = botsEntry.endsWith(".mjs");
  const entryDir = dirname(botsEntry);
  const localCli = workspace && botsEntry === workspaceEntry;
  const packageRoot = localCli ? workspace : bundled ? entryDir : dirname(entryDir);
  const skillRoot = bundled ? dirname(entryDir) : join(packageRoot, "skills", "herdr-bots");
  return Object.freeze({
    botsEntry,
    packageRoot,
    assetsRoot: join(bundled || workspace ? packageRoot : dist, "assets"),
    setupAssets: bundled ? "core" : join(dist, "setup-assets"),
    referencesDir: join(skillRoot, "references"),
    adaptersDir: join(localCli ? dist : entryDir, "adapters"),
    adapterExtension: bundled ? ".mjs" : ".js",
  });
}

const defaults = runtimeEntriesFor(workspaceEntry ?? join(dist, "entry.js"));
export const PACKAGE_ROOT = defaults.packageRoot;

// Trusted local callers scope their layout to one invocation and its async descendants.
const scope = /* @__PURE__ */ new AsyncLocalStorage<RuntimeEntries>();

export function withRuntimeEntries<T>(entries: RuntimeEntries, run: () => T): T {
  return scope.run(entries, run);
}

export function runtimeEntries(): RuntimeEntries {
  return scope.getStore() ?? defaults;
}
