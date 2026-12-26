// Board TUI 的 Mermaid 动态加载、活动时序图生成与终端安全渲染。
import type { BoardItem } from "../store/index.js";
import type { ActivityEntry, TuiTerminal } from "./state-core.js";
import { markdownToPlainLines, stripAnsiEscapes, wrapDisplayLines } from "./state-forms.js";

type LovelyMermaidModule = typeof import("lovely-mermaid");

let modulePromise: Promise<LovelyMermaidModule> | null = null;

export function loadLovelyMermaid(): Promise<LovelyMermaidModule> {
  if (!modulePromise) {
    modulePromise = import("lovely-mermaid").catch(error => {
      modulePromise = null;
      throw error;
    });
  }
  return modulePromise;
}

export const MERMAID_ANSI_THEME = {
  border: "2",
  edge: "36",
  edgeLabel: "2",
  title: "2",
} as const;

export const ACTIVITY_MERMAID_MAX_EVENTS = 24;
export const ACTIVITY_MERMAID_MAX_PARTICIPANTS = 8;

const USER_KEY = "user";
const BOARD_KEY = "board";
const OTHER_KEY = "other";
const ANSI_RESET = "\x1b[0m";
const ANSI_YELLOW = "\x1b[33m";
const ANSI_DIM = "\x1b[2m";

interface MermaidEvent {
  from: string;
  to: string;
  text: string;
}

interface MermaidContext {
  keyFor(raw: string | null | undefined): string | null;
  aliasFor(key: string): string;
}

function clipCodePoints(text: string, max: number): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  if (max <= 1) return "…".slice(0, max);
  return `${chars.slice(0, max - 1).join("")}…`;
}

