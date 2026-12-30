import { AsyncLocalStorage } from "node:async_hooks";
import type { BotDefinition, EffectiveSettings, RoleKey } from "../types.js";
import type { LoadedConfig } from "./types.js";

export interface SettingsContext {
  config: LoadedConfig;
  bot: BotDefinition;
  ref: string;
  role?: RoleKey;
  sources: EffectiveSettings["sources"];
}

/** Additional fields belong to the invoking host, including nested peer and team lookups. */
export interface ConfigExtension {
  bot?(raw: Record<string, unknown>, file: string): object;
  setting?(key: string, value: unknown, invalid: (reason: string) => never): boolean;
  section?(key: string, value: unknown, context: {
    file: string;
    hasProtoKey: boolean;
    invalid: (key: string, reason: string) => never;
  }): object | undefined;
  effective?(input: SettingsContext): object;
}

const extensions = /* @__PURE__ */ new AsyncLocalStorage<ConfigExtension>();

export function withConfigExtension<T>(extension: ConfigExtension, run: () => T): T {
  return extensions.run(extension, run);
}

export function configExtension(): ConfigExtension | undefined {
  return extensions.getStore();
}
