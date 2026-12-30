import { join } from "node:path";
import type { SessionObservability } from "../types.js";
import { AdapterRegistry } from "../config/adapter-registry.js";
import { HERDR_BOTS_DIR_NAME } from "../workspace/paths.js";

export interface SessionObservabilityProvider {
  resolve(workspace: string, cli: string): Promise<{
    observer: SessionObservability;
    root?: string;
    allowedRoot?: string;
  } | null>;
}

/** The registered caller workspace can differ from the terminal cwd. */
export function createSessionProvider(
  roots: Readonly<Record<string, string>> = {},
  wrapBuiltin?: (cli: string, observer: SessionObservability) => SessionObservability,
): SessionObservabilityProvider {
  return {
    async resolve(workspace, cli) {
      const registry = new AdapterRegistry(join(workspace, HERDR_BOTS_DIR_NAME));
      const { adapter, source } = await registry.load(cli);
      if (!adapter.observability) return null;
      const root = Object.hasOwn(roots, cli) ? roots[cli] : undefined;
      const observer = source === "builtin" && wrapBuiltin ? wrapBuiltin(cli, adapter.observability) : adapter.observability;
      return { observer, root, allowedRoot: root ?? (source === "workspace" ? workspace : undefined) };
    },
  };
}
