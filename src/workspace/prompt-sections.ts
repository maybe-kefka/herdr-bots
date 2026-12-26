import type { PromptFileEntry } from "../types.js";

export const PROMPT_SECTION_TAGS: Record<PromptFileEntry["layer"], string> = {
  session: "session_rules",
  bot: "bot_instructions",
  "bot-memory": "bot_local_memory",
  repo: "repo_memory",
  team: "team_instructions",
  "team-local": "team_local_instructions",
  role: "role_instructions",
  "role-local": "role_local_instructions",
};

export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function renderPromptSection(source: PromptFileEntry, body: string): string {
  const tag = PROMPT_SECTION_TAGS[source.layer];
  return `<${tag} source="${xmlEscape(source.path)}">\n${body}\n</${tag}>`;
}
