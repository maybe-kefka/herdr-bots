import { readFileSync } from "node:fs";
import {
  renderSessionRules as render, sessionRulesPlan, sessionRuleSections as select, type SessionRules as Rules,
} from "@herdr-bots/bots/workspace";
import type { SessionPromptProfile } from "../types.js";
import { sessionRulesPath } from "./paths.js";
import { sessionVisibility } from "./session-profile.js";

type SessionVisibility = ReturnType<typeof sessionVisibility>;
export type SessionRules = Rules<keyof SessionVisibility>;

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
  return select(visible, rules);
}

export function renderSessionRules(profile: SessionPromptProfile, rules: SessionRules, extra?: readonly string[]) {
  return render({ profile, rules, visible: sessionVisibility(profile), extraSessionRules: extra });
}

export function planSessionRules(profile: SessionPromptProfile, composedDir: string, extra?: readonly string[]) {
  const rules = readSessionRules();
  const rendered = renderSessionRules(profile, rules, extra);
  return sessionRulesPlan({ profile, composedDir, source: rules.source, rendered });
}
