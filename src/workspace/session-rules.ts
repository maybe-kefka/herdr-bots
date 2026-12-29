import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SessionPromptProfile } from "../types.js";
import { SESSION_RULES_PATH } from "./paths.js";
import { xmlEscape } from "./prompt-sections.js";
import { sessionVisibility } from "./session-profile.js";

const headings = {
  core: "Responsiveness",
  native: "Native tool boundaries",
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
} satisfies Record<keyof ReturnType<typeof sessionVisibility>, string>;

const required = new Set<string>(Object.values(headings));

export function readSessionRules() {
  const source = readFileSync(SESSION_RULES_PATH, "utf8");
  const bodies = new Map<string, string>();
  for (const block of source.split(/^##[ \t]+/m).slice(1)) {
    const [heading, ...lines] = block.split("\n");
    const key = heading.trim();
    if (!required.has(key) || bodies.has(key)) {
      throw new Error(`Unknown or duplicate section "${key}" in ${SESSION_RULES_PATH}`);
    }
    bodies.set(key, lines.join("\n").trim());
  }
  for (const key of required) {
    if (!bodies.get(key)) throw new Error(`Missing or empty section "${key}" in ${SESSION_RULES_PATH}`);
  }
  return { source, bodies };
}

export function renderSessionRules(profile: SessionPromptProfile, rules: ReturnType<typeof readSessionRules>): string {
  const fields = Object.entries(profile).map(([key, value]) => {
    const text = typeof value === "object" ? JSON.stringify(value) : String(value);
    return `  <${key}>${xmlEscape(text)}</${key}>`;
  });
  const visible = sessionVisibility(profile);
  const selected = (Object.keys(headings) as Array<keyof typeof headings>).filter(key => visible[key]);
  return [
    "<session_context>", ...fields, "</session_context>",
    `<session_rules source="${xmlEscape(SESSION_RULES_PATH)}">`,
    selected.map(key => rules.bodies.get(headings[key])).join("\n\n"),
    "</session_rules>",
  ].join("\n");
}

export function planSessionRules(profile: SessionPromptProfile, composedDir: string) {
  const rules = readSessionRules();
  const rendered = renderSessionRules(profile, rules);
  const digest = createHash("sha256").update(JSON.stringify([profile, rules.source, rendered])).digest("hex").slice(0, 24);
  return { path: join(composedDir, `session-rules-${digest}.md`), rendered };
}
