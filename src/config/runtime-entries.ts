import { AsyncLocalStorage } from "node:async_hooks";
import { dirname, join } from "node:path";
import {
  assignmentTemplates, runtimeEntriesFor as coreEntriesFor, withRuntimeEntries as withCoreEntries,
  type RuntimeEntries as CoreEntries,
} from "@herdr-bots/bots/config";
import { withBoardConfig } from "./local-config.js";

export interface RuntimeEntries extends CoreEntries {
  readonly boardEntry: string;
  readonly boardPrefix?: readonly string[];
  readonly boardAssetsDir: string;
}

export function runtimeEntriesFor(botsEntry: string): RuntimeEntries {
  const core = coreEntriesFor(botsEntry);
  const scripts = botsEntry.endsWith(".mjs") ? dirname(botsEntry) : join(dirname(core.referencesDir), "scripts");
  return Object.freeze({
    ...core, setupAssets: ".", sessionAssets: ".", sessionRulesFile: "session-rules.md",
    templates: Object.freeze(["router", "supervisor", ...assignmentTemplates]),
    boardEntry: botsEntry, boardPrefix: Object.freeze(["board"]),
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

export function boardCommand(): string[] {
  const { boardEntry, boardPrefix = [] } = runtimeEntries();
  return [boardEntry, ...boardPrefix];
}
