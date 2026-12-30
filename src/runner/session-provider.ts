import { createSessionProvider as create } from "@herdr-bots/bots/runner";
import { bindRuntime } from "../config/runtime-entries.js";

export function createSessionProvider(roots?: Readonly<Record<string, string>>) {
  return { resolve: bindRuntime(create(roots).resolve) };
}
