import { join } from "node:path";
import type { SessionObservabilityProvider } from "../board/store/transcript.js";
import { AdapterRegistry } from "../config/adapter-registry.js";
import { HERDR_BOTS_DIR_NAME } from "../workspace/paths.js";

/** The Board supplies the registered caller workspace, which can differ from the terminal cwd. */
export function createSessionProvider(roots: Readonly<Record<string, string>> = {}): SessionObservabilityProvider {
  return {
    async resolve(workspace, cli) {
      const registry = new AdapterRegistry(join(workspace, HERDR_BOTS_DIR_NAME));
      const { adapter, source } = await registry.load(cli);
      if (!adapter.observability) return null;
      const root = Object.hasOwn(roots, cli) ? roots[cli] : undefined;
      return { observer: adapter.observability, root, allowedRoot: root ?? (source === "workspace" ? workspace : undefined) };
    },
  };
}
