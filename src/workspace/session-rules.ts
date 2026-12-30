import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SessionPromptProfile } from "../types.js";
import { sessionRulesPath } from "./paths.js";
import { xmlEscape } from "./prompt-sections.js";
import { sessionVisibility } from "./session-profile.js";

type SessionVisibility = ReturnType<typeof sessionVisibility>;

interface SessionRuleSection {
  key: keyof SessionVisibility;
  heading: string;
  body: string;
}

export interface SessionRules {
  path: string;
  source: string;
  sections: readonly SessionRuleSection[];
}

const headings = {
  core: "Responsiveness",
  native: "Native tool boundaries",
  ask: "User decisions",
  directBoard: "Direct Board interaction",
  spawn: "Delegation",
  owner: "Task Owner",
  ownerSpawn: "Binding Workers",
  resident: "Resident Owner",
  perTask: "Per-task Owner",
  worker: "Task Worker",
  delegated: "Other delegated work",
  reply: "Reporting to the starter",
  readOnly: "Read-only mode",
} satisfies Record<keyof SessionVisibility, string>;

const required = new Set(Object.values(headings));
const RULES_DIGEST_LENGTH = 24;

export function readSessionRules(): SessionRules {
  const path = sessionRulesPath();
  const source = readFileSync(path, "utf8");
  const bodies = new Map<string, string>();
  for (const block of source.split(/^##[ \t]+/m).slice(1)) {
    const [heading, ...lines] = block.split("\n");
    const key = heading.trim();
    if (!required.has(key) || bodies.has(key)) {
      throw new Error(`Unknown or duplicate section "${key}" in ${path}`);
    }
    bodies.set(key, lines.join("\n").trim());
  }
  const sections = (Object.keys(headings) as Array<keyof SessionVisibility>).map(key => {
    const heading = headings[key];
    const body = bodies.get(heading);
    if (!body) throw new Error(`Missing or empty section "${heading}" in ${path}`);
    return { key, heading, body };
  });
  return { path, source, sections };
}

export function sessionRuleSections(visible: SessionVisibility, rules: SessionRules) {
  return rules.sections.filter(section => visible[section.key]);
}

export function renderSessionRules(profile: SessionPromptProfile, rules: SessionRules): string {
  const fields = Object.entries(profile).map(([key, value]) => {
    const text = typeof value === "object" ? JSON.stringify(value) : String(value);
    return `  <${key}>${xmlEscape(text)}</${key}>`;
  });
  const selected = sessionRuleSections(sessionVisibility(profile), rules);
  return [
    "<session_context>", ...fields, "</session_context>",
    `<session_rules source="${xmlEscape(rules.path)}">`,
    selected.map(section => section.body).join("\n\n"),
    "</session_rules>",
  ].join("\n");
}

export function planSessionRules(profile: SessionPromptProfile, composedDir: string) {
  const rules = readSessionRules();
  const rendered = renderSessionRules(profile, rules);
  const digest = createHash("sha256").update(JSON.stringify([profile, rules.source, rendered]))
    .digest("hex").slice(0, RULES_DIGEST_LENGTH);
  return { path: join(composedDir, `session-rules-${digest}.md`), rendered };
}
