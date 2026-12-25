import assert from "node:assert/strict";
import test from "node:test";
import { renderSafeMarkdown, sanitizeMarkdownHref, type SafeMarkdownNode } from "../dist/board/shared/markdown.js";

const ALLOWED_TAGS = new Set([
  "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "strong", "em", "del", "code", "pre",
  "blockquote", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "a", "span",
]);

function walk(nodes: SafeMarkdownNode[], visit: (node: SafeMarkdownNode) => void): void {
  for (const node of nodes) {
    visit(node);
    if (node.kind === "element") walk(node.children, visit);
  }
}

function collect(nodes: SafeMarkdownNode[]) {
  const tags: string[] = [];
  const anchors: Array<{ href?: string; title?: string }> = [];
  const text: string[] = [];
  const keys: string[] = [];
  walk(nodes, node => {
    if (node.kind === "text") {
      text.push(node.text);
      return;
    }
    tags.push(node.tag);
    keys.push(...Object.keys(node).sort());
    if (node.tag === "a") anchors.push({ href: node.href, title: node.title });
  });
  return { tags, anchors, text: text.join(""), keys };
}

test("markdown sanitizer blocks raw HTML, scripts, iframes, event handlers and dangerous protocols", () => {
  const source = [
    "# Safe",
    "",
    "<script>alert('xss')</script>",
    "<iframe src=\"https://evil.example/frame\"></iframe>",
    "<img src=x onerror=alert(1)>",
    "<a href=\"javascript:alert(1)\" onclick=\"alert(2)\">raw link</a>",
    "",
    "[js](javascript:alert(1)) and [data](data:text/html,<script>alert(1)</script>)",
    "[vb](vbscript:msgbox) [file](file:///etc/passwd) [proto](//evil.example/x)",
    "[back](/\\evil.example/x) [back2](\\evil.example/x)",
    "[safe](https://example.com/a?x=1) [mail](mailto:dev@example.com) [anchor](#section) [rel](/docs/guide)",
  ].join("\n");
  const result = collect(renderSafeMarkdown(source));
  for (const tag of result.tags) assert.ok(ALLOWED_TAGS.has(tag), `unexpected tag ${tag}`);
  assert.equal(result.tags.includes("script"), false);
  assert.equal(result.tags.includes("iframe"), false);
  assert.equal(result.tags.includes("img"), false);
  assert.ok(!result.keys.includes("onclick"), "raw html attributes must never become props");
  assert.ok(!result.keys.includes("onerror"));
  assert.ok(result.text.includes("<script>alert('xss')</script>"), "raw HTML is preserved as inert text");
  assert.ok(result.text.includes("<iframe"));
  const hrefs = result.anchors.map(anchor => anchor.href);
  assert.ok(hrefs.every(href => typeof href === "string"));
  assert.equal(hrefs.some(href => /^(javascript|data|vbscript|file):/i.test(href!)), false);
  assert.equal(hrefs.some(href => href!.startsWith("//")), false);
  assert.equal(hrefs.some(href => href!.includes("\\")), false, "backslash paths must never become anchors");
  assert.equal(hrefs.some(href => href!.startsWith("/") && href!.startsWith("//")), false);
  assert.ok(hrefs.includes("https://example.com/a?x=1"));
  assert.ok(hrefs.includes("mailto:dev@example.com"));
  assert.ok(hrefs.includes("#section"));
  assert.ok(hrefs.includes("/docs/guide"));
  assert.ok(result.tags.includes("strong") || result.tags.includes("p"));
});

test("markdown sanitizer preserves safe semantic markdown structures", () => {
  const source = [
    "## Heading",
    "",
    "Paragraph with **bold**, *em*, `code` and ~~gone~~.",
    "",
    "- one",
    "- two",
    "",
    "1. first",
    "2. second",
    "",
    "> quoted line",
    "",
    "```ts",
    "const x = 1 < 2;",
    "```",
    "",
    "| key | value |",
    "| --- | --- |",
    "| a | b |",
  ].join("\n");
  const result = collect(renderSafeMarkdown(source));
  for (const tag of ["h2", "p", "strong", "em", "code", "del", "ul", "li", "ol", "blockquote", "pre", "table", "thead", "tbody", "tr", "th", "td"]) {
    assert.ok(result.tags.includes(tag), `missing ${tag}`);
  }
  assert.ok(result.text.includes("const x = 1 < 2;"));
  assert.equal(result.tags.includes("script"), false);
});

test("anchor sanitizer accepts only safe protocols and relative anchors", () => {
  assert.equal(sanitizeMarkdownHref("https://example.com/x"), "https://example.com/x");
  assert.equal(sanitizeMarkdownHref("http://127.0.0.1:4317/x"), "http://127.0.0.1:4317/x");
  assert.equal(sanitizeMarkdownHref("mailto:a@example.com"), "mailto:a@example.com");
  assert.equal(sanitizeMarkdownHref("#item=q-1"), "#item=q-1");
  assert.equal(sanitizeMarkdownHref("./a.md"), "./a.md");
  assert.equal(sanitizeMarkdownHref("../a.md"), "../a.md");
  assert.equal(sanitizeMarkdownHref("/relative/path"), "/relative/path");
  for (const bad of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html,<script>1</script>",
    "vbscript:msgbox",
    "file:///etc/passwd",
    "//evil.example/x",
    "/\\evil.example/x",
    "\\/evil.example/x",
    "\\\\evil.example/x",
    "/\\\\evil.example/x",
    "", "   ",
  ]) {
    assert.equal(sanitizeMarkdownHref(bad), null, bad);
  }
  assert.equal(sanitizeMarkdownHref(undefined), null);
});
