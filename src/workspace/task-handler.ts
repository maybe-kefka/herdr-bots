import type { TaskHandlerDeclaration } from "../types.js";

const CAPABILITY = /^[^\s\x00-\x1f\x7f](?:[^\x00-\x1f\x7f]*[^\s\x00-\x1f\x7f])?$/;

// bot.jsonc 的 taskHandler 声明与 assets/schemas/bot.schema.json 保持同一约束。
export function parseTaskHandler(raw: unknown, label: string): TaskHandlerDeclaration | null {
  if (raw === undefined) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`${label}: expected an object with session and capabilities.`);
  }
  for (const key of Object.keys(raw)) {
    if (key !== "session" && key !== "capabilities") {
      throw new Error(`${label}: unknown field "${key}".`);
    }
  }
  const { session, capabilities } = raw as Record<string, unknown>;
  if (session !== "resident" && session !== "per-task") {
    throw new Error(`${label}.session: expected "resident" or "per-task".`);
  }
  if (!Array.isArray(capabilities)) {
    throw new Error(`${label}.capabilities: expected an array of capability strings.`);
  }
  const seen = new Set<string>();
  const parsed: string[] = [];
  for (const entry of capabilities) {
    if (typeof entry !== "string" || !CAPABILITY.test(entry)) {
      throw new Error(`${label}.capabilities: expected non-empty strings without surrounding whitespace or control characters.`);
    }
    if (seen.has(entry)) {
      throw new Error(`${label}.capabilities: duplicate capability "${entry}".`);
    }
    seen.add(entry);
    parsed.push(entry);
  }
  return { session, capabilities: parsed };
}
