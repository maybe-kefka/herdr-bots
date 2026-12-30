import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildGraph } from "./support/backend-graph.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const graph = buildGraph(ROOT);
const backendFiles = graph.files.filter(file => !file.startsWith("src/board-ui/"));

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
  cli: ["commands", "workspace"],
  entry: ["board/store", "cli", "config"],
};

function domainOf(file: string): string {
  // Keep the original domain restrictions on callers that use a public package entry.
  if (file.startsWith("packages/hc/src/")) return "board/hc";
  if (file.startsWith("packages/protocol/src/")) return "board/shared";
  if (file === "src/types.ts") return "types";
  if (file === "src/cli.ts") return "cli";
  if (file === "src/entry.ts") return "entry";
  const parts = file.split("/");
  if (parts[1] === "board") return parts.length > 3 ? `board/${parts[2]}` : "board";
  return parts[1].replace(/\.ts$/, "");
}

test("backend source graph is acyclic and respects the domain DAG", () => {
  assert.ok(backendFiles.length >= 100, `expected full backend graph, got ${backendFiles.length} files`);
  assert.ok(backendFiles.reduce((sum, file) => sum + graph.edges.get(file)!.length, 0) >= 300, "expected resolved backend import edges");

  // Domain-level one-way DAG and explicit isolation rules.
  for (const file of backendFiles) {
    const sourceDomain = domainOf(file);
    const allowed = ALLOWED_DOMAINS[sourceDomain];
    assert.ok(allowed, `unexpected backend domain ${sourceDomain} for ${file}`);
    for (const target of graph.edges.get(file) ?? []) {
      const targetDomain = domainOf(target);
      assert.ok(
        targetDomain === sourceDomain || allowed.includes(targetDomain),
        `${file} (${sourceDomain}) must not import ${target} (${targetDomain}); allowed: ${allowed.join(", ") || "(same domain only)"}`,
      );
    }
  }

  // commands/index.ts is the only registration seam; command modules never import each other.
  for (const file of graph.files.filter(entry => entry.startsWith("src/commands/") && entry !== "src/commands/index.ts")) {
    for (const target of graph.edges.get(file) ?? []) {
      assert.equal(target.startsWith("src/commands/"), false, `${file} must not import sibling command ${target}`);
    }
  }

  // The marked parser is the sole external dependency allowed in board/shared.
  for (const file of graph.files.filter(entry => entry.startsWith("src/board/shared/"))) {
    for (const specifier of graph.externals.get(file) ?? []) {
      assert.equal(specifier, "marked", `${file} imports unexpected external package ${specifier}`);
    }
    for (const target of graph.edges.get(file) ?? []) {
      assert.equal(domainOf(target), "board/shared", `${file} must not import outside board/shared: ${target}`);
    }
  }
});

test("entry, runner and ordinary commands use focused Board imports", () => {
  for (const [file, targets] of graph.edges) {
    if (file === "src/commands/board.ts" || !["entry", "runner", "commands"].includes(domainOf(file))) continue;
    for (const target of targets) {
      assert.doesNotMatch(target, /^src\/board\/(?:store|lifecycle)\/index\.ts$/, `${file} imports ${target}`);
    }
  }
});

