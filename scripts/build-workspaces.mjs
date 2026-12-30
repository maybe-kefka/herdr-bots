import { execFileSync } from "node:child_process";
import {
  cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, unlinkSync, writeFileSync,
} from "node:fs";
import { basename, relative, resolve } from "node:path";
import config from "../tsconfig.json" with { type: "json" };

const root = resolve(import.meta.dirname, "..");
const modules = resolve(root, "node_modules");
const scope = resolve(modules, "@herdr-bots");
const projects = config.references.map(({ path }) => resolve(root, path));

// npm ci creates these links. An offline dependency copy can have missing or stale links.
for (const dir of [modules, scope]) {
  if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error(`Use a separate node_modules copy for this worktree: ${dir}`);
  }
}
mkdirSync(scope, { recursive: true });
for (const project of projects) {
  const link = resolve(scope, basename(project));
  const existing = lstatSync(link, { throwIfNoEntry: false });
  if (existing) {
    if (!existing.isSymbolicLink()) throw new Error(`Expected an npm workspace link: ${link}`);
    if (resolve(scope, readlinkSync(link)) === project) continue;
    unlinkSync(link);
  }
  symlinkSync(process.platform === "win32" ? project : relative(scope, project), link, "junction");
}

execFileSync(process.execPath, [resolve(modules, "typescript/bin/tsc"), "-b", ...projects], {
  cwd: root,
  stdio: "inherit",
});

// Derive standalone setup assets from the same sources that ship in the Skill.
const dist = resolve(root, "packages/bots/dist");
if (existsSync(resolve(dist, "runner/setup.js"))) {
  const source = resolve(root, "assets");
  cpSync(resolve(source, "bots-cli"), resolve(dist, "assets/bots-cli"), { recursive: true });
  const target = resolve(dist, "setup-assets");
  rmSync(target, { recursive: true, force: true });
  const { assignmentTemplates } = await import("@herdr-bots/bots/config");
  for (const name of assignmentTemplates) {
    cpSync(resolve(source, "templates", name), resolve(target, "templates", name), { recursive: true });
  }
  const schemas = resolve(target, "schemas");
  cpSync(resolve(source, "schemas"), schemas, { recursive: true });

  function projectSchema(name, project) {
    const file = resolve(schemas, `${name}.schema.json`);
    const schema = JSON.parse(readFileSync(file, "utf8"));
    project(schema);
    writeFileSync(file, JSON.stringify(schema, null, 2) + "\n");
  }

  projectSchema("config", ({ properties, definitions }) => {
    delete properties.board;
    delete properties.roles.additionalProperties.properties.board;
    delete definitions.settings.properties.board;
    delete definitions.botSettings.properties.board;
  });
  projectSchema("bot", ({ properties }) => {
    delete properties.board;
    properties.taskHandler.description = "可选的处理器声明，包含会话方式和能力标签。";
    properties.taskHandler.properties.capabilities.description = "处理器能力标签列表。";
  });

  // Preserve the editor documentation for just the fields in the compiled core interface.
  const { default: ts } = await import("typescript");
  function toolContext(file) {
    const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    const context = src.statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === "ToolContext");
    if (!context) throw new Error(`Missing ToolContext in ${file}`);
    return context;
  }
  const context = toolContext(resolve(source, "types/tool.d.ts"));
  const fields = new Set(toolContext(resolve(dist, "tools/types.d.ts")).members.map(member => member.name.text));
  const declaration = context.getSourceFile().text;
  const members = context.members.filter(member => fields.has(member.name.text));
  const types = declaration.slice(0, context.members.pos) +
    members.map(member => member.getFullText()).join("") + declaration.slice(context.members.end);
  mkdirSync(resolve(target, "types"), { recursive: true });
  writeFileSync(resolve(target, "types/tool.d.ts"), types);
}
