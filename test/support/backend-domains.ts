import assert from "node:assert/strict";

// Package exports and dependency direction are checked by the graph. Keep the
// finer-grained rules for modules within each package here.
const ALLOWED_DOMAINS: Record<string, readonly string[]> = {
  hc: [],
  protocol: [],
  types: [],
  workspace: ["config", "types"],
  config: ["types", "workspace"],
  tools: ["config", "types", "workspace"],
  adapters: ["config", "types", "tools", "workspace"],
  runner: ["adapters", "config", "tools", "types", "workspace"],
  commands: ["config", "runner", "tools", "types", "workspace"],
  bots: ["adapters", "config", "runner", "tools", "types", "workspace"],
  cli: ["commands", "workspace"],
  entry: ["cli", "config"],
  "collab/model": [],
  "collab/capabilities": ["collab/model", "collab/adapters"],
  "collab/task": ["collab/model", "collab/adapters", "collab/capabilities"],
  "collab/delivery": ["collab/model", "collab/adapters", "collab/capabilities", "collab/task", "runner"],
  "collab/application": [
    "collab/model", "collab/adapters", "collab/capabilities", "collab/delivery", "collab/task", "collab/registry", "runner", "workspace",
  ],
  "collab/adapters": ["collab/model"],
  "collab/registry": ["collab/adapters", "collab/model", "workspace"],
  "board/types": [],
  "board/config": ["board/types"],
  "board/workspace": ["board/config", "board/types"],
  "board/client": ["board/config", "collab/adapters"],
  "board/store": [
    "board/config", "board/types", "board/workspace", "board/client",
    "collab/model", "collab/task", "collab/delivery", "collab/adapters", "collab/registry",
    "collab/capabilities", "collab/application",
  ],
  "board/server": [
    "board/store", "board/config", "board/types", "board/client", "collab/model", "collab/task", "collab/adapters", "collab/registry",
    "collab/capabilities", "collab/application",
  ],
  "board/tui": ["board/store", "board/config", "board/types", "collab/adapters", "collab/application"],
  "board/lifecycle": [
    "board/server", "board/store", "board/tui", "board/config", "board/types", "board/workspace", "board/client", "collab/adapters",
    "collab/capabilities", "collab/application",
  ],
  "board/runner": ["board/store", "board/config", "board/types", "board/workspace", "collab/task", "collab/adapters", "collab/application"],
  "board/cli": [
    "board/lifecycle", "board/store", "board/tui", "board/config", "board/runner", "board/types", "board/workspace", "collab/adapters",
    "collab/capabilities", "collab/application", "collab/registry",
  ],
  "board/index": ["board/cli", "board/config", "board/store"],
  "board/entry": ["board/cli", "board/config", "board/runner", "board/store", "collab/application"],
};

function domainOf(file: string): string {
  const [, owner, , part] = file.split("/");
  if (owner === "hc" || owner === "protocol") return owner;
  const domain = part.replace(/\.ts$/, "");
  if (owner === "board" || owner === "collab") return `${owner}/${domain}`;
  if (domain === "index") return owner;
  if (domain === "observability") return "adapters";
  if (domain === "cli-helpers" || domain === "skill-manual") return "workspace";
  return domain;
}

export function assertDomainImports(file: string, targets: string[]): void {
  const sourceDomain = domainOf(file);
  const allowed = ALLOWED_DOMAINS[sourceDomain];
  assert.ok(allowed, `unexpected backend domain ${sourceDomain} for ${file}`);
  for (const target of targets) {
    const targetDomain = domainOf(target);
    if (targetDomain === "protocol") continue;
    if (sourceDomain !== "board/tui" && targetDomain === "hc") continue;
    if (sourceDomain === "collab/adapters" && target.startsWith("packages/bots/")) continue;
    if (sourceDomain.startsWith("board/") && sourceDomain !== "board/tui" && target.startsWith("packages/bots/")) continue;
    if (file.startsWith("packages/cli/src/") && targetDomain === "bots") continue;
    if (sourceDomain === "commands" && targetDomain === "commands" && !file.endsWith("/commands/index.ts")) {
      assert.fail(`${file} must not import sibling command ${target}`);
    }
    assert.ok(
      targetDomain === sourceDomain || allowed.includes(targetDomain),
      `${file} (${sourceDomain}) must not import ${target} (${targetDomain}); allowed: ${allowed.join(", ") || "(same domain only)"}`,
    );
  }
}
