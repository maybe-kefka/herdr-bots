import { firstPiUserMessage } from "@herdr-bots/bots/observability";

export { parsePiTranscript, summarizeToolArguments } from "@herdr-bots/bots/observability";

export function piSessionTaskId(head: string): string | null {
  const text = firstPiUserMessage(head);
  return /^\[TASK\]\s+(?:scope=[^|]+\|\s*)?task_id=([\w.-]+)(?=\s*\||$)/.exec(text?.trimStart() ?? "")?.[1] ?? null;
}