test("protocol, local collaboration and Board client imports stay independent of Board services", () => {
  const store = "src/board/store/";
  for (const entry of ["protocol", "collab", "board-client"]) {
    const root = store + entry + ".ts";
    assert.ok(graph.edges.has(root), `missing ${root}`);
    const reachable = new Set([root]);
    for (const file of reachable) {
      for (const target of graph.edges.get(file) ?? []) reachable.add(target);
      for (const specifier of graph.externals.get(file) ?? []) {
        const externalAllowed = specifier === "jsonc-parser" ||
          (specifier.startsWith("node:") && !/^node:http(?:s|2)?$/.test(specifier));
        assert.ok(entry !== "protocol" && externalAllowed,
          `${root} reaches external dependency ${specifier} via ${file}`);
      }
      assert.doesNotMatch(file, /^src\/board\/(?:lifecycle|server|tui)\//, `${root} reaches ${file}`);
      if (!file.startsWith(store)) continue;
      const name = file.slice(store.length);
      assert.doesNotMatch(name, /^(?:index|server-store|assets|catalog|transcript.*)\.ts$/, `${root} reaches ${file}`);
      if (entry === "board-client") {
        assert.doesNotMatch(name, /^(?:collab|task.*|items|artifacts|delivery|workspaces)\.ts$/, `${root} reaches ${file}`);
      } else {
        assert.doesNotMatch(name, /^(?:discovery|board-client)\.ts$/, `${root} reaches ${file}`);
      }
    }
  }
  assert.ok(graph.edges.has(store + "server-store.ts"));
});

test("backend modules stay under 500 lines and src keeps the current modular layout", () => {
  let maxLines = 0;
  let maxFile = "";
  for (const file of backendFiles) {
    const lines = graph.sources.get(file)!.split("\n").length;
    if (lines > maxLines) {
      maxLines = lines;
      maxFile = file;
    }
    assert.ok(lines <= 500, `${file} has ${lines} lines; keep every backend module at or below 500 lines`);
  }
  assert.ok(maxLines > 100, `expected real backend modules, max was ${maxFile} (${maxLines})`);

  assert.equal(existsSync(join(SRC, "core")), false, "src modules live under workspace/, config/, board/, runner/, tools/ and adapters/");
});

test("backend modules keep their import declarations in sync with actual usage", () => {
  for (const file of backendFiles) {
    const source = graph.sources.get(file)!;
    const importPattern = /^import\s+(?:type\s+)?([\s\S]*?)\s+from\s+["'][^"']+["'];?/gm;
    const declarations = [...source.matchAll(importPattern)];
    if (declarations.length === 0) continue;
    let remainder = source;
    for (const declaration of declarations) {
      remainder = remainder.replace(declaration[0], "");
      const clause = declaration[1].trim();
      const bindings: string[] = [];
      const named = /\{([\s\S]*?)\}/.exec(clause);
      if (named) {
        for (const rawSpecifier of named[1].split(",")) {
          const specifier = rawSpecifier.trim().replace(/^type\s+/, "");
          if (!specifier) continue;
          const alias = /\s+as\s+([A-Za-z0-9_$]+)$/.exec(specifier);
          bindings.push(alias ? alias[1] : specifier);
        }
      }
      const withoutNamed = clause.replace(/\{[\s\S]*?\}/, "").replace(/,/g, " ").trim();
      for (const part of withoutNamed.split(/\s+/).filter(Boolean)) {
        if (part === "*") continue;
        if (part === "as") continue;
        bindings.push(part);
      }
      for (const binding of bindings) {
        if (binding === "type" || binding === "*") continue;
        const pattern = new RegExp(`\\b${binding.replace(/[$]/g, "\\$&")}\\b`);
        assert.match(remainder, pattern, `${file} imports unused binding ${binding}`);
      }
    }
  }
});

test("backend domain layout exposes the four modular domains and shared modules", () => {
  for (const file of [
    "src/types.ts",
    "src/entry.ts",
    "src/cli.ts",
    "src/workspace/paths.ts",
    "src/workspace/skill-manual.ts",
    "src/config/local-config.ts",
    "src/runner/index.ts",
    "src/runner/launchers.ts",
    "src/tools/index.ts",
    "src/board/shared/markdown.ts",
    "src/board/shared/terminal-scroll.ts",
    "src/board/shared/terminal-tree.ts",
    "src/board/shared/terminal-stream.ts",
    "src/board/hc/index.ts",
    "src/board/store/index.ts",
    "src/board/server/index.ts",
    "src/board/lifecycle/index.ts",
    "src/board/tui/index.ts",
  ]) {
    assert.equal(existsSync(join(ROOT, file)), true, `missing backend module ${file}`);
  }
});
