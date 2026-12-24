import { Lexer, type Token, type Tokens } from "marked";

export type SafeMarkdownTag =
  | "h1" | "h2" | "h3" | "h4" | "h5" | "h6"
  | "p" | "br" | "hr" | "strong" | "em" | "del" | "code" | "pre"
  | "blockquote" | "ul" | "ol" | "li" | "table" | "thead" | "tbody" | "tr" | "th" | "td" | "a" | "span";

export type SafeMarkdownNode =
  | { kind: "text"; text: string }
  | {
    kind: "element";
    tag: SafeMarkdownTag;
    children: SafeMarkdownNode[];
    href?: string;
    title?: string;
    start?: number;
  };

const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

// 仅放行安全链接协议与站内/相对锚点；拒绝 javascript/data/vbscript/file 等可执行或本地协议。
export function sanitizeMarkdownHref(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || /[\u0000-\u001f\u007f]/.test(value) || value.includes("\\")) return null;
  const compact = value.replace(/[\s\u0000-\u001f\u007f]+/g, "");
  if (/^(javascript|vbscript|data|file):/i.test(compact)) return null;
  if (compact.startsWith("#") || compact.startsWith("./") || compact.startsWith("../")) return value;
  if (compact.startsWith("/") && !compact.startsWith("//")) {
    // WHATWG 会把反斜杠视作斜杠；以固定看板 origin 解析，拒绝任何滑向站外的相对路径。
    try {
      const resolved = new URL(value, "http://127.0.0.1:4317/");
      if (resolved.origin !== "http://127.0.0.1:4317") return null;
    } catch {
      return null;
    }
    return value;
  }
  try {
    const parsed = new URL(value);
    return LINK_PROTOCOLS.has(parsed.protocol) ? value : null;
  } catch {
    return null;
  }
}

function text(value: unknown): SafeMarkdownNode {
  return { kind: "text", text: value === undefined || value === null ? "" : String(value) };
}

function element(tag: SafeMarkdownTag, children: SafeMarkdownNode[], extra: Omit<Extract<SafeMarkdownNode, { kind: "element" }>, "kind" | "tag" | "children"> = {}): SafeMarkdownNode {
  return { kind: "element", tag, children, ...extra };
}

function mapTokens(tokens: Token[] | undefined): SafeMarkdownNode[] {
  const result: SafeMarkdownNode[] = [];
  for (const token of tokens ?? []) {
    const node = mapToken(token);
    if (node) result.push(node);
  }
  return result;
}

function mapToken(token: Token): SafeMarkdownNode | null {
  const generic = token as Token & { type: string; text?: string; tokens?: Token[]; raw?: string };
  switch (token.type) {
    case "space":
    case "def":
      return null;
    case "escape":
      return text((token as Tokens.Escape).text);
    case "html": {
      // 原始 HTML 一律作为纯文本显示，不产生任何真实标签或属性。
      const html = token as Tokens.HTML;
      return text(typeof html.text === "string" ? html.text : html.raw);
    }
    case "text": {
      const raw = token as Tokens.Text;
      if (Array.isArray(raw.tokens) && raw.tokens.length > 0) {
        return element("span" as SafeMarkdownTag, mapTokens(raw.tokens));
      }
      return text(raw.text ?? raw.raw);
    }
    case "strong":
      return element("strong", mapTokens((token as Tokens.Strong).tokens));
    case "em":
      return element("em", mapTokens((token as Tokens.Em).tokens));
    case "del":
      return element("del", mapTokens((token as Tokens.Del).tokens));
    case "codespan":
      return element("code", [text((token as Tokens.Codespan).text)]);
    case "br":
      return element("br", []);
    case "hr":
      return element("hr", []);
    case "code": {
      const code = token as Tokens.Code;
      return element("pre", [element("code", [text(code.text)])]);
    }
    case "blockquote":
      return element("blockquote", mapTokens((token as Tokens.Blockquote).tokens));
    case "heading": {
      const heading = token as Tokens.Heading;
      const depth = Math.max(1, Math.min(6, heading.depth));
      return element(`h${depth}` as SafeMarkdownTag, mapTokens(heading.tokens));
    }
    case "paragraph":
      return element("p", mapTokens((token as Tokens.Paragraph).tokens));
    case "list": {
      const list = token as Tokens.List;
      const children: SafeMarkdownNode[] = [];
      for (const item of list.items) {
        const itemTokens = item.tokens ?? [];
        const content = mapTokens(itemTokens);
        if (item.task) content.unshift(text(item.checked ? "[x] " : "[ ] "));
        children.push(element("li", content));
      }
      return element(list.ordered ? "ol" : "ul", children, typeof list.start === "number" && list.ordered ? { start: list.start } : {});
    }
    case "list_item":
      return element("li", mapTokens((token as Tokens.ListItem).tokens));
    case "table": {
      const table = token as Tokens.Table;
      const headCells = table.header.map(cell => element("th", mapTokens(cell.tokens)));
      const bodyRows = table.rows.map(row => element("tr", row.map(cell => element("td", mapTokens(cell.tokens)))));
      return element("table", [
        element("thead", [element("tr", headCells)]),
        ...(bodyRows.length ? [element("tbody", bodyRows)] : []),
      ]);
    }
    case "link": {
      const link = token as Tokens.Link;
      const children = mapTokens(link.tokens);
      const href = sanitizeMarkdownHref(link.href);
      if (!href) {
        // 不安全链接降级为纯文本（保留可读标签与原始地址文本）。
        return element("span" as SafeMarkdownTag, [...children, ...(link.href ? [text(` (${link.href})`)] : [])]);
      }
      return element("a", children, {
        href,
        ...(typeof link.title === "string" && link.title ? { title: link.title } : {}),
      });
    }
    case "image": {
      const image = token as Tokens.Image;
      const alt = typeof image.text === "string" ? image.text : "";
      return text(alt ? `[image: ${alt}]` : "[image]");
    }
    case "checkbox":
      return text((token as Tokens.Checkbox).checked ? "[x] " : "[ ] ");
    default: {
      if (Array.isArray(generic.tokens) && generic.tokens.length > 0) {
        return element("span" as SafeMarkdownTag, mapTokens(generic.tokens));
      }
      const fallback = generic.text ?? generic.raw;
      return typeof fallback === "string" && fallback ? text(fallback) : null;
    }
  }
}

export function renderSafeMarkdown(source: string): SafeMarkdownNode[] {
  if (typeof source !== "string" || !source.trim()) return [];
  const tokens = Lexer.lex(source, { gfm: true });
  return mapTokens(tokens as Token[]);
}
