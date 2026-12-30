import type { CanonicalTranscript } from "./transcript.js";

export function isUuidV4(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

type MaybePromise<T> = T | Promise<T>;

export interface SessionTerminal {
  address: string;
  argv: readonly string[];
  /** Exact entry supplied by the local adapter registry. */
  launcherEntry?: string;
  labels: Readonly<Record<string, string>>;
  status?: { app?: string | null } | null;
  cwd: string | null;
  createdMs: number | null;
}

/** Cache only the location and stable file identity. Never expose these fields over HTTP. */
export interface LocatedSession {
  root: string;
  path: string;
  identity: string;
}

export interface SessionHead extends LocatedSession {
  head: string;
  stamp: string;
}

export interface SessionFile extends SessionHead {
  /** One contiguous JSONL window. The header is for verification and metadata only. */
  body: string;
  truncated: boolean;
}

export interface SessionContext {
  terminal: SessionTerminal;
  /** Registered workspace that supplied this adapter. */
  workspace: string;
  /** Optional adapter-specific session root supplied by the host. */
  root?: string;
}

export interface SessionLookup extends SessionContext {
  readHead(root: string, path: string): SessionHead | null;
}

export interface SessionParseInput extends SessionContext {
  file: SessionFile;
  limit: number;
}

export interface SessionObservability {
  matchTerminal(terminal: SessionTerminal): boolean;
  /** Return null when the launch cannot be bound to exactly one file. */
  locateSession(input: SessionLookup): MaybePromise<LocatedSession | null>;
  /** Recheck the fingerprint against file.head before accepting file.body. */
  parseSession(input: SessionParseInput): MaybePromise<CanonicalTranscript>;
}
