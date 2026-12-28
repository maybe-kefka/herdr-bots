import type { Command } from "commander";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  answerBoardItemEntry, answersFromPairs, formatAnswerValue, listBoardItems, postBoardJson,
  readBoardItem, spawnDetachedDelivery, tryDeliverBoardItem, type BoardItem, type BoardServerInfo,
} from "../board/store/index.js";
import { discoverWorkspaceBoard, registerBoardWorkspace } from "../board/lifecycle/index.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { addWorkspaceOption, workspaceHomeOpts } from "../workspace/cli-helpers.js";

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

export function registerInboxCommand(program: Command): void {
  const inbox = program.command("inbox").description("Open the interactive board TUI or list, inspect and answer board items from the CLI");
  addWorkspaceOption(inbox);
  inbox.action(async (opts: Record<string, unknown>) => {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      process.stderr.write('bots inbox: interactive mode requires a TTY; use "bots inbox ls", "bots inbox show <id>" or "bots inbox reply <id>".\n');
      process.exitCode = 1;
      return;
    }
    const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
    const home = paths.home;
    const [{ resolveBoardTuiSource }, { runBoardTui }] = await Promise.all([
      import("../board/tui/data.js"),
      import("../board/tui/index.js"),
    ]);
    const source = await resolveBoardTuiSource({ home, env: process.env, registerWorkspace: true });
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

  addWorkspaceOption(inbox.command("ls")
    .description("List board items")
    .option("--status <status>", "Filter by item status: open, answered or all", "all")
    .option("--json", "Output JSON", false))
    .action((opts: Record<string, unknown>) => {
      const status = String(opts.status ?? "all");
      if (!["open", "answered", "all"].includes(status)) {
        throw new Error(`Invalid --status "${status}": use open, answered or all.`);
      }
      const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
      let items = listBoardItems(paths.home);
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
    .action((id: string, opts: Record<string, unknown>) => {
      const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
      const item = readBoardItem(paths.home, id);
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
      const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
      const home = paths.home;
      const item = readBoardItem(home, id);
      const pairs = (opts.answer as string[] | undefined) ?? [];
      const answersJson = typeof opts.answersJson === "string" ? opts.answersJson : null;
      if (answersJson && pairs.length) throw new Error("Choose either --answer or --answers-json.");
      if (!answersJson && !pairs.length) throw new Error("Provide --answer field=value or --answers-json <json>.");
      const answers = answersJson ? parseAnswersJson(answersJson, process.cwd()) : answersFromPairs(item.fields, pairs);
      let saved = answerBoardItemEntry(home, id, answers, { noSend: opts.send === false }).item;
      if (opts.send !== false) saved = tryDeliverBoardItem(home, id);
      const needsBoardNotify = Boolean(saved.taskId) || (opts.send !== false && saved.delivery.status === "delivering");
      let boardInfo: BoardServerInfo | null = null;
      if (needsBoardNotify) {
        const discovery = await discoverWorkspaceBoard(home);
        if (discovery.running && discovery.info) {
          boardInfo = discovery.info;
          await registerBoardWorkspace(boardInfo, home);
        }
      }
      if (opts.send !== false && saved.delivery.status === "delivering") {
        if (boardInfo) {
          await postBoardJson(boardInfo, "POST", "/api/items/notify", { home, id: saved.id }, 4000);
        } else {
          spawnDetachedDelivery(home, id);
        }
      } else if (saved.taskId && boardInfo) {
        await postBoardJson(boardInfo, "POST", "/api/items/notify", { home, id: saved.id }, 4000);
      }
      if (opts.json) {
        console.log(JSON.stringify(saved, null, 2));
        return;
      }
      printItem(saved);
      if (saved.delivery.status === "delivering") {
        console.log("Delivery is queued until the reply terminal becomes idle.");
      }
    });
}
