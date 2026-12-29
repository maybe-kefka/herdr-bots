/// <reference path="../../../runtime/types/tool.d.ts" />
import { randomUUID } from "node:crypto";
import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { storeOperation, writeStore } from "../memvid-writer.mjs";
import { memoryFile } from "../memory-stores.mjs";

async function withWriterLock(home, apply) {
  const path = memoryFile(home, "curator.lock");
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  let fd;
  try {
    fd = openSync(path, "wx", 0o600);
  } catch (error) {
    if (error.code === "EEXIST") throw new Error("curator.lock exists. Check the owner before retrying.");
    throw error;
  }
  try {
    writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
    return await apply();
  } finally {
    const owner = fstatSync(fd);
    closeSync(fd);
    const current = lstatSync(path, { throwIfNoEntry: false });
    if (current?.ino === owner.ino && current.dev === owner.dev) unlinkSync(path);
  }
}

function validateWatermark(home, next) {
  const path = memoryFile(home, "watermark.json");
  if (next.version !== 1 || !Number.isFinite(Date.parse(next.lastRunAt)) ||
      ![next.scratchDocs, next.sessions, next.tasks].every(value => value && typeof value === "object" && !Array.isArray(value))) {
    throw new Error("Expected the complete v1 nextWatermark from harvest-records.");
  }
  if (existsSync(path)) {
    const saved = JSON.parse(readFileSync(path, "utf8"));
    if (!(Date.parse(next.lastRunAt) > Date.parse(saved.lastRunAt))) throw new Error("Stale harvest watermark. Harvest again.");
  }
}

function commitWatermark(home, next) {
  const path = memoryFile(home, "watermark.json");
  const temp = memoryFile(home, `watermark-${randomUUID()}.tmp`);
  writeFileSync(temp, JSON.stringify(next) + "\n", { flag: "wx", mode: 0o600 });
  try {
    renameSync(temp, path);
  } catch (error) {
    unlinkSync(temp);
    throw error;
  }
}

const backupLimit = 20;
const BACKUP_SUBJECT_CHARS = 130;
const backupName = /^\d{4}-\d\d-\d\dT[\d.-]+Z-[\w.-]+-[\da-f-]{36}-(AGENTS|memory)\.local\.md$/;

function backupSource(home, path) {
  const parts = path.split("/");
  const [root, group, name, roles, role] = parts;
  const file = parts.at(-1);
  const bot = group === "bots" || group === "bots.local";
  const team = group === "teams" || group === "teams.local";
  const validSubject = (parts.length === 4 && (bot || team || group === "repos")) ||
    (parts.length === 6 && team && roles === "roles" && role);
  if (root !== ".herdr-bots" || !name || !validSubject ||
      !(file === "AGENTS.local.md" || (bot && file === "memory.local.md"))) throw new Error("Invalid local memory path.");

  let source = home;
  for (const [index, part] of parts.entries()) {
    if (!part || part === "." || part === ".." || /[\\:\0]/.test(part)) throw new Error("Unsafe local memory path.");
    source = join(source, part);
    const stat = lstatSync(source);
    if (index === parts.length - 1 ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory()) {
      throw new Error("Unsafe local memory path.");
    }
  }
  return source;
}

function backupOperation(home, { path }) {
  backupSource(home, path);
  const parts = path.split("/");
  const file = parts.at(-1);
  const subject = parts.slice(1, -1).join("-").replace(/[^\w.-]/g, "_").slice(0, BACKUP_SUBJECT_CHARS);
  const time = new Date().toISOString().replaceAll(":", "-");
  const nameOnDisk = `${time}-${subject}-${randomUUID()}-${file}`;
  const destination = memoryFile(home, "backups", nameOnDisk);
  return { action: "backup", path, nameOnDisk, destination, backup: ".herdr-bots/runtime/memory/backups/" + nameOnDisk };
}

function backupLocal(home, { action, path, nameOnDisk, backup }) {
  // Earlier operations can take seconds. Check the path again and read only the inspected file handle.
  const source = backupSource(home, path);
  const fd = openSync(source, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error("Unsafe local memory file.");
    const destination = memoryFile(home, "backups", nameOnDisk);
    mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
    writeFileSync(destination, readFileSync(fd), { flag: "wx", mode: 0o600 });
  } finally {
    closeSync(fd);
  }
  return { action, path, backup };
}

function pruneBackups(home, plan) {
  const backups = plan.filter(item => item.action === "backup");
  if (!backups.length) return;
  const current = new Set(backups.map(item => item.destination));
  const old = readdirSync(dirname(backups[0].destination)).filter(name => backupName.test(name))
    .map(name => memoryFile(home, "backups", name)).filter(path => !current.has(path)).sort().reverse();
  for (const path of old.slice(backupLimit - backups.length)) unlinkSync(path);
}

function operations(s) {
  const store = { layer: s.enum(["repo", "bot"]), bot: s.string().optional().describe("Required only for private writes.") };
  const strict = { additionalProperties: false };
  return s.array({ oneOf: [
    s.object({ action: s.enum(["backup"]), path: s.string().describe("Workspace-relative L1 path from audit-l1.") }, strict),
    s.object({ action: s.enum(["verify"]), ...store }, strict),
    s.object({ action: s.enum(["delete"]), ...store, uri: s.string() }, strict),
    s.object({
      action: s.enum(["correct"]), ...store, statement: s.string(), source: s.string(), topics: s.string().optional(),
    }, strict),
    s.object({
      action: s.enum(["put"]), ...store, uri: s.string(), title: s.string(), body: s.string(),
      source: s.string(), scope: s.string(), confidence: s.enum(["high", "medium"]),
      verifiedAt: s.string().describe("Verification date in YYYY-MM-DD format."),
    }, strict),
  ] }).optional([]).describe("Operations to run under one workspace lock, in order.");
}

export default s => ({
  name: "memory-write",
  description: "Apply a curator pass and atomically commit processed harvest progress.",
  mode: "rw",
  inputSchema: s.object({
    operations: operations(s),
    nextWatermark: s.object({}, { additionalProperties: true }).optional().describe("Complete nextWatermark from harvest-records."),
    dryRun: s.boolean().optional(false).describe("Validate only, leaving all files untouched."),
  }, { additionalProperties: false }),

  run({ operations, nextWatermark, dryRun }, ctx) {
    if (ctx.mode !== "rw" || ctx.bot !== "curator" || process.env.BOTS_CURRENT_BOT?.toLowerCase() !== "curator") {
      throw new Error("Only a curator session in rw mode can write memory.");
    }
    if (!operations.length && !nextWatermark) throw new Error("Expected operations or a nextWatermark.");
    const apply = async () => {
      if (nextWatermark) validateWatermark(ctx.home, nextWatermark);
      const plan = operations.map(input => input.action === "backup"
        ? backupOperation(ctx.home, input) : storeOperation(ctx.home, input));
      if (plan.filter(item => item.action === "backup").length > backupLimit) throw new Error(`At most ${backupLimit} backups per batch.`);
      const results = [];
      if (dryRun) return { committed: false, results };
      for (const operation of plan) {
        results.push(operation.action === "backup" ? backupLocal(ctx.home, operation) : await writeStore(ctx.home, operation));
      }
      pruneBackups(ctx.home, plan);
      if (nextWatermark) commitWatermark(ctx.home, nextWatermark);
      return { committed: Boolean(nextWatermark), results };
    };
    return dryRun ? apply() : withWriterLock(ctx.home, apply);
  },
});