function sanitizeMermaidText(raw: string, max = 64): string {
  const cleaned = String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/;/g, "；")
    .replace(/#/g, "＃")
    .replace(/:/g, "：")
    .replace(/[<>]/g, "")
    .replace(/[`"]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return clipCodePoints(cleaned || "-", max);
}

function buildContext(terminals: readonly TuiTerminal[]): MermaidContext {
  const byAddress = new Map<string, TuiTerminal>();
  const byName = new Map<string, TuiTerminal>();
  for (const terminal of terminals) {
    if (terminal.address) byAddress.set(terminal.address, terminal);
    if (terminal.name) byName.set(terminal.name, terminal);
  }
  const keyFor = (raw: string | null | undefined): string | null => {
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) return null;
    const found = byAddress.get(value) ?? byName.get(value);
    return `term:${found ? found.address : value}`;
  };
  const aliasFor = (key: string): string => {
    if (key === USER_KEY) return "用户";
    if (key === BOARD_KEY) return "看板";
    if (key === OTHER_KEY) return "其他";
    if (key.startsWith("term:")) {
      const address = key.slice(5);
      const terminal = byAddress.get(address);
      return clipCodePoints(sanitizeMermaidText(terminal?.name || address || "终端", 18), 18);
    }
    return clipCodePoints(sanitizeMermaidText(key, 18), 18);
  };
  return { keyFor, aliasFor };
}

function itemTargetKey(item: BoardItem | undefined, ctx: MermaidContext): string {
  if (!item) return BOARD_KEY;
  return ctx.keyFor(item.delivery?.target) ?? ctx.keyFor(item.replyTo) ?? BOARD_KEY;
}

function extractEvents(
  entries: readonly ActivityEntry[],
  terminals: readonly TuiTerminal[],
  items: readonly BoardItem[],
  ctx: MermaidContext,
): MermaidEvent[] {
  const events: MermaidEvent[] = [];
  const itemById = new Map(items.map(item => [item.id, item]));
  const mentionedItems = new Set<string>();
  const blockedMentioned = new Set<string>();
  const add = (from: string, to: string, text: string): void => {
    events.push({ from, to, text });
  };

  for (const entry of entries) {
    const text = String(entry.text ?? "").trim();
    if (!text) continue;
    const refTerminal = entry.ref?.type === "terminal" ? ctx.keyFor(entry.ref.id) : null;
    const refItem = entry.ref?.type === "item" ? itemById.get(entry.ref.id) : undefined;
    if (entry.ref?.type === "item") mentionedItems.add(entry.ref.id);
    let handled = false;

    if (entry.kind === "radio") {
      const send = /^对讲机发送\s*→\s*([^\r\n]+?)\s*[:：]\s*([\s\S]*)$/.exec(text);
      if (send) {
        const target = refTerminal ?? ctx.keyFor(send[1]);
        if (target) {
          add(USER_KEY, target, `插话 ${send[2] ?? ""}`);
          handled = true;
        }
      }
      const interrupt = /^温和中断\s*→\s*([\s\S]+)$/.exec(text);
      if (!handled && interrupt) {
        const target = refTerminal ?? ctx.keyFor(interrupt[1]);
        if (target) {
          add(USER_KEY, target, "中断");
          handled = true;
        }
      }
    }

    if (!handled && entry.kind === "terminal") {
      const created = /^子终端创建\s+(.+?)\s+\(([^)]+)\)(?:\s+·\s+父\s+(.+))?$/.exec(text);
      if (created) {
        const [, name, address, parentRaw] = created;
        const target = ctx.keyFor(address) ?? ctx.keyFor(name);
        if (target) {
          const parent = parentRaw?.trim() ? ctx.keyFor(parentRaw.trim()) ?? BOARD_KEY : USER_KEY;
          add(parent, target, `派发 ${name}`);
          handled = true;
        }
      }
      const ended = /^终端结束\s+(.+?)\s+\(([^)]+)\)(?:\s+·\s+exit\s+(\S+))?$/.exec(text);
      if (!handled && ended) {
        const [, name, address, exitCode] = ended;
        const target = ctx.keyFor(address) ?? ctx.keyFor(name);
        if (target) {
          add(target, BOARD_KEY, exitCode ? `结束 exit ${exitCode}` : "结束");
          handled = true;
        }
      }
      const changed = /^状态切变\s+(.+?):\s*(.+?)\s*→\s*(.+?)(?:\s+·\s+exit\s+(\S+))?$/.exec(text);
      if (!handled && changed) {
        const [, name, previous, next, exitCode] = changed;
        const target = refTerminal ?? ctx.keyFor(name);
        if (target) {
          const blocked = /blocked|needs_attention|阻塞/i.test(`${previous} ${next}`);
          const suffix = exitCode ? ` exit ${exitCode}` : "";
          add(target, BOARD_KEY, `${blocked ? "阻塞 " : ""}状态 ${previous} → ${next}${suffix}`);
          if (blocked) blockedMentioned.add(target);
          handled = true;
        }
      }
    }

    if (!handled) {
      const cardCreated = /^卡片创建\s+#(.+?)\s+([\s\S]*)$/.exec(text);
      if (cardCreated) {
        const id = cardCreated[1];
        const item = itemById.get(id);
        const title = cardCreated[2] || item?.title || id;
        add(USER_KEY, itemTargetKey(item, ctx), `bots ask #${id} ${title}`);
        mentionedItems.add(id);
        handled = true;
      }
    }

    if (!handled) {
      const submitted = /^\[BOARD_REPLY\]\s*已提交\s+#(\S+)$/.exec(text);
      if (submitted) {
        add(USER_KEY, BOARD_KEY, `[BOARD_REPLY] 已提交 #${submitted[1]}`);
        mentionedItems.add(submitted[1]);
        handled = true;
      }
    }

    if (!handled) {
      const delivery = /^\[BOARD_REPLY\]\s*(投递成功|投递失败|投递中)\s+#(\S+)(?:\s*→\s*(.*))?$/.exec(text);
      if (delivery) {
        const [, status, id] = delivery;
        let rest = (delivery[3] ?? "").trim();
        let detail = "";
        const paren = /^(.*?)（(.+)）$/.exec(rest);
        if (paren) {
          rest = paren[1].trim();
          detail = paren[2];
        }
        const target = ctx.keyFor(rest) ?? itemTargetKey(itemById.get(id), ctx);
        add(BOARD_KEY, target, `[BOARD_REPLY] ${status} #${id}${detail ? `：${detail}` : ""}`);
        mentionedItems.add(id);
        handled = true;
      }
    }

    if (!handled) {
      const target = refTerminal ?? itemTargetKey(refItem, ctx);
      const from = entry.kind === "system" ? BOARD_KEY : USER_KEY;
      add(from, target, text);
    }
  }

  for (const item of items) {
    if (item.status !== "open" || mentionedItems.has(item.id)) continue;
    add(USER_KEY, itemTargetKey(item, ctx), `bots ask #${item.id} ${item.title}`);
    mentionedItems.add(item.id);
  }

  for (const terminal of terminals) {
    const blocked = terminal.group === "needs_attention" || terminal.status === "blocked" || terminal.status === "error";
    if (!blocked) continue;
    const key = ctx.keyFor(terminal.address);
    if (!key || blockedMentioned.has(key)) continue;
    add(key, BOARD_KEY, `阻塞 ${terminal.name || terminal.address}`);
    blockedMentioned.add(key);
  }

  return events;
}

