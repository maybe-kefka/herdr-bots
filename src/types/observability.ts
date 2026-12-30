import type * as Core from "@herdr-bots/bots/types";

export { isUuidV4 } from "@herdr-bots/bots/types";
export type { LocatedSession, SessionHead, SessionFile, SessionTerminal, SessionObservability } from "@herdr-bots/bots/types";

export interface SessionContext extends Core.SessionContext { taskId?: string }
export interface SessionLookup extends Core.SessionLookup, SessionContext {}
export interface SessionParseInput extends Core.SessionParseInput, SessionContext {}
