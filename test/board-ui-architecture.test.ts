import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import test from "node:test";

const PACKAGE_ROOT = resolve(import.meta.dirname, "..");
const boardUi = join(PACKAGE_ROOT, "packages", "board-ui", "src");
const LAYERS: Record<string, number> = { shared: 0, entities: 1, features: 2, widgets: 3, app: 4 };
const protocol = JSON.parse(readFileSync(join(PACKAGE_ROOT, "packages", "protocol", "package.json"), "utf8"));
const ALLOWED_PACKAGES = new Set([
  "preact", "preact/hooks", "@xterm/xterm", "@xterm/addon-fit", "@meowsora/bloub-core", "marked",
  ...Object.keys(protocol.exports).map(key => key.replace(/^\./, "@herdr-bots/protocol")),
]);

function walk(dir: string, result: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, result);
    else result.push(full);
  }
  return result;
}

function layerOf(relativePath: string): { layer: string; slice: string } | null {
  const parts = relativePath.split(/[\\/]/);
  if (parts.length < 2 || !(parts[0] in LAYERS)) return null;
  return { layer: parts[0], slice: parts[0] === "app" ? "app" : parts[1] };
}

function importSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  for (const match of source.matchAll(/(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g)) {
    specifiers.push(match[1]);
  }
  for (const match of source.matchAll(/import\s*\(\s*["']([^"']+)["']\s*\)/g)) {
    specifiers.push(match[1]);
  }
  return specifiers;
}

test("board-ui follows Feature-Sliced Design layout and strict one-way layer imports", () => {
  assert.equal(existsSync(join(boardUi, "main.tsx")), true);
  for (const required of [
    "app/App.tsx",
    "app/providers/snapshot.ts",
    "app/styles/index.css",
    "widgets/sidebar/Sidebar.tsx",
    "widgets/inbox-workspace/InboxWorkspace.tsx",
    "widgets/terminal-kanban/TerminalKanban.tsx",
    "widgets/terminal-drawer/TerminalDrawer.tsx",
    "features/ask-form/AskForm.tsx",
    "features/terminal-interactive/useTerminalSession.ts",
    "features/terminal-transcript/TranscriptPanel.tsx",
    "features/terminal-actions/useTerminalActions.ts",
    "entities/ask-item/types.ts",
    "entities/terminal/types.ts",
    "shared/api/client.ts",
    "shared/lib/clipboard.ts",
    "shared/ui/MarkdownView.tsx",
    "shared/ui/markdown.ts",
    "shared/lib/terminal-scroll.ts",
    "shared/lib/terminal-stream.ts",
    "shared/lib/terminal-tree.ts",
  ]) {
    assert.equal(existsSync(join(boardUi, required)), true, `missing FSD module ${required}`);
  }

  const files = walk(boardUi).filter(file => /\.(ts|tsx)$/.test(file));
  for (const file of files) {
    const relativeFile = relative(boardUi, file).replace(/\\/g, "/");
    const source = readFileSync(file, "utf8");
    assert.equal(/dangerouslySetInnerHTML/.test(source), false, `${relativeFile} must not inject raw HTML`);
    const sourceInfo = layerOf(relativeFile);
    if (relativeFile !== "shared/api/client.ts") {
      assert.doesNotMatch(source, /\b(?:fetch|EventSource)\s*\(/, `${relativeFile} must use the Board client`);
    }
    for (const specifier of importSpecifiers(source)) {
      if (specifier.startsWith(".")) {
        const target = resolve(file, "..", specifier.replace(/\.js$/, ".ts"));
        const targetTsx = resolve(file, "..", specifier.replace(/\.js$/, ".tsx"));
        const resolved = existsSync(target) ? target : targetTsx;
        assert.equal(existsSync(resolved), true, `${relativeFile} imports missing module ${specifier}`);
        const relativeTarget = relative(boardUi, resolved).replace(/\\/g, "/");
        assert.ok(!relativeTarget.startsWith(".."), `${relativeFile} imports outside board-ui: ${relativeTarget}`);
        const targetInfo = layerOf(relativeTarget);
        if (!sourceInfo) {
          // main.tsx is the thin entry and may only mount app/App.
          assert.equal(relativeTarget, "app/App.tsx", `main.tsx must only import app/App.tsx, got ${relativeTarget}`);
          continue;
        }
        assert.ok(targetInfo, `${relativeFile} imports outside a FSD layer: ${relativeTarget}`);
        if (!targetInfo) continue;
        assert.ok(
          LAYERS[targetInfo.layer] <= LAYERS[sourceInfo.layer],
          `${relativeFile} (${sourceInfo.layer}) must not import upper layer ${relativeTarget}`,
        );
        if (targetInfo.layer === sourceInfo.layer) {
          assert.equal(
            targetInfo.slice,
            sourceInfo.slice,
            `${relativeFile} must not import across slices in the same layer: ${relativeTarget}`,
          );
        }
      } else {
        assert.ok(ALLOWED_PACKAGES.has(specifier),
          `${relativeFile} imports unexpected external package ${specifier}`);
      }
    }
  }
});

test("board-ui keeps every source module well below monolithic size", () => {
  const files = walk(boardUi).filter(file => /\.(ts|tsx|css)$/.test(file));
  for (const file of files) {
    const relativeFile = relative(boardUi, file).replace(/\\/g, "/");
    const lines = readFileSync(file, "utf8").split("\n").length;
    assert.ok(lines <= 500, `${relativeFile} has ${lines} lines; keep modules under 500 lines`);
  }
  const mainSource = readFileSync(join(boardUi, "main.tsx"), "utf8");
  assert.ok(mainSource.split("\n").length <= 25, "main.tsx must stay a thin mount entry");
  assert.equal(/function App|class App/.test(mainSource), false, "App must live in app/App.tsx");
});

test("the static UI can be served below a host page prefix", () => {
  const html = readFileSync(join(boardUi, "index.html"), "utf8");
  const page = "https://ui.example/web/index.html";
  const resources = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(match => match[1]).filter(url => !url.startsWith("data:"));
  assert.deepEqual(resources.map(url => new URL(url, page).href), ["https://ui.example/web/styles.css", "https://ui.example/web/app.js"]);
});

test("board-ui uses Tailwind v4 as a dev-only offline build input", () => {
  const pkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8"));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ["@clack/prompts", "commander", "jsonc-parser", "picocolors"]);
  assert.ok(pkg.devDependencies.tailwindcss, "tailwindcss must be a devDependency");
  assert.ok(pkg.devDependencies["@tailwindcss/node"], "@tailwindcss/node must be a devDependency");
  assert.ok(pkg.devDependencies["@tailwindcss/oxide"], "@tailwindcss/oxide must be a devDependency");
  const skillPkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, "skills", "herdr-bots", "package.json"), "utf8"));
  assert.equal("dependencies" in skillPkg, false, "the packaged Skill stays zero-dependency");
  const indexCss = readFileSync(join(boardUi, "app", "styles", "index.css"), "utf8");
  assert.match(indexCss, /@import\s+"tailwindcss"/);
  assert.match(indexCss, /@import\s+"@xterm\/xterm\/css\/xterm\.css"/);
  const bundleScript = readFileSync(join(PACKAGE_ROOT, "scripts", "bundle-skill.mjs"), "utf8");
  assert.match(bundleScript, /from "@tailwindcss\/node"/);
  assert.match(bundleScript, /from "@tailwindcss\/oxide"/);
  assert.match(bundleScript, /new Scanner\(/);
  assert.match(bundleScript, /\*\*\/\*\.\{ts,tsx,html\}/);
});

