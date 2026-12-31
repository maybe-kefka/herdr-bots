import type { Command } from "commander";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  answerBoardItemEntry, formatAnswerValue, listBoardItems, readBoardItem,
} from "@herdr-bots/collab/asks";
import { tryDeliverBoardItem } from "@herdr-bots/collab/delivery";
import { runtimeEntries } from "../config/runtime-entries.js";
import { answersFromPairs, isRecord, type BoardItem } from "@herdr-bots/protocol";
import { boardBridge, type BoardBridge } from "../client/board-client.js";
import { isCommandItem } from "@herdr-bots/collab/assets";
import { commandRequest, connectCommandBoard } from "../client/command-board.js";
import { resolveBotsPaths } from "@herdr-bots/bots/workspace";
import { addWorkspaceOption, workspaceHomeOpts } from "./workspace.js";

function printItemSummary(item: BoardItem): void {
  console.log(`${item.id}  ${item.status}/${item.delivery?.status ?? "pending"}  ${item.scope ?? "-"}  ${item.title}`);
}

function printItem(item: BoardItem): void {
  console.log(`id:        ${item.id}`);
  console.log(`title:     ${item.title}`);
  console.log(`status:    ${item.status}`);
  console.log(`delivery:  ${item.delivery?.status ?? "pending"}${item.delivery?.target ? ` -> ${item.delivery.target}` : ""}${item.delivery?.error ? ` (${item.delivery.error})` : ""}`);
  console.log(`scope:     ${item.scope ?? "-"}`);
  console.log(`replyTo:   ${item.replyTo ?? "-"}`);
  console.log(`home:      ${item.home}`);
  console.log(`createdAt: ${item.createdAt}`);
  if (item.summary) console.log(`summary:   ${item.summary}`);
  if (item.fields.length) {
    console.log("fields:");
    for (const field of item.fields) {
      const options = field.options?.length ? ` [${field.options.join(", ")}]` : "";
      const required = field.required ? " *" : "";
      const defaultValue = field.defaultValue !== undefined ? ` default=${formatAnswerValue(field.defaultValue)}` : "";
      console.log(`  - ${field.name}: ${field.type} "${field.label}"${options}${required}${defaultValue}`);
    }
  }
  if (item.files.length) {
    console.log("files:");
    for (const file of item.files) console.log(`  - ${file}`);
  }
  if (item.answers) {
    console.log("answers:");
    for (const field of item.fields) {
      if (Object.hasOwn(item.answers, field.name)) {
        console.log(`  ${field.name}: ${formatAnswerValue(item.answers[field.name])}`);
      }
    }
  }
}

