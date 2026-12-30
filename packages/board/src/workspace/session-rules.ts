import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  renderSessionRules as render, sessionRulesPlan, sessionRuleSections as select, type SessionRules as Rules,
} from "@herdr-bots/bots/workspace";
import type { SessionPromptProfile } from "../types.js";
import { runtimeEntries } from "../config/runtime-entries.js";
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

const boardHeadings = new Set([
  headings.ask, headings.directBoard, headings.owner, headings.ownerSpawn, headings.resident, headings.perTask, headings.worker,
]);
const baseHeadings = new Set(Object.values(headings).filter(heading => !boardHeadings.has(heading)));

function readSections(path: string, expected: ReadonlySet<string>) {
  const source = readFileSync(path, "utf8");
  const bodies = new Map<string, string>();
  for (const block of source.split(/^##[ \t]+/m).slice(1)) {
    const [heading, ...lines] = block.split("\n");
    const key = heading.trim();
    if (!expected.has(key) || bodies.has(key)) {
      throw new Error(`Unknown or duplicate section "${key}" in ${path}`);
    }
    bodies.set(key, lines.join("\n").trim());
  }
  return { path, source, bodies };
}

export function readSessionRules(): SessionRules {
  const { assetsRoot, sessionRulesFile = "session-rules.md" } = runtimeEntries();
  const base = readSections(join(assetsRoot, sessionRulesFile), baseHeadings);
  const board = readSections(join(assetsRoot, "board-session-rules.md"), boardHeadings);
  const sections = (Object.keys(headings) as Array<keyof SessionVisibility>).map(key => {
    const heading = headings[key];
    const { path, bodies } = boardHeadings.has(heading) ? board : base;
    const body = bodies.get(heading);
    if (!body) throw new Error(`Missing or empty section "${heading}" in ${path}`);
    return { key, heading, body };
  });
  return { path: base.path, source: `${base.source}\n${board.source}`, sections };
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
