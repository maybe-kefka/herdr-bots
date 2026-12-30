// TUI ANSI 着色、宽度适配与终端 OSC 序列。
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "./pi-tui.js";
export const ANSI = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  underline: "\x1b[4m",
  reverse: "\x1b[7m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};
export function bold(text: string): string { return `${ANSI.bold}${text}${ANSI.reset}`; }
export function dim(text: string): string { return `${ANSI.dim}${text}${ANSI.reset}`; }
export function underline(text: string): string { return `${ANSI.underline}${text}${ANSI.reset}`; }
export function red(text: string): string { return `${ANSI.red}${text}${ANSI.reset}`; }
export function green(text: string): string { return `${ANSI.green}${text}${ANSI.reset}`; }
export function yellow(text: string): string { return `${ANSI.yellow}${text}${ANSI.reset}`; }
export function cyan(text: string): string { return `${ANSI.cyan}${text}${ANSI.reset}`; }
export function gray(text: string): string { return `${ANSI.gray}${text}${ANSI.reset}`; }
export function fitText(text: string, width: number): string {
  return truncateToWidth(text, Math.max(0, width), "");
}
export function padText(text: string, width: number): string {
  const safeWidth = Math.max(0, width);
  const trimmed = fitText(text, safeWidth);
  const visible = visibleWidth(trimmed);
  return visible >= safeWidth ? trimmed : `${trimmed}${" ".repeat(safeWidth - visible)}`;
}
export function wrapLines(lines: readonly string[], width: number): string[] {
  const safeWidth = Math.max(1, Math.floor(width));
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\r/g, "");
    if (line === "") { out.push(""); continue; }
    if (visibleWidth(line) <= safeWidth) { out.push(line); continue; }
    const wrapped = wrapTextWithAnsi(line, safeWidth);
    out.push(...(wrapped.length ? wrapped : [""]));
  }
  return out.length ? out : [""];
}
export function oscTitleSequence(title: string): string {
  const clean = title.replace(/[\x00-\x1f\x7f]/g, " ").trim() || "bots-board";
  return `\x1b]0;${clean}\x07\x1b]2;${clean}\x07`;
}
export function osc8Link(url: string, label: string): string {
  const cleanUrl = url.replace(/[\x00-\x1f\x7f]/g, "");
  return `\x1b]8;;${cleanUrl}\x1b\\${label}\x1b]8;;\x1b\\`;
}
export function osc52CopySequence(text: string): string {
  return `\x1b]52;c;${Buffer.from(text, "utf8").toString("base64")}\x07`;
}