function renderEmptyDiagram(): string {
  return [
    "sequenceDiagram",
    "  participant U as 用户",
    "  Note over U: 暂无动态事件",
  ].join("\n");
}

export function buildActivityMermaid(
  entries: readonly ActivityEntry[],
  terminals: readonly TuiTerminal[],
  items: readonly BoardItem[],
): string {
  const ctx = buildContext(terminals);
  const allEvents = extractEvents(entries, terminals, items, ctx);
  if (allEvents.length === 0) return renderEmptyDiagram();

  const kept = allEvents.slice(-ACTIVITY_MERMAID_MAX_EVENTS);
  const lastSeen = new Map<string, number>();
  kept.forEach((event, index) => {
    lastSeen.set(event.from, index);
    lastSeen.set(event.to, index);
  });
  const ranked = [...lastSeen.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key]) => key);
  const keepSet = new Set(ranked.slice(0, ACTIVITY_MERMAID_MAX_PARTICIPANTS));
  if (ranked.length > keepSet.size) {
    const top = ranked.slice(0, ACTIVITY_MERMAID_MAX_PARTICIPANTS - 1);
    keepSet.clear();
    for (const key of top) keepSet.add(key);
    keepSet.add(OTHER_KEY);
  }
  const events = kept.map(event => ({
    from: keepSet.has(event.from) ? event.from : OTHER_KEY,
    to: keepSet.has(event.to) ? event.to : OTHER_KEY,
    text: sanitizeMermaidText(event.text, 72),
  }));

  const order: string[] = [];
  for (const event of events) {
    for (const key of [event.from, event.to]) {
      if (!order.includes(key)) order.push(key);
    }
  }
  let terminalIndex = 0;
  const ids = new Map<string, string>();
  for (const key of order) {
    if (key === USER_KEY) ids.set(key, "U");
    else if (key === BOARD_KEY) ids.set(key, "B");
    else if (key === OTHER_KEY) ids.set(key, "X");
    else ids.set(key, `T${++terminalIndex}`);
  }

  const lines: string[] = ["sequenceDiagram"];
  for (const key of order) {
    lines.push(`  participant ${ids.get(key)} as ${ctx.aliasFor(key)}`);
  }
  for (const event of events) {
    lines.push(`  ${ids.get(event.from)}->>${ids.get(event.to)}: ${event.text}`);
  }
  return lines.join("\n");
}

function sanitizeReason(reason: string): string {
  return clipCodePoints(
    stripAnsiEscapes(String(reason ?? ""))
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "未知错误",
    120,
  );
}

function fallbackLines(reason: string, source: string, width: number): string[] {
  const safeWidth = Math.max(1, width);
  const headline = `${ANSI_YELLOW}⚠ Mermaid 渲染失败${ANSI_RESET}`;
  const reasonLine = `${ANSI_DIM}已回退原文：${sanitizeReason(reason)}${ANSI_RESET}`;
  const cleanSource = stripAnsiEscapes(String(source ?? "")).replace(/\r\n?/g, "\n");
  const sourceLines = cleanSource.split("\n");
  const wrappedSource = wrapDisplayLines(sourceLines, safeWidth);
  return [
    ...wrapDisplayLines([headline], safeWidth),
    ...wrapDisplayLines([reasonLine], safeWidth),
    ...(wrappedSource.length > 0 ? wrappedSource : [""]),
  ];
}

