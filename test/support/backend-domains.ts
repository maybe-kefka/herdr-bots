import assert from "node:assert/strict";

// 后端领域依赖规则：基础域 workspace 与 config 按文件级无环方向相互引用，其余领域只允许依赖下层。
const ALLOWED_DOMAINS: Record<string, readonly string[]> = {
  types: [],
  workspace: ["config", "types"],
  config: ["types", "workspace"],
  tools: ["config", "types", "workspace"],
  adapters: ["config", "types", "tools", "workspace"],
  "board/shared": ["board/shared"],
  "board/hc": ["board/hc"],
  "board/store": ["board/hc", "board/shared", "config", "types", "workspace"],
  "board/server": ["board/hc", "board/shared", "board/store", "config", "types"],
  "board/tui": ["board/shared", "board/store", "config", "types"],
  "board/lifecycle": ["board/hc", "board/server", "board/store", "board/tui", "config", "types", "workspace"],
  runner: ["adapters", "board/hc", "board/lifecycle", "board/store", "config", "tools", "types", "workspace"],
  commands: ["board/lifecycle", "board/store", "board/tui", "config", "runner", "tools", "types", "workspace"],
  bots: ["adapters", "config", "runner", "tools", "types", "workspace"],
  cli: ["commands", "workspace"],
  entry: ["board/store", "cli", "config"],
};

export function domainOf(file: string): string {
  // Keep the original domain restrictions on callers that use a public package entry.
  if (file.startsWith("packages/hc/src/")) return "board/hc";
  if (file.startsWith("packages/protocol/src/")) return "board/shared";
  if (file === "packages/bots/src/index.ts") return "bots";
  if (file === "packages/bots/src/observability.ts") return "adapters";
  if (file === "packages/cli/src/index.ts") return "cli";
  if (/^packages\/cli\/src\/(?:cli-helpers|skill-manual)\.ts$/.test(file)) return "workspace";
  const parts = file.replace(/^packages\/(?:bots|cli)\//, "").split("/");
  if (parts[1] === "board") return parts.length > 3 ? `board/${parts[2]}` : "board";
  return parts[1].replace(/\.ts$/, "");
}

export function assertDomainImports(file: string, targets: string[]): void {
  const sourceDomain = domainOf(file);
  const allowed = ALLOWED_DOMAINS[sourceDomain];
  assert.ok(allowed, `unexpected backend domain ${sourceDomain} for ${file}`);
  const pure = /^packages\/(?:bots|cli)\//.test(file);
  for (const target of targets) {
    // Package rules already restrict protocol to types and hc to its public exports.
    if (pure && /^packages\/(?:protocol|hc)\//.test(target)) continue;
    if (file.startsWith("packages/cli/src/") && target === "packages/bots/src/index.ts") continue;
    const targetDomain = domainOf(target);
    if (sourceDomain === "commands" && targetDomain === "commands" && !file.endsWith("/commands/index.ts")) {
      const forwarder = file.startsWith("src/commands/") && target === `packages/cli/${file}`;
      assert.ok(forwarder, `${file} must not import sibling command ${target}`);
    }
    assert.ok(
      targetDomain === sourceDomain || allowed.includes(targetDomain),
      `${file} (${sourceDomain}) must not import ${target} (${targetDomain}); allowed: ${allowed.join(", ") || "(same domain only)"}`,
    );
  }
}
