import { posix } from "node:path";

const declarations = /\bexport\s+(?:(?:async|declare|abstract)\s+)*(?:const|let|var|function|class|interface|enum|type)\s+([\w$]+)/g;
const bindings = /\b(import|export)\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?(?:\{([^}]*)\}|\*(?:\s+as\s+[\w$]+)?)(?:\s+from\s+["']([^"']+)["'])?/g;

function moduleId(path) {
  return path.replace(/\.[cm]?[jt]sx?$/, "");
}

function targetId(file, specifier) {
  if (specifier.startsWith(".")) return moduleId(posix.join(posix.dirname(file), specifier));
  return specifier.replace(/^@herdr-bots\/([^/]+).*$/, "packages/$1");
}

function* namedBindings(list) {
  for (const item of list?.split(",") ?? []) {
    const [name, alias] = item.trim().replace(/^type\s+/, "").split(/\s+as\s+/);
    if (name) yield { name, exported: alias ?? name };
  }
}

// Advisory static analysis of named ES bindings. A package entry or namespace
// import may expose bindings beyond the individual source module.
export function unusedExports(sources) {
  const exports = [];
  const seen = new Set();
  for (const [file, source] of sources) {
    for (const [, name] of source.matchAll(declarations)) exports.push({ file, name });
    for (const [, kind, list, specifier] of source.matchAll(bindings)) {
      const target = specifier && targetId(file, specifier);
      if (!list && target) seen.add(`${target}:*`);
      for (const { name, exported } of namedBindings(list)) {
        if (target) seen.add(`${target}:${name}`);
        else if (kind === "export") exports.push({ file, name: exported });
      }
    }
  }
  return exports.filter(({ file, name }) => {
    const pkg = file.split("/src/")[0];
    return [moduleId(file), pkg].every(id => !seen.has(`${id}:*`) && !seen.has(`${id}:${name}`));
  });
}
