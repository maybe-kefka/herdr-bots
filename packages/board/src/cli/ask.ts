import type { Command } from "commander";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { readTask } from "@herdr-bots/collab/storage";
import { isCommandItem } from "@herdr-bots/collab/assets";
import { createBoardItem, createTaskAskEntry } from "@herdr-bots/collab/asks";
import { taskActorFromEnv } from "@herdr-bots/collab/task-service";
import { taskStoreHomeFromEnv } from "@herdr-bots/collab/task-workers";
import {
  isTaskId, parseFieldSpec, parseSpecFields, validateFields, type BoardField, type BoardItem, type TaskRecord,
} from "@herdr-bots/protocol";
import { boardBridge, type BoardBridge } from "../client/board-client.js";
import { taskResponse } from "@herdr-bots/protocol/responses";
import { commandRequest, commandTaskId, connectCommandBoard } from "../client/command-board.js";
import { tokenUrlFor } from "../client/discovery.js";
import { offlineTaskId } from "./task-binding.js";
import { taskActorInputFromEnv } from "../workspace/agent-env.js";
import { parseJsonc, resolveBotsPaths } from "@herdr-bots/bots/workspace";
import { addWorkspaceOption, workspaceHomeOpts } from "./workspace.js";

interface AskSpec {
  title?: string;
  summary?: string;
  scope?: string | null;
  replyTo?: string | null;
  fields?: BoardField[];
  files?: string[];
  artifacts?: string[];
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
  const allowed = new Set(["title", "summary", "scope", "replyTo", "fields", "files", "artifacts"]);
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
  if (record.artifacts !== undefined && (!Array.isArray(record.artifacts) || record.artifacts.some(item => typeof item !== "string"))) {
    throw new Error('Invalid --spec: "artifacts" must be a list of artifact ids');
  }
  return {
    spec: {
      title: record.title as string | undefined,
      summary: record.summary as string | undefined,
      scope: record.scope as string | undefined,
      replyTo: record.replyTo as string | undefined,
      fields: parseSpecFields(record.fields),
      files: (record.files as string[] | undefined)?.map(file => resolve(baseDir, file)),
      artifacts: record.artifacts as string[] | undefined,
    },
  };
}

