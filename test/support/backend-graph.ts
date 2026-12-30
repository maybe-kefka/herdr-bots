import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { join, posix } from "node:path";
import ts from "typescript";

function sourceFiles(root: string, dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
    .filter(file => /\.tsx?$/.test(file))
    .map(file => `${dir}/${file.replaceAll("\\", "/")}`);
}

function extractSpecifiers(file: string, source: string): string[] {
  const specifiers: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) specifiers.push(node.moduleSpecifier.text);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      specifiers.push(node.argument.literal.text);
    } else if (ts.isExternalModuleReference(node) && ts.isStringLiteral(node.expression)) {
      specifiers.push(node.expression.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteralLike(argument)) specifiers.push(argument.text);
      else assert.ok(!packageOf(file), `${file} must use a literal dynamic import in a foundation package`);
    }
    ts.forEachChild(node, visit);
  }
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest));
  return specifiers;
}

type ExportTarget = string | { types?: string; import?: string; default?: string };

function exportSource(dir: string, specifier: string, target: ExportTarget): string {
  const path = typeof target === "string" ? target : target.import ?? target.default;
  assert.ok(path && /^\.\/dist\/.+\.js$/.test(path), `${specifier} needs a dist ESM export`);
  if (typeof target !== "string" && target.types) {
    assert.equal(target.types, path.replace(/\.js$/, ".d.ts"), `${specifier} declaration must match its ESM export`);
  }
  // Project references preserve the source layout in dist. Inspect source even before a build.
  return path.replace(/^\.\/dist\//, `${dir}/src/`).replace(/\.js$/, ".ts");
}

function workspaceSources(root: string) {
  const files = sourceFiles(root, "src");
  const entries = new Map<string, string>();
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  if (!manifest.workspaces && !existsSync(join(root, "packages"))) return { files: files.sort(), entries };

  for (const name of ["hc", "protocol"]) {
    const dir = `packages/${name}`;
    const pkg = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8"));
    assert.equal(pkg.name, `@herdr-bots/${name}`);
    for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      assert.deepEqual(Object.keys(pkg[field] ?? {}), [], `${pkg.name} must keep ${field} empty`);
    }
    files.push(...sourceFiles(root, `${dir}/src`));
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
    for (const specifier of extractSpecifiers(file, source)) {
      const edge = `${file} imports ${specifier}`;
      let target: string;
      if (specifier.startsWith(".")) {
        target = posix.join(posix.dirname(file), specifier).replace(/\.js$/, ".ts");
        assert.equal(packageOf(target), owner, `${edge} across a package boundary`);
        if (!sources.has(target) && sources.has(`${target}x`)) target += "x";
      } else if (specifier.startsWith("@herdr-bots/")) {
        const entry = entries.get(specifier);
        assert.ok(entry, `${edge} which is not exported`);
        assert.ok(!owner || owner === packageOf(entry), `${edge} across a package boundary`);
        target = entry;
      } else {
        assert.doesNotMatch(specifier, /^(?:packages\/|file:|\/|[A-Za-z]:[\\/])/, `${edge} bypasses a package boundary`);
        assert.ok(!owner || (owner === "hc" && isBuiltin(specifier)), `${edge} as an external dependency`);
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