test("board-ui consolidates handwritten CSS into one minimal Tailwind v4 entry stylesheet", () => {
  const files = walk(boardUi);
  const cssFiles = files.filter(file => file.endsWith(".css")).map(file => relative(boardUi, file).replace(/\\/g, "/"));
  assert.deepEqual(cssFiles, ["app/styles/index.css"], "handwritten CSS must live only in app/styles/index.css");
  for (const layer of ["widgets", "features", "entities"]) {
    assert.deepEqual(
      cssFiles.filter(file => file.startsWith(`${layer}/`)),
      [],
      `${layer}/ must not contain standalone handwritten CSS files`,
    );
  }
  const indexCss = readFileSync(join(boardUi, "app", "styles", "index.css"), "utf8");
  const lines = indexCss.split("\n").length;
  assert.ok(lines <= 400, `handwritten CSS has ${lines} lines; total budget is 400 lines`);
  assert.equal(/@layer\s+components/.test(indexCss), false, "legacy component CSS must not be parked in @layer components");
  assert.match(indexCss, /@import\s+"tailwindcss"/);
  assert.match(indexCss, /@import\s+"@xterm\/xterm\/css\/xterm\.css"/);
  for (const token of [
    "--color-canvas", "--color-surface", "--color-ink", "--color-muted", "--color-hairline",
    "--color-accent", "--color-attention", "--color-danger", "--font-mono",
  ]) {
    assert.ok(indexCss.includes(`${token}:`), `@theme must declare ${token}`);
  }
  const tsxFiles = files.filter(file => /\.tsx?$/.test(file));
  for (const file of tsxFiles) {
    const relativeFile = relative(boardUi, file).replace(/\\/g, "/");
    const source = readFileSync(file, "utf8");
    assert.equal(/\bstyle\s*=\s*["']/.test(source), false, `${relativeFile} must not use static inline style to bypass Tailwind utilities`);
    assert.equal(/\bclass(?:Name)?\s*=\s*["'][^"']*\b(?:c-shell|c-sidebar|c-top-strip|c-triage-row|c-focus-inner|c-conn-badge)\b/.test(source), false, `${relativeFile} must not keep legacy handwritten class hooks`);
  }
});
