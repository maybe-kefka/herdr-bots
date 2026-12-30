import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { join, posix } from "node:path";
import ts from "typescript";

function sourceFiles(root: string, dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
    .filter(file => /\.tsx?$/.test(file))
    .map(file => `${dir}/${file.replaceAll("\\", "/")}`);
}

function typeOnly(node: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    if (clause?.isTypeOnly) return true;
    const names = clause?.namedBindings;
    return !clause?.name && !!names && ts.isNamedImports(names) && names.elements.length > 0 &&
      names.elements.every(item => item.isTypeOnly);
  }
  const names = node.exportClause;
  return node.isTypeOnly || (!!names && ts.isNamedExports(names) && names.elements.length > 0 &&
    names.elements.every(item => item.isTypeOnly));
}

// These loaders resolve the selected workspace extension at runtime.
const EXTENSION_IMPORTS = new Set([
  "packages/bots/src/config/adapter-registry.ts:import(pathToFileURL(entry.file).href)",
  "packages/bots/src/tools/loader.ts:import(href)",
  "packages/bots/src/tools/loader.ts:import(dataUrl)",
]);

function extractSpecifiers(file: string, source: string) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  const specifiers: { specifier: string; types: boolean }[] = [];
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
        specifiers.push({ specifier: node.moduleSpecifier.text, types: typeOnly(node) });
      }
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteralLike(node.argument.literal)) {
      specifiers.push({ specifier: node.argument.literal.text, types: true });
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const argument = node.moduleReference.expression;
      if (ts.isStringLiteral(argument)) specifiers.push({ specifier: argument.text, types: node.isTypeOnly });
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteralLike(argument)) specifiers.push({ specifier: argument.text, types: false });
      else assert.ok(!packageOf(file) || EXTENSION_IMPORTS.has(`${file}:${node.getText(tree)}`),
        `${file} must use a literal dynamic import`);
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return specifiers;
}

type ExportTarget = { types: string; import?: string; default?: string };

function exportSource(dir: string, specifier: string, target: ExportTarget): string {
  const path = target.import ?? target.default;
  assert.ok(path && /^\.\/dist\/.+\.js$/.test(path), `${specifier} needs a dist ESM export`);
  assert.equal(target.types, path.replace(/\.js$/, ".d.ts"), `${specifier} declaration must match its ESM export`);
  for (const [condition, value] of Object.entries(target)) {
    if (condition !== "types") assert.equal(value, path, `${specifier} has a divergent ${condition} export`);
  }
  // Project references preserve the source layout in dist. Inspect source even before a build.
  return path.replace(/^\.\/dist\//, `${dir}/src/`).replace(/\.js$/, ".ts");
}

const ALLOWED_DEPENDENCIES: Record<string, readonly string[]> = {
  hc: [],
  protocol: [],
  bots: ["@herdr-bots/hc", "@herdr-bots/protocol", "jsonc-parser"],
  cli: ["@herdr-bots/bots", "@herdr-bots/hc", "@herdr-bots/protocol", "commander", "@clack/prompts", "picocolors"],
};

function workspaceSources(root: string) {
  const files = sourceFiles(root, "src");
  const entries = new Map<string, string>();
  for (const name of Object.keys(ALLOWED_DEPENDENCIES)) {
    const dir = `packages/${name}`;
    const pkg = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8"));
    assert.equal(pkg.name, `@herdr-bots/${name}`);
    for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      for (const dependency of Object.keys(pkg[field] ?? {})) {
        assert.ok(ALLOWED_DEPENDENCIES[name].includes(dependency), `${pkg.name} has unexpected ${field} entry ${dependency}`);
      }
    }
    const sources = sourceFiles(root, `${dir}/src`);
    if (name === "bots" || name === "cli") {
      for (const file of sources) {
        assert.doesNotMatch(file, /\/(?:board|tasks?|ask|inbox|artifacts?|liveness)(?:[./-]|$)/,
          `unexpected Board module ${file}`);
      }
    }
    files.push(...sources);
    const exports: Record<string, ExportTarget> = pkg.exports;
    for (const [key, target] of Object.entries(exports)) {
      assert.match(key, /^\.(?:\/[^*]+)?$/, `${pkg.name} needs an explicit export for ${key}`);
      const specifier = pkg.name + key.slice(1);
      const file = exportSource(dir, specifier, target);
      assert.ok(files.includes(file), `${specifier} exports missing source ${file}`);
      entries.set(specifier, file);
    }
    assert.ok(entries.has(pkg.name), `${pkg.name} needs a root export`);
  }
  return { files: files.sort(), entries };
}

function packageOf(file: string): string | undefined {
  return /^packages\/([^/]+)\//.exec(file)?.[1];
}

export function buildGraph(root: string) {
  const { files, entries } = workspaceSources(root);
  const sources = new Map(files.map(file => [file, readFileSync(join(root, file), "utf8")]));
  const edges = new Map<string, string[]>();
  const externals = new Map<string, string[]>();
  for (const [file, source] of sources) {
    const owner = packageOf(file);
    const external: string[] = [];
    const resolved = new Set<string>();
    for (const { specifier, types } of extractSpecifiers(file, source)) {
      const edge = `${file} imports ${specifier}`;
      let target: string;
      if (specifier.startsWith(".")) {
        target = posix.join(posix.dirname(file), specifier).replace(/\.js$/, ".ts");
        assert.equal(packageOf(target), owner, `${edge} across a package boundary`);
        if (!sources.has(target) && sources.has(`${target}x`)) target += "x";
      } else if (specifier.startsWith("@herdr-bots/")) {
        const entry = entries.get(specifier);
        assert.ok(entry, `${edge} which is not exported`);
        const name = specifier.split("/", 2).join("/");
        assert.ok(!owner || owner === packageOf(entry) || ALLOWED_DEPENDENCIES[owner].includes(name),
          `${edge} across a package boundary`);
        if ((owner === "bots" || owner === "cli") && name === "@herdr-bots/protocol") {
          assert.ok(types, `${edge} but protocol imports must be type-only`);
        }
        target = entry;
      } else {
        assert.doesNotMatch(specifier, /^(?:packages\/|file:|\/|[A-Za-z]:[\\/])/, `${edge} bypasses a package boundary`);
        assert.ok(!owner || (owner !== "protocol" && isBuiltin(specifier)) || ALLOWED_DEPENDENCIES[owner].includes(specifier),
          `${edge} as an external dependency`);
        external.push(specifier);
        continue;
      }
      assert.ok(sources.has(target), `${edge} resolves to missing module ${target}`);
      resolved.add(target);
    }
    edges.set(file, [...resolved].sort());
    externals.set(file, external);
  }
  assertAcyclic(edges);
  return { files, sources, edges, externals };
}

function assertAcyclic(edges: Map<string, string[]>): void {
  const state = new Map<string, "visiting" | "done">();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const visit = (file: string): void => {
    state.set(file, "visiting");
    stack.push(file);
    for (const target of edges.get(file) ?? []) {
      const status = state.get(target);
      if (status === "visiting") {
        const start = stack.indexOf(target);
        cycles.push([...stack.slice(start), target]);
      } else if (!status) {
        visit(target);
      }
    }
    stack.pop();
    state.set(file, "done");
  };
  for (const file of edges.keys()) if (!state.has(file)) visit(file);
  assert.deepEqual(cycles, [], `source dependency cycles:\n${cycles.map(cycle => cycle.join(" -> ")).join("\n")}`);
}