function parseAnswersJson(raw: string, cwd: string): unknown {
  const trimmed = raw.trim();
  let text = trimmed;
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    const file = resolve(cwd, trimmed);
    if (existsSync(file)) text = readFileSync(file, "utf8");
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid --answers-json: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function registerInboxCommand(program: Command, bridge: BoardBridge = boardBridge): void {
  const inbox = program.command("inbox").description("Open the interactive board TUI or list, inspect and answer board items from the CLI");
  addWorkspaceOption(inbox).option("--no-board", "Skip board discovery and connection");
  inbox.action(async (opts: { home?: string; global?: boolean; board?: boolean }) => {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      process.stderr.write('board inbox: interactive mode requires a TTY; use "board inbox ls", "board inbox show <id>" or "board inbox reply <id>".\n');
      process.exitCode = 1;
      return;
    }
    const paths = resolveBotsPaths(workspaceHomeOpts(opts));
    const home = paths.home;
    const [{ createOnlineBoardTuiSource, createOfflineBoardTuiSource }, { runBoardTui }] = await Promise.all([
      import("../tui/data.js"),
      import("../tui/index.js"),
    ]);
    const { info } = await connectCommandBoard({ home, boardEnabled: opts.board, bridge });
    const source = info ? createOnlineBoardTuiSource(info, { home }) : createOfflineBoardTuiSource(home);
    const treeRoot = typeof process.env.HC_TERMINAL_ID === "string" && process.env.HC_TERMINAL_ID.trim()
      ? process.env.HC_TERMINAL_ID.trim()
      : null;
    const code = await runBoardTui({
      source,
      home,
      treeRoot,
      appLabel: "herdr-bots inbox",
      initialScope: source.kind === "online" && treeRoot ? "tree" : "workspace",
      stdout: process.stdout,
    });
    if (code !== 0) process.exitCode = code;
  });

  async function openInbox(opts: { home?: string; global?: boolean }) {
    const { home } = resolveBotsPaths(workspaceHomeOpts(opts));
    const { info } = await connectCommandBoard({ home, boardEnabled: inbox.opts().board, bridge });

    async function list(id?: string): Promise<BoardItem[]> {
      if (!info) return listBoardItems(home);
      const query = new URLSearchParams({ home });
      if (id !== undefined) query.set("id", id);
      const data = await commandRequest(bridge, info, { method: "GET", path: `/api/items?${query}`, label: "inbox" });
      if (!Array.isArray(data.items) || !data.items.every(isCommandItem)) throw new Error("Invalid Board inbox response");
      return data.items;
    }

    async function read(id: string) {
      if (!info) return readBoardItem(home, id);
      const item = (await list(id)).find(entry => entry.id === id);
      if (!item) throw new Error(`Board item not found: ${id}`);
      return item;
    }

    async function reply(id: string, answers: unknown, noSend: boolean) {
      if (!info) {
        const { item } = answerBoardItemEntry(home, id, answers, { noSend });
        return noSend ? item : tryDeliverBoardItem(home, id, { entry: runtimeEntries().boardEntry });
      }
      const data = await commandRequest(bridge, info, {
        method: "POST", path: "/api/items/submit", label: "inbox reply", body: { home, id, answers, noSend },
      });
      if (!isCommandItem(data.item) || data.item.id !== id || data.item.status !== "answered") {
        throw new Error("Invalid Board response. Verify the answer before retrying.");
      }
      // The Board starts delivery after submit. Refresh its receipt without resubmitting
      // the answer, and retain the confirmed save if notification is unavailable.
      const snapshot = await bridge.request(info, "POST", "/api/items/notify", { home, id });
      const latest = snapshot.ok && isRecord(snapshot.data) ? snapshot.data.item : null;
      return isCommandItem(latest) && latest.id === id && latest.status === "answered" ? latest : data.item;
    }
    return { list, read, reply };
  }

  addWorkspaceOption(inbox.command("ls")
    .description("List board items")
    .option("--status <status>", "Filter by item status: open, answered or all", "all")
    .option("--json", "Output JSON", false))
    .action(async (opts: Record<string, unknown>) => {
      const status = String(opts.status ?? "all");
      if (!["open", "answered", "all"].includes(status)) {
        throw new Error(`Invalid --status "${status}": use open, answered or all.`);
      }
      const store = await openInbox(opts);
      let items = await store.list();
      if (status !== "all") items = items.filter(item => item.status === status);
      if (opts.json) {
        console.log(JSON.stringify(items, null, 2));
        return;
      }
      if (items.length === 0) {
        console.log("No board items.");
        return;
      }
      for (const item of items) printItemSummary(item);
    });

  addWorkspaceOption(inbox.command("show <id>")
    .description("Show one board item")
    .option("--json", "Output JSON", false))
    .action(async (id: string, opts: Record<string, unknown>) => {
      const store = await openInbox(opts);
      const item = await store.read(id);
      if (opts.json) {
        console.log(JSON.stringify(item, null, 2));
        return;
      }
      printItem(item);
    });

  addWorkspaceOption(inbox.command("reply <id>")
    .description("Save answers and deliver [BOARD_REPLY] to the card's reply terminal")
    .option("--answer <pair>", "Answer as field=value (repeatable)",
      (value: string, list: string[]) => [...list, value], [] as string[])
    .option("--answers-json <json>", "Complete answers as a JSON object (inline JSON or a file path)")
    .option("--no-send", "Save answers without sending [BOARD_REPLY]")
    .option("--json", "Output JSON", false))
    .action(async (id: string, opts: Record<string, unknown>) => {
      const store = await openInbox(opts);
      const pairs = (opts.answer as string[] | undefined) ?? [];
      const answersJson = typeof opts.answersJson === "string" ? opts.answersJson : null;
      if (answersJson && pairs.length) throw new Error("Choose either --answer or --answers-json.");
      if (!answersJson && !pairs.length) throw new Error("Provide --answer field=value or --answers-json <json>.");
      const answers = answersJson ? parseAnswersJson(answersJson, process.cwd()) : answersFromPairs((await store.read(id)).fields, pairs);
      const saved = await store.reply(id, answers, opts.send === false);
      if (opts.json) {
        console.log(JSON.stringify(saved, null, 2));
        return;
      }
      printItem(saved);
      if (saved.delivery.status === "delivering") {
        console.log(`Delivery queued${saved.delivery.id ? ` (${saved.delivery.id})` : ""}.`);
      }
    });
}
