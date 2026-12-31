import { isAbsolute } from "node:path";
import {
  isUuidV4,
  type CanonicalTranscript, type LocatedSession, type SessionObservability, type SessionTerminal,
} from "@herdr-bots/bots/types";
import { isInsidePath, readSessionFile, readSessionHead } from "@herdr-bots/bots/workspace";
import { sameBoardHome } from "./paths.js";

export interface SessionObservabilityProvider {
  resolve(workspace: string, cli: string): Promise<{
    observer: SessionObservability;
    root?: string;
    allowedRoot?: string;
  } | null>;
}

interface SessionReadTarget {
  readonly terminal: SessionTerminal;
  readonly workspaces: readonly string[];
  readonly taskId: string | undefined;
  readonly taskMember: boolean;
}

interface ObservedSession extends LocatedSession {
  stamp(): string | null;
  read(limit: number): Promise<{ transcript: CanonicalTranscript; stamp: string; truncated: boolean } | null>;
}

export class SessionReader {
  constructor(private readonly provider?: SessionObservabilityProvider) {}

  async open(target: SessionReadTarget): Promise<ObservedSession | null> {
    const { terminal, workspaces, taskId, taskMember } = target;
    const { labels } = terminal;
    const cli = labels["bots.cli"];
    const home = labels["bots.home"];
    if (!this.provider || !cli || !home || !isAbsolute(home) || !terminal.argv.length) return null;
    if (labels.kind !== "agent" || !isUuidV4(labels["bots.launch_id"])) return null;
    const workspace = workspaces.find(candidate => sameBoardHome(candidate, home));
    if (!workspace) return null;
    const selected = await this.provider.resolve(workspace, cli);
    if (!selected || selected.observer.matchTerminal(terminal) !== true) return null;
    const { observer, root, allowedRoot } = selected;
    const context = { terminal, workspace, root, taskId, taskMember };
    const allowed = (dir: string) => !allowedRoot || isInsidePath(dir, allowedRoot);
    const location = await observer.locateSession({
      ...context, readHead: (dir, path) => allowed(dir) ? readSessionHead(dir, path) : null,
    });
    if (!location || !allowed(location.root)) return null;
    const { root: sessionRoot, path } = location;
    return {
      ...location,
      stamp: () => readSessionHead(sessionRoot, path)?.stamp ?? null,
      async read(limit: number) {
        const file = readSessionFile(location);
        if (!file) return null;
        const { stamp, truncated } = file;
        const source = await observer.parseSession({ ...context, file, limit });
        if (source.available !== true || source.cli !== cli || !Array.isArray(source.entries)) return null;
        if (readSessionHead(sessionRoot, path)?.stamp !== stamp) return null;
        return { transcript: source, stamp, truncated };
      },
    };
  }
}
