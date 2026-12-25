import type { ResolvedToolsView, ToolIndexEntry } from "./types.js";

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function toolIndexEntries(view: ResolvedToolsView): ToolIndexEntry[] {
  return view.available.map(({ name, mode, description }) => ({ name, mode, description }));
}

export function renderAvailableTools(tools: ToolIndexEntry[]): string {
  if (tools.length === 0) return "";
  const entries = tools.map((tool) =>
    [
      "  <tool>",
      `    <name>${xmlEscape(tool.name)}</name>`,
      `    <mode>${xmlEscape(tool.mode)}</mode>`,
      `    <description>${xmlEscape(tool.description)}</description>`,
      "  </tool>",
    ].join("\n"),
  );
  return [
    "<available_tools>",
    "Run `bots tools show <name>` for the full JSON Schema and `bots tools run <name>` to execute a tool when a task matches its description. Tools marked ro may run in any mode; rw tools require a writable session.",
    ...entries,
    "</available_tools>",
    "",
  ].join("\n");
}