export async function renderMermaidToTerminalLines(source: string, maxWidth: number): Promise<string[]> {
  const numericWidth = Number.isFinite(maxWidth) ? Math.floor(maxWidth) : 1;
  const width = Math.max(1, numericWidth);
  const rawSource = stripAnsiEscapes(String(source ?? ""));
  if (!rawSource.trim()) return fallbackLines("Mermaid 源码为空", rawSource, width);
  try {
    const mod = await loadLovelyMermaid();
    const art = mod.render(rawSource);
    if (!art) return fallbackLines("图形输出为空", rawSource, width);
    const plain = Array.isArray(art.plain) ? art.plain : [];
    if (plain.length === 0) return fallbackLines("图形输出为空", rawSource, width);
    if (art.width > width) {
      return fallbackLines(`图形宽度 ${art.width} 超出可用宽度 ${width}`, rawSource, width);
    }
    const lines = mod.toAnsi(art, MERMAID_ANSI_THEME);
    if (!Array.isArray(lines) || lines.length === 0) return fallbackLines("ANSI 输出为空", rawSource, width);
    return lines;
  } catch (error) {
    return fallbackLines(error instanceof Error ? error.message : String(error), rawSource, width);
  }
}

export interface MermaidMarkdownSegment {
  kind: "markdown" | "mermaid";
  text: string;
}

export function splitMermaidFences(source: string): MermaidMarkdownSegment[] {
  const normalized = String(source ?? "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const segments: MermaidMarkdownSegment[] = [];
  let markdown: string[] = [];
  const flushMarkdown = (): void => {
    if (markdown.length === 0) return;
    segments.push({ kind: "markdown", text: markdown.join("\n") });
    markdown = [];
  };
  let index = 0;
  while (index < lines.length) {
    const open = /^ {0,3}(`{3,}|~{3,})[ \t]*mermaid(?:[ \t].*)?$/i.exec(lines[index]);
    if (!open) {
      markdown.push(lines[index]);
      index += 1;
      continue;
    }
    const fenceChar = open[1][0];
    const minFence = open[1].length;
    const body: string[] = [];
    let scan = index + 1;
    let closed = false;
    while (scan < lines.length) {
      const closePattern = fenceChar === "`" ? /^ {0,3}(`{3,})[ \t]*$/ : /^ {0,3}(~{3,})[ \t]*$/;
      const closeMatch = closePattern.exec(lines[scan]);
      if (closeMatch && closeMatch[1].length >= minFence) {
        closed = true;
        break;
      }
      body.push(lines[scan]);
      scan += 1;
    }
    flushMarkdown();
    segments.push({ kind: "mermaid", text: body.join("\n") });
    index = closed ? scan + 1 : scan;
  }
  flushMarkdown();
  if (segments.length === 0) segments.push({ kind: "markdown", text: normalized });
  return segments;
}

export function hasMermaidFence(source: string): boolean {
  return splitMermaidFences(source).some(segment => segment.kind === "mermaid");
}

export async function renderMarkdownPreviewLines(source: string, maxWidth: number): Promise<string[]> {
  const numericWidth = Number.isFinite(maxWidth) ? Math.floor(maxWidth) : 1;
  const width = Math.max(1, numericWidth);
  const segments = splitMermaidFences(stripAnsiEscapes(String(source ?? "")));
  const out: string[] = [];
  for (const segment of segments) {
    if (segment.kind === "markdown") {
      const trimmed = segment.text.replace(/^\n+|\n+$/g, "");
      if (!trimmed.trim()) continue;
      out.push(...wrapDisplayLines(markdownToPlainLines(trimmed), width));
    } else {
      out.push(...await renderMermaidToTerminalLines(segment.text, width));
    }
    if (out.length > 0 && out[out.length - 1] !== "") out.push("");
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.length > 0 ? out : [""];
}
