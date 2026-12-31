import type { IncomingMessage } from "node:http";
import { validateFields, type BoardField } from "@herdr-bots/protocol";
import { TaskStoreError } from "@herdr-bots/collab/errors";
import { tokenEquals } from "./http.js";

// Path references and terminal selections require a direct local CLI connection.
// Public Board URLs, browser cookies and forwarded requests do not grant this access.
export function requireLocalCommand(req: IncomingMessage, token: string): void {
  const { remoteAddress, localAddress } = req.socket;
  const bearer = req.headers.authorization;
  const forwarded = Object.keys(req.headers).some(key =>
    key === "forwarded" || key === "x-real-ip" || key.startsWith("x-forwarded-"));
  if (!remoteAddress || remoteAddress !== localAddress || forwarded || req.headers.origin !== undefined ||
      req.headers.referer !== undefined || req.headers["sec-fetch-site"] !== undefined ||
      !bearer?.startsWith("Bearer ") || !tokenEquals(bearer.slice(7), token)) {
    throw new TaskStoreError("Direct local Board command required", 403);
  }
}

export function stringField(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new TaskStoreError(`Invalid ${key}`, 400);
  return value;
}

export function optionalStringField(body: Record<string, unknown>, key: string): string | undefined {
  const value = stringField(body, key);
  return value === null ? undefined : value;
}

export function stringListField(body: Record<string, unknown>, key: string): string[] | undefined {
  const value = body[key];
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some(entry => typeof entry !== "string" || !entry.trim())) {
    throw new TaskStoreError(`Invalid ${key}`, 400);
  }
  return [...value] as string[];
}

export function parseAskBody(body: Record<string, unknown>): {
  title: string;
  summary: string;
  scope: string | null;
  replyTo: string | null;
  fields: BoardField[];
  files: string[];
  artifacts: string[];
} {
  const rawFields = body.fields;
  let fields: BoardField[] = [];
  if (rawFields !== undefined) {
    try {
      fields = validateFields(rawFields);
    } catch (error) {
      throw new TaskStoreError(error instanceof Error ? error.message : String(error), 400);
    }
  }
  return {
    title: stringField(body, "title") ?? "",
    summary: stringField(body, "summary") ?? "",
    scope: stringField(body, "scope"),
    replyTo: stringField(body, "replyTo"),
    fields,
    files: stringListField(body, "files") ?? [],
    artifacts: stringListField(body, "artifacts") ?? [],
  };
}
