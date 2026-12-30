import assert from "node:assert/strict";
import test from "node:test";
import { renderSafeMarkdown, sanitizeMarkdownHref, type SafeMarkdownNode } from "@herdr-bots/board-ui/shared/ui/markdown";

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

test("markdown sanitizer preserves GFM nested lists, references, autolinks and setext headings", () => {
  const nested = renderSafeMarkdown("- one\n  - nested a\n  - nested b\n- two\n\n1. first\n   1. inner\n2. second\n");
  assert.equal(nested.length, 2, "top level keeps one unordered and one ordered list");
  const ul = nested[0] as Extract<SafeMarkdownNode, { kind: "element" }>;
  const ol = nested[1] as Extract<SafeMarkdownNode, { kind: "element" }>;
  assert.equal(ul.tag, "ul");
  assert.equal(ol.tag, "ol");
  assert.equal(ul.children.length, 2);
  const firstItem = ul.children[0] as Extract<SafeMarkdownNode, { kind: "element" }>;
  assert.ok(firstItem.children.some(child => child.kind === "element" && child.tag === "ul"), "nested unordered list stays inside its parent item");
  const nestedUl = firstItem.children.find(child => child.kind === "element" && child.tag === "ul") as Extract<SafeMarkdownNode, { kind: "element" }>;
  assert.equal(nestedUl.children.length, 2);
  assert.equal(ol.start, 1, "baseline marked keeps explicit ordered list start");
  const firstOrdered = ol.children[0] as Extract<SafeMarkdownNode, { kind: "element" }>;
  const nestedOl = firstOrdered.children.find(child => child.kind === "element" && child.tag === "ol") as Extract<SafeMarkdownNode, { kind: "element" }>;
  assert.ok(nestedOl, "nested ordered list stays inside its parent item");
  assert.equal(nestedOl.start, 1);
  assert.equal(ol.children.length, 2, "outer ordered list keeps both siblings");

  const references = renderSafeMarkdown("[label][ref] and [short] and [collapsed][] and [missing][nope]\n\n[ref]: https://example.com/ref \"Ref Title\"\n[short]: https://example.com/short\n[collapsed]: https://example.com/collapsed\n");
  const refAnchors = collect(references).anchors;
  assert.deepEqual(refAnchors.map(anchor => anchor.href).sort(), [
    "https://example.com/collapsed", "https://example.com/ref", "https://example.com/short",
  ]);
  assert.equal(refAnchors.find(anchor => anchor.title)?.title, "Ref Title");
  assert.ok(collect(references).text.includes("[missing][nope]"), "unresolved reference remains text");

  const autolinks = renderSafeMarkdown("Visit https://example.com/a. www.example.com and dev@example.com or <https://angle.example/x> and <mailto:hi@example.com>. Never javascript:alert(1).");
  const autolinkHrefs = collect(autolinks).anchors.map(anchor => anchor.href).sort();
  assert.deepEqual(autolinkHrefs, [
    "http://www.example.com", "https://angle.example/x", "https://example.com/a", "mailto:dev@example.com", "mailto:hi@example.com",
  ]);
  assert.equal(collect(autolinks).anchors.some(anchor => /javascript/i.test(anchor.href ?? "")), false);

  const headings = renderSafeMarkdown("Title\n=====\n\nSub\n---\n\n> outer\n> > inner\n");
  const tags = collect(headings).tags;
  for (const tag of ["h1", "h2", "blockquote"]) assert.ok(tags.includes(tag), `missing ${tag}`);
  assert.equal(tags.filter(tag => tag === "blockquote").length >= 2, true, "nested blockquote keeps inner blockquote");
});

test("markdown emphasis respects word boundaries, flanking rules and nested emphasis plus indented code", () => {
  const identifiers = renderSafeMarkdown("BOTS_CURRENT_TEAM snake_case_name src/board_ui_test.ts");
  const identifierResult = collect(identifiers);
  assert.equal(identifierResult.tags.includes("em"), false, "underscores inside identifiers never become emphasis");
  assert.equal(identifierResult.tags.includes("strong"), false);
  assert.ok(identifierResult.text.includes("BOTS_CURRENT_TEAM"));
  assert.ok(identifierResult.text.includes("snake_case_name"));
  assert.ok(identifierResult.text.includes("src/board_ui_test.ts"));

  const spaced = collect(renderSafeMarkdown("a ** b ** c"));
  assert.equal(spaced.tags.includes("strong"), false, "whitespace-delimited asterisks do not open strong emphasis");
  assert.ok(spaced.text.includes("a ** b ** c"));

  const nested = renderSafeMarkdown("***both*** and *a **b** c*");
  const nestedResult = collect(nested);
  assert.ok(nestedResult.tags.includes("strong") && nestedResult.tags.includes("em"));
  assert.equal(/\*/.test(nestedResult.text), false, "nested emphasis markers are consumed");
  assert.ok(nestedResult.text.includes("both") && nestedResult.text.includes("a b c"));

  const indented = renderSafeMarkdown("    const x = 1;\n    const y = 2;\n\nAfter");
  const indentedResult = collect(indented);
  assert.ok(indentedResult.tags.includes("pre") && indentedResult.tags.includes("code"));
  assert.ok(indentedResult.text.includes("const x = 1;\nconst y = 2;"));
  assert.ok(indentedResult.tags.includes("p"));
});
