import type { Command } from "commander";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  createBoardItem, discoverBoard, parseFieldSpec, parseSpecFields, tokenUrlFor, validateFields,
  type BoardField, type BoardItem,
} from "../core/board.js";
import { resolveBoardSettings } from "../core/board-config.js";
import { registerBoardWorkspace } from "../core/board-service.js";
import { parseJsonc } from "../core/jsonc.js";
import { resolveBotsPaths } from "../core/paths.js";
import { addWorkspaceOption, workspaceHomeOpts } from "./shared.js";

interface AskSpec {
  title?: string;
  summary?: string;
  scope?: string | null;
  replyTo?: string | null;
  fields?: BoardField[];
  files?: string[];
}

function readSpec(raw: string, cwd: string): { spec: AskSpec } {
  const trimmed = raw.trim();
  let text: string;
  let baseDir = cwd;
  if (trimmed.startsWith("{")) {
    text = trimmed;
  } else {
    const file = resolve(cwd, trimmed);
    if (!existsSync(file)) throw new Error(`--spec file not found: ${trimmed}`);
    text = readFileSync(file, "utf8");
    baseDir = dirname(file);
  }
  let parsed: unknown;
  try {
    parsed = parseJsonc<unknown>(text, "ask spec");
  } catch (error) {
    throw new Error(`Invalid --spec: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid --spec: expected a JSON object");
  }
  const record = parsed as Record<string, unknown>;
  const allowed = new Set(["title", "summary", "scope", "replyTo", "fields", "files"]);
  const extra = Object.keys(record).find(key => !allowed.has(key));
  if (extra) throw new Error(`Invalid --spec: unknown property "${extra}"`);
  for (const key of ["title", "summary", "scope", "replyTo"] as const) {
    if (record[key] !== undefined && typeof record[key] !== "string") {
      throw new Error(`Invalid --spec: "${key}" must be a string`);
    }
  }
  if (record.files !== undefined && (!Array.isArray(record.files) || record.files.some(item => typeof item !== "string"))) {
    throw new Error('Invalid --spec: "files" must be a list of file paths');
  }
  return {
    spec: {
      title: record.title as string | undefined,
      summary: record.summary as string | undefined,
      scope: record.scope as string | undefined,
      replyTo: record.replyTo as string | undefined,
      fields: parseSpecFields(record.fields),
      files: (record.files as string[] | undefined)?.map(file => resolve(baseDir, file)),
    },
  };
}

export function registerAskCommand(program: Command): void {
  addWorkspaceOption(program
    .command("ask")
    .description("Create a structured question or form item on the board and print its direct URL"))
    .option("--title <text>", "Question title (required unless supplied by --spec)")
    .option("--summary <text>", "Background or acceptance summary")
    .option("--scope <slug>", "Task scope label")
    .option("--reply-to <terminal>", "Terminal that receives [BOARD_REPLY] (default: $HC_TERMINAL_ID)")
    .option("--field <spec>", "Field definition name:type:label[:options][:required][:default=value] (repeatable)",
      (value: string, list: string[]) => [...list, value], [] as string[])
    .option("--spec <file-or-json>", "Full JSON form definition (file path or inline JSON object)")
    .option("--file <path>", "Read-only reference file attached to the card (repeatable)",
      (value: string, list: string[]) => [...list, value], [] as string[])
    .option("--json", "Output JSON", false)
    .action(async (opts: Record<string, unknown>) => {
      const cwd = process.cwd();
      const specRaw = typeof opts.spec === "string" ? opts.spec : null;
      const loaded = specRaw ? readSpec(specRaw, cwd) : { spec: {} as AskSpec };
      const fields: BoardField[] = [...(loaded.spec.fields ?? [])];
      const seen = new Set(fields.map(field => field.name));
      for (const fieldSpec of (opts.field as string[] | undefined) ?? []) {
        const field = parseFieldSpec(fieldSpec);
        if (seen.has(field.name)) throw new Error(`Duplicate board field "${field.name}"`);
        seen.add(field.name);
        fields.push(field);
      }
      validateFields(fields);
      const title = (typeof opts.title === "string" && opts.title.trim()) || loaded.spec.title?.trim() || "";
      if (!title) throw new Error("Missing --title (or title in --spec).");
      const summary = typeof opts.summary === "string" ? opts.summary : (loaded.spec.summary ?? "");
      const scope = typeof opts.scope === "string" ? opts.scope : (loaded.spec.scope ?? null);
      const replyTo = (typeof opts.replyTo === "string" ? opts.replyTo : null)
        ?? loaded.spec.replyTo
        ?? process.env.HC_TERMINAL_ID
        ?? null;
      const cliFiles = ((opts.file as string[] | undefined) ?? []).map(file => resolve(cwd, file));
      const files = [...(loaded.spec.files ?? []), ...cliFiles];

      const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
      const home = paths.home;
      const item: BoardItem = createBoardItem({
        home,
        title,
        summary,
        scope,
        replyTo,
        fields,
        files,
        cwd,
        env: process.env,
      });

      const boardSettings = resolveBoardSettings({ home, env: process.env });
      const discovery = await discoverBoard(home, {
        env: process.env,
        host: boardSettings.host,
        port: boardSettings.port,
        publicUrl: boardSettings.publicUrl,
      });
      const boardRunning = Boolean(discovery.running && discovery.info);
      if (boardRunning && discovery.info) {
        await registerBoardWorkspace(discovery.info, home);
      }
      const url = boardRunning && discovery.info ? tokenUrlFor(discovery.info, item.id) : null;
      const guidance = url
        ? "Send the item URL above directly to the user, then wait for the [BOARD_REPLY] message after they submit the form."
        : "The board is not running. Start it with \"bots board\" (or \"bots board --bg\"), then send the item URL to the user and wait for [BOARD_REPLY].";
      const payload = {
        id: item.id,
        url,
        boardRunning,
        replyTo: item.replyTo,
        nextStep: guidance,
        guidance,
        home,
        item,
      };
      if (opts.json) {
        console.log(JSON.stringify(payload, null, 2));
        return;
      }
      console.log(`Created board item: ${item.id}`);
      console.log(`title: ${item.title}`);
      console.log(`url: ${url ?? "(board not running; start it with: bots board)"}`);
      console.log(`boardRunning: ${boardRunning}`);
      console.log(`replyTo: ${item.replyTo ?? "-"}`);
      console.log(`home: ${home}`);
      console.log(`Next step: ${guidance}`);
    });
}
