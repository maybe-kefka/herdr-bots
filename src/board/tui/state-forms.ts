// TUI 表单草稿、回答组装与 Markdown/ANSI 文本展示辅助。
import type { BoardField, BoardItem } from "../store/index.js";
import { renderSafeMarkdown, type SafeMarkdownNode } from "../shared/markdown.js";
import { visibleWidth, wrapTextWithAnsi } from "./pi-tui.js";
import type { ActivityEntry, TuiInboxFilter, TuiScope, TuiView } from "./state-core.js";

export type FormDraft = Record<string, unknown>;
export type FormErrors = Record<string, string>;

export function fieldValue(field: BoardField, draft: FormDraft): unknown {
  return Object.prototype.hasOwnProperty.call(draft, field.name) ? draft[field.name] : field.defaultValue;
}

export function setDraftField(draft: FormDraft, fieldName: string, value: unknown): FormDraft {
  return { ...draft, [fieldName]: value };
}

export function toggleMultiOption(current: unknown, option: string, checked: boolean): string[] {
  const list = Array.isArray(current) ? current.filter((entry): entry is string => typeof entry === "string") : [];
  return checked ? [...new Set([...list, option])] : list.filter(entry => entry !== option);
}

export interface AnswersResult {
  answers: Record<string, unknown>;
  errors: FormErrors;
}

export function buildAnswers(
  item: Pick<BoardItem, "fields">,
  draft: FormDraft,
): AnswersResult {
  const answers: Record<string, unknown> = {};
  const errors: FormErrors = {};
  for (const field of item.fields ?? []) {
    const rawValue = fieldValue(field, draft);
    if (field.type === "boolean") {
      answers[field.name] = Boolean(rawValue);
    } else if (field.type === "multiselect") {
      const selected = Array.isArray(rawValue)
        ? rawValue.filter((entry): entry is string => typeof entry === "string" && Boolean(field.options?.includes(entry)))
        : [];
      answers[field.name] = selected;
      if (field.required && selected.length === 0) errors[field.name] = "请至少勾选一项";
    } else if (field.type === "select") {
      const value = typeof rawValue === "string" ? rawValue : "";
      if (field.required && !value) errors[field.name] = "此项为必填，请先选择";
      if (value !== "") answers[field.name] = value;
    } else {
      const value = typeof rawValue === "string" ? rawValue : "";
      if (field.required && !value.trim()) errors[field.name] = "此项为必填，请补充后再提交";
      if (field.required || value.trim() !== "") answers[field.name] = value;
    }
  }
  return { answers, errors };
}

export interface OpenTargetInput {
  view: TuiView;
  selectedItem: Pick<BoardItem, "id" | "title"> | null;
  selectedFeedEntry: { ref?: ActivityEntry["ref"] } | null;
  items: readonly Pick<BoardItem, "id" | "title">[];
  itemUrl: (id: string) => string | null;
  openUrl: string | null;
}

export interface OpenTargetResult {
  url: string | null;
  cardId: string | null;
}

export function resolveOpenTarget(input: OpenTargetInput): OpenTargetResult {
  if (input.view === "inbox" && input.selectedItem) {
    const url = input.itemUrl(input.selectedItem.id);
    if (url) return { url, cardId: input.selectedItem.id };
  }
  if (input.view === "feed" && input.selectedFeedEntry?.ref?.type === "item") {
    const item = input.items.find(entry => entry.id === input.selectedFeedEntry?.ref?.id);
    if (item) {
      const url = input.itemUrl(item.id);
      if (url) return { url, cardId: item.id };
    }
  }
  return { url: input.openUrl, cardId: null };
}


export function stripAnsiEscapes(input: string): string {
  return input
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b./g, "")
    .replace(/\r/g, "");
}

function markdownNodesToLines(nodes: readonly SafeMarkdownNode[], prefix = ""): string[] {
  const lines: string[] = [];
  for (const node of nodes) {
    if (node.kind === "text") {
      const parts = node.text.split(/\r?\n/);
      for (const part of parts) lines.push(`${prefix}${part}`);
      continue;
    }
    const tag = node.tag;
    if (tag === "br") { lines.push(""); continue; }
    if (tag === "hr") { lines.push(`${prefix}---`); continue; }
    if (tag === "pre") {
      const code = flattenInline(node.children);
      for (const line of code.split(/\r?\n/)) lines.push(`${prefix}${line}`);
      continue;
    }
    if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") {
      const level = Number(tag.slice(1));
      lines.push(`${prefix}${"#".repeat(level)} ${flattenInline(node.children)}`);
      continue;
    }
    if (tag === "ul" || tag === "ol") {
      let index = typeof node.start === "number" ? node.start : 1;
      for (const child of node.children) {
        if (child.kind !== "element" || child.tag !== "li") {
          lines.push(...markdownNodesToLines([child], `${prefix}  `));
          continue;
        }
        const bullet = tag === "ol" ? `${index++}. ` : "- ";
        const childLines = markdownNodesToLines(child.children, "");
        if (childLines.length === 0) lines.push(`${prefix}${bullet}`);
        else {
          lines.push(`${prefix}${bullet}${childLines[0]}`);
          for (const extra of childLines.slice(1)) lines.push(`${prefix}  ${extra}`);
        }
      }
      continue;
    }
    if (tag === "blockquote") {
      for (const line of markdownNodesToLines(node.children, prefix)) lines.push(`> ${line}`);
      continue;
    }
    if (tag === "table") {
      for (const child of node.children) {
        if (child.kind !== "element") continue;
        for (const row of child.children) {
          if (row.kind !== "element" || row.tag !== "tr") continue;
          const cells = row.children.map(cell => cell.kind === "element" ? flattenInline(cell.children) : cell.text);
          lines.push(`${prefix}${cells.join(" | ")}`);
        }
      }
      continue;
    }
    if (tag === "p") {
      const content = flattenInline(node.children);
      for (const line of content.split(/\r?\n/)) lines.push(`${prefix}${line}`);
      lines.push("");
      continue;
    }
    lines.push(...markdownNodesToLines(node.children, prefix));
  }
  return lines;
}

function flattenInline(nodes: readonly SafeMarkdownNode[]): string {
  let text = "";
  for (const node of nodes) {
    if (node.kind === "text") text += node.text;
    else if (node.tag === "br") text += "\n";
    else if (node.tag === "a") text += flattenInline(node.children) + (node.href ? "" : "");
    else text += flattenInline(node.children);
  }
  return text;
}

export function markdownToPlainLines(source: string): string[] {
  const nodes = renderSafeMarkdown(source);
  const lines = markdownNodesToLines(nodes);
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
  return lines.length > 0 ? lines : [""];
}

export function isMarkdownPath(path: string): boolean {
  return /\.(?:md|markdown|mdx|mkd)$/i.test(path);
}

export function wrapDisplayLines(lines: readonly string[], width: number): string[] {
  const safeWidth = Math.max(1, Math.floor(width));
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\r/g, "");
    if (line === "") { out.push(""); continue; }
    if (visibleWidth(line) <= safeWidth) {
      out.push(line);
      continue;
    }
    const wrapped = wrapTextWithAnsi(line, safeWidth);
    for (const entry of wrapped.length ? wrapped : [""]) out.push(entry);
  }
  return out.length > 0 ? out : [""];
}

export function wrapPreviewContent(path: string, content: string, width: number): string[] {
  const source = stripAnsiEscapes(content);
  const lines = isMarkdownPath(path) ? markdownToPlainLines(source) : source.split(/\r?\n/);
  return wrapDisplayLines(lines, width);
}
