import { readFileSync } from "node:fs";
import type { PromptFileEntry, SkillIndexEntry, StaticPromptFile } from "../types.js";

export const PROMPT_SECTION_TAGS: Record<PromptFileEntry["layer"], string> = {
  session: "session_rules",
  bot: "bot_instructions",
  "bot-memory": "bot_local_memory",
  repo: "repo_memory",
  "repo-local": "repo_local_memory",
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

export const COMPOSED_CONTEXT_OPEN = "<herdr_bots_context>\n";
export const COMPOSED_CONTEXT_CLOSE = "\n</herdr_bots_context>\n";

export function renderComposedContext(sections: string[]): string {
  return `${COMPOSED_CONTEXT_OPEN}${sections.join("\n")}${COMPOSED_CONTEXT_CLOSE}`;
}

export function readPromptSection(source: PromptFileEntry): string {
  if (source.kind === "memory") return source.rendered;
  return renderPromptSection(source, readFileSync(source.path, "utf8"));
}

export function renderPromptSection(source: StaticPromptFile, body: string): string {
  const tag = PROMPT_SECTION_TAGS[source.layer];
  return `<${tag} source="${xmlEscape(source.path)}">\n${body.trim()}\n</${tag}>`;
}

export function renderSkillsSection(skills: SkillIndexEntry[]): string {
  const entries = skills.map((skill) =>
    [
      "  <skill>",
      `    <name>${xmlEscape(skill.name)}</name>`,
      `    <description>${xmlEscape(skill.description)}</description>`,
      `    <location>${xmlEscape(skill.location)}</location>`,
      "  </skill>",
    ].join("\n")
  );
  return [
    "<available_skills>",
    "Read a skill's SKILL.md only when a task matches its description; use `bots skills read <name>` and load skills progressively instead of loading every file up front.",
    ...entries,
    "</available_skills>",
    "",
  ].join("\n");
}