export function registerAskCommand(program: Command, bridge: BoardBridge = boardBridge): void {
  addWorkspaceOption(program
    .command("ask")
    .description("Create a question or form and print its URL when the board is running"))
    .option("--no-board", "Skip board discovery and connection")
    .option("--title <text>", "Question title (required unless supplied by --spec)")
    .option("--summary <text>", "Background or acceptance summary")
    .option("--scope <slug>", "Task scope label")
    .option("--reply-to <terminal>", "Terminal that receives [BOARD_REPLY] (default: $HC_TERMINAL_ID)")
    .option("--field <spec>", "Repeatable name:type:label[:options][:required][:default=value]. Types: text | textarea | select | multiselect | boolean. Separate choices with commas.",
      (value: string, list: string[]) => [...list, value], [] as string[])
    .addHelpText("after", `
Field types: text | textarea | select | multiselect | boolean
Examples:
  board ask --title "Release channel" --field "channel:select:Channel:stable,beta:required"
  board ask --title "Release checks" --field "checks:multiselect:Checks:lint,tests,build:required"`)
    .option("--spec <file-or-json>", "Full JSON form definition (file path or inline JSON object)")
    .option("--file <path>", "Read-only reference file attached to the card (repeatable)",
      (value: string, list: string[]) => [...list, value], [] as string[])
    .option("--artifact <id>", "Link a workspace artifact to the card (repeatable)",
      (value: string, list: string[]) => [...list, value], [] as string[])
    .option("--task-id <id>", "Override the task from board task use or the per-task Owner or Worker binding")
    .option("--no-task", "Ask independently of the resident Owner's selection for this invocation")
    .option("--json", "Output JSON", false)
    .action(async (opts: Record<string, unknown> & { home?: string; global?: boolean; board?: boolean }) => {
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
      const artifactIds = [
        ...(loaded.spec.artifacts ?? []),
        ...((opts.artifact as string[] | undefined) ?? []),
      ];

      const paths = resolveBotsPaths(workspaceHomeOpts(opts));
      const explicit = typeof opts.taskId === "string" ? opts.taskId.trim() : undefined;
      const taskHome = opts.home || opts.global ? paths.home : taskStoreHomeFromEnv(process.env) ?? paths.home;
      const { enabled, info: boardInfo } = await connectCommandBoard({
        home: paths.home, boardEnabled: opts.board, bridge,
        storeHome: (explicit ?? process.env.BOTS_TASK_ID) ? taskHome : paths.home,
      });
      const standalone = opts.task === false;
      if (standalone && explicit !== undefined) throw new Error("Choose either --no-task or --task-id.");
      const mode = standalone ? "standalone" : "command";
      const taskId = explicit ?? (boardInfo
        ? await commandTaskId(bridge, boardInfo, {
          actor: taskActorInputFromEnv(process.env),
          binding: process.env.BOTS_TASK_ID?.trim(),
          mode,
        })
        : offlineTaskId(taskHome, process.env, mode));
      if (standalone && taskId) throw new Error("--no-task cannot override a per-task Owner or Worker binding.");
      if (taskId !== undefined && !isTaskId(taskId)) throw new Error(`Invalid task id "${taskId}"`);
      const home = taskId ? taskHome : paths.home;
      const input = { title, summary, scope, replyTo, fields, files, artifacts: artifactIds };
      let item: BoardItem;
      let task: TaskRecord | undefined;
      if (boardInfo) {
        const data = await commandRequest(bridge, boardInfo, {
          method: "POST", label: "ask",
          path: taskId ? `/api/tasks/${encodeURIComponent(taskId)}/asks` : "/api/items",
          body: taskId ? { ...input, actor: taskActorInputFromEnv(process.env) } : {
            ...input, home, bot: process.env.BOTS_CURRENT_BOT, team: process.env.BOTS_CURRENT_TEAM,
            role: process.env.BOTS_CURRENT_ROLE, runId: process.env.BOTS_TEAM_RUN_ID,
          },
        });
        if (!isCommandItem(data.item) || data.item.taskId !== taskId) {
          throw new Error("Invalid Board response. Verify the Ask before retrying.");
        }
        item = data.item;
        if (taskId) task = taskResponse(data.task, taskId);
      } else if (taskId) {
        const actor = taskActorFromEnv(readTask(home, taskId), taskActorInputFromEnv(process.env));
        ({ item, task } = createTaskAskEntry(
          { home, env: process.env, source: "cli" },
          { ...input, taskId, actor },
        ));
      } else {
        item = createBoardItem({ ...input, home, cwd, env: process.env });
      }
      const boardRunning = Boolean(boardInfo);
      const url = boardInfo ? tokenUrlFor(boardInfo, item.id) : null;
      const offline = `Use "board inbox reply ${item.id}" to answer locally and deliver [BOARD_REPLY].`;
      const guidance = url
        ? "Send the item URL above directly to the user, then wait for the [BOARD_REPLY] message after they submit the form."
        : enabled ? `${offline} To open the Web UI, run "board".` : offline;
      const payload = {
        id: item.id,
        url,
        boardRunning,
        artifacts: item.artifacts ?? [],
        replyTo: item.replyTo,
        nextStep: guidance,
        guidance,
        home: item.home,
        ...(taskId ? { taskId, task } : {}),
        item,
      };
      if (opts.json) {
        console.log(JSON.stringify(payload, null, 2));
        return;
      }
      console.log(`Created board item: ${item.id}`);
      console.log(`title: ${item.title}`);
      console.log(`url: ${url ?? (enabled ? "(board not running; start it with: board)" : "(board disabled)")}`);
      console.log(`boardRunning: ${boardRunning}`);
      console.log(`artifacts: ${(item.artifacts ?? []).join(", ") || "-"}`);
      console.log(`replyTo: ${item.replyTo ?? "-"}`);
      console.log(`home: ${item.home}`);
      if (taskId) console.log(`taskId: ${taskId}`);
      console.log(`Next step: ${guidance}`);
    });
}
