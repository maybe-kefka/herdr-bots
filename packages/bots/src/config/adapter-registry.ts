import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runtimeEntries } from "./runtime-entries.js";
import type { AgentAdapter, SessionObservability, SessionTerminal } from "../types.js";

type Source = "workspace" | "builtin";
interface AdapterFile {
  source: Source;
  file: string;
  priority: number;
}

// Bundled adapters are independent modules, so capture the caller's layout before dynamic import.
function bindLauncher(observer: SessionObservability, launcherEntry: string): SessionObservability {
  const bind = (terminal: SessionTerminal) => ({ ...terminal, launcherEntry });
  return {
    matchTerminal: terminal => observer.matchTerminal(bind(terminal)),
    locateSession: input => observer.locateSession({ ...input, terminal: bind(input.terminal) }),
    parseSession: input => observer.parseSession({ ...input, terminal: bind(input.terminal) }),
  };
}

export class AdapterRegistry {
  private readonly files = new Map<string, AdapterFile>();

  constructor(metaDir?: string, private readonly entries = runtimeEntries()) {
    if (metaDir) this.scan(join(metaDir, "adapters"), "workspace");
    this.scan(this.entries.adaptersDir, "builtin");
  }

  private scan(dir: string, source: Source): void {
    if (!existsSync(dir)) return;
    const files = readdirSync(dir, { withFileTypes: true });
    const extensions = source === "workspace"
      ? [".local.mjs", ".local.js", ".mjs", ".js"]
      : [this.entries.adapterExtension];
    for (const entry of files) {
      if (!entry.isFile() && !entry.isSymbolicLink()) continue;
      if (source === "builtin" && entry.name === "index.js") continue; // dist context helpers
      const priority = extensions.findIndex((ext) => entry.name.endsWith(ext));
      if (priority < 0) continue;
      const name = entry.name.slice(0, -extensions[priority].length);
      if (!name || name.startsWith(".")) continue;
      const previous = this.files.get(name);
      if (previous && (previous.source !== source || previous.priority <= priority)) continue;
      this.files.set(name, { source, file: join(dir, entry.name), priority });
    }
  }

  get names(): string[] {
    return [...this.files.keys()].sort();
  }

  // Only import the selected file. A broken override must never silently change launch behavior.
  async load(name: string): Promise<{ adapter: AgentAdapter; source: Source }> {
    const entry = this.files.get(name);
    if (!entry) {
      throw new Error(`Unsupported CLI "${name}". Available adapters: ${this.names.join(", ") || "(none)"}.`);
    }
    try {
      const { default: adapter } = await import(pathToFileURL(entry.file).href);
      if (adapter?.name !== name) throw new Error(`expected a default export with name "${name}"`);
      if (typeof adapter.binary !== "string" || !adapter.binary.trim()) throw new Error("expected a binary name");
      if (!Array.isArray(adapter.capabilities) || !adapter.capabilities.every((c: unknown) => typeof c === "string")) {
        throw new Error("expected capabilities: string[]");
      }
      if (typeof adapter.build !== "function") throw new Error("expected a build function");
      if (adapter.probe !== undefined && typeof adapter.probe !== "function") throw new Error("expected a probe function");
      const extension = adapter.observability;
      const observable = adapter.capabilities.includes("session-observability");
      if (observable !== (extension !== undefined) || (observable && (
        typeof extension?.matchTerminal !== "function" || typeof extension?.locateSession !== "function" ||
        typeof extension?.parseSession !== "function"
      ))) {
        throw new Error("session-observability requires both the capability and observability.{matchTerminal, locateSession, parseSession}");
      }
      if (entry.source === "builtin" && extension) {
        return { adapter: { ...adapter, observability: bindLauncher(extension, this.entries.botsEntry) }, source: entry.source };
      }
      return { adapter, source: entry.source };
    } catch (err) {
      throw new Error(`Cannot load adapter ${entry.file}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
