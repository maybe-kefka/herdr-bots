import type { Command } from "commander";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  createBoardItem, createTaskAskEntry, currentTaskOwner, isRecord, isTaskId, parseFieldSpec, parseSpecFields,
  postBoardJson, readTask, readTaskOrNull, taskActorFromEnv, taskStoreHomeFromEnv, tokenUrlFor, validateFields,
  type BoardField, type BoardItem, type BoardServerInfo, type TaskRecord,
} from "../board/store/index.js";
import { discoverWorkspaceBoard, registerBoardWorkspace } from "../board/lifecycle/index.js";
import { parseJsonc } from "../workspace/jsonc.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { addWorkspaceOption, workspaceHomeOpts } from "../workspace/cli-helpers.js";

interface AskSpec {
  title?: string;
  summary?: string;
  scope?: string | null;
  replyTo?: string | null;
  fields?: BoardField[];
  files?: string[];
  artifacts?: string[];
}

function isAgentEnv(env: NodeJS.ProcessEnv): boolean {
  return Boolean(
    env.BOTS_CURRENT_BOT || env.BOTS_CURRENT_TEAM || env.BOTS_CURRENT_ROLE ||
    env.BOTS_TASK_ID || env.BOTS_TEAM_RUN_ID,
  );
}

function inheritedAskTaskId(home: string): string | undefined {
  const taskId = process.env.BOTS_TASK_ID?.trim();
  const terminalId = process.env.HC_TERMINAL_ID?.trim();
  if (!taskId || !terminalId) return taskId;
  // A resident terminal keeps its first task's environment across assignments.
  const task = readTaskOrNull(home, taskId);
  const owner = task && currentTaskOwner(task);
  if (owner?.session === "resident" && owner.terminalId === terminalId) return undefined;
  return taskId;
}

function actorPayload(): Record<string, unknown> {
  const agent = isAgentEnv(process.env);
  return {
    hcTerminalId: process.env.HC_TERMINAL_ID ?? null,
    ...(agent ? { agent: true } : { human: true }),
  };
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
    .option("--artifact <id>", "Link a workspace artifact to the card (repeatable)",
      (value: string, list: string[]) => [...list, value], [] as string[])
    .option("--task-id <id>", "Bind this ask to a task (required for resident owners, automatic for per-task owners and bound workers)")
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
      const artifactIds = [
        ...(loaded.spec.artifacts ?? []),
        ...((opts.artifact as string[] | undefined) ?? []),
      ];

      const paths = resolveBotsPaths(workspaceHomeOpts(opts as { home?: string; global?: boolean }));
      const taskHome = taskStoreHomeFromEnv(process.env) ?? paths.home;
      const taskId = typeof opts.taskId === "string" ? opts.taskId.trim() : inheritedAskTaskId(taskHome);
      if (taskId !== undefined && !isTaskId(taskId)) throw new Error(`Invalid task id "${taskId}"`);
      const home = taskId && !opts.home && !opts.global ? taskHome : paths.home;
      const discovery = await discoverWorkspaceBoard(home);
      const boardInfo = discovery.running && discovery.info ? discovery.info : null;
      let item: BoardItem;
      let task: TaskRecord | undefined;
      if (taskId) {
        let opened: { item: BoardItem; task: TaskRecord };
        if (boardInfo) {
          opened = await createTaskAskViaBoard(boardInfo, {
            taskId, title, summary, scope, replyTo, fields, files, artifacts: artifactIds,
          });
        } else {
          const existing = readTask(home, taskId);
          const actor = taskActorFromEnv(existing, { env: process.env, human: !isAgentEnv(process.env) });
          opened = createTaskAskEntry({ home, env: process.env, source: "cli" }, {
            taskId, title, summary, scope, replyTo, fields, files, artifacts: artifactIds, actor,
          });
        }
        item = opened.item;
        task = opened.task;
      } else {
        item = createBoardItem({
          home,
          title,
          summary,
          scope,
          replyTo,
          fields,
          files,
          ...(artifactIds.length ? { artifacts: artifactIds } : {}),
          cwd,
          env: process.env,
        });
        if (boardInfo) await registerBoardWorkspace(boardInfo, home);
      }
      const boardRunning = Boolean(boardInfo);
      const url = boardInfo ? tokenUrlFor(boardInfo, item.id) : null;
      const guidance = url
        ? "Send the item URL above directly to the user, then wait for the [BOARD_REPLY] message after they submit the form."
        : "The board is not running. Start it with \"bots board\" (or \"bots board --bg\"), then send the item URL to the user and wait for [BOARD_REPLY].";
      const payload = {
        id: item.id,
        url,
        boardRunning,
        artifacts: item.artifacts ?? [],
        replyTo: item.replyTo,
        nextStep: guidance,
        guidance,
        home,
        ...(taskId ? { taskId, task } : {}),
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
      console.log(`artifacts: ${(item.artifacts ?? []).join(", ") || "-"}`);
      console.log(`replyTo: ${item.replyTo ?? "-"}`);
      console.log(`home: ${home}`);
      if (taskId) console.log(`taskId: ${taskId}`);
      console.log(`Next step: ${guidance}`);
    });
}

async function createTaskAskViaBoard(
  info: BoardServerInfo,
  input: {
    taskId: string; title: string; summary: string; scope: string | null; replyTo: string | null;
    fields: BoardField[]; files: string[]; artifacts: string[];
  },
): Promise<{ item: BoardItem; task: TaskRecord }> {
  const result = await postBoardJson(info, "POST", `/api/tasks/${encodeURIComponent(input.taskId)}/asks`, {
    title: input.title,
    summary: input.summary,
    scope: input.scope,
    replyTo: input.replyTo,
    fields: input.fields,
    files: input.files,
    ...(input.artifacts.length ? { artifacts: input.artifacts } : {}),
    actor: actorPayload(),
  }, 60000);
  if (!result.ok) {
    const message = isRecord(result.data) && typeof result.data.error === "string"
      ? result.data.error
      : result.error || `task ask failed (${result.status})`;
    throw new Error(message);
  }
  if (!isRecord(result.data) || !isRecord(result.data.item) || !isRecord(result.data.task)) {
    throw new Error("task ask failed: invalid board response");
  }
  const item = result.data.item as unknown as BoardItem;
  const task = result.data.task as unknown as TaskRecord;
  if (typeof item.id !== "string" || !item.id) throw new Error("task ask failed: missing item id");
  return { item, task };
}
