import { createHash } from "node:crypto";
import { join } from "node:path";
import type { SessionPromptProfile } from "../types.js";
import { xmlEscape } from "./prompt-sections.js";
import { sessionVisibility } from "./session-profile.js";

type Visibility = ReturnType<typeof sessionVisibility>;

export interface SessionRules<Key extends string = keyof Visibility> {
  path: string;
  source: string;
  sections: readonly { key: Key; heading: string; body: string }[];
}

// Library consumers can preview a launch with only the compiled package.
const sections: SessionRules["sections"] = [
  {
    key: "core", heading: "Responsiveness",
    body: [
      "Keep this session responsive.",
      "Bound foreground commands with timeouts. Run slow work with `bots exec -- <cmd>` and keep its job ID.",
      "Continue independent work, then yield until notified. Match the [JOB] ID and verify exit status and evidence before reporting.",
      "Use `bots skills ls` and `bots tools ls` for discovery. Inspect `bots tools show <name>` before running a tool.",
    ].join("\n\n"),
  },
  {
    key: "native", heading: "Native tool boundaries",
    body: "Avoid native subagents, workflows, schedulers, daemons, metadata writes and question popups. Respect the session's permissions.",
  },
  {
    key: "spawn", heading: "Delegation",
    body: "Delegate only within explicit authority. Preview with `bots resolve`. Use `bots run` or `bots team run` with `--bg --async` for authorized handoffs.",
  },
  {
    key: "delegated", heading: "Delegated work",
    body: "Keep the original scope and direct owner. Escalate decisions requiring user input to your starter with [BLOCKED].",
  },
  {
    key: "reply", heading: "Reporting to the starter",
    body: [
      "Verify agreed files. Report once to your starter with `bots reply --result \"<summary>\"` or `bots reply --blocked \"<reason>\"`.",
      "For queued delivery keep the ID and wait. For unknown delivery confirm non-delivery before retrying.",
    ].join("\n\n"),
  },
  {
    key: "readOnly", heading: "Read-only mode",
    body: "This session is read-only. Inspect and report findings without editing files or changing project state. Use only `ro` tools.",
  },
];

export function readSessionRules(): SessionRules {
  return { path: "@herdr-bots/bots", source: sections.map(section => section.body).join("\n\n"), sections };
}

export function sessionRuleSections<Key extends string>(visible: Record<Key, boolean>, rules: SessionRules<Key>) {
  return rules.sections.filter(section => visible[section.key]);
}

export function renderSessionRules<Key extends string>(options: {
  profile: SessionPromptProfile;
  rules: SessionRules<Key>;
  visible: Record<Key, boolean>;
  extraSessionRules?: readonly string[];
}): string {
  const { profile, rules, visible, extraSessionRules = [] } = options;
  const fields = Object.entries(profile).map(([key, value]) => {
    const text = typeof value === "object" ? JSON.stringify(value) : String(value);
    return `  <${key}>${xmlEscape(text)}</${key}>`;
  });
  const selected = sessionRuleSections(visible, rules);
  return [
    "<session_context>", ...fields, "</session_context>",
    `<session_rules source="${xmlEscape(rules.path)}">`,
    [...selected.map(section => section.body), ...extraSessionRules].join("\n\n"),
    "</session_rules>",
  ].join("\n");
}

export function sessionRulesPlan(options: {
  profile: SessionPromptProfile;
  composedDir: string;
  source: string;
  rendered: string;
}) {
  const { profile, composedDir, source, rendered } = options;
  const digest = createHash("sha256").update(JSON.stringify([profile, source, rendered]))
    .digest("hex").slice(0, 24);
  return { path: join(composedDir, `session-rules-${digest}.md`), rendered };
}

export function planSessionRules(profile: SessionPromptProfile, composedDir: string, extraSessionRules?: readonly string[]) {
  const rules = readSessionRules();
  const rendered = renderSessionRules({ profile, rules, visible: sessionVisibility(profile), extraSessionRules });
  return sessionRulesPlan({ profile, composedDir, source: rules.source, rendered });
}
