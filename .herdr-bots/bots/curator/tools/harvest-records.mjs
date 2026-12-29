/// <reference path="../../../runtime/types/tool.d.ts" />
import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { harvestPi } from "../harvest-pi.mjs";

const RUNTIME = ".herdr-bots/runtime";
const DIGEST_BYTES = 48_000;
const BOARD_TITLE_CHARS = 500;
const BOARD_EVENT_CHARS = 1000;
const GIT_TIMEOUT_MS = 10_000;
const GIT_BUFFER_BYTES = 16 * 1024 * 1024;
const COMMITS_PER_BATCH = 64;

class Digest {
  remaining = DIGEST_BYTES;
  text = "";
  overflow = [];

  defer(source) {
    if (!this.overflow.length && this.remaining > 0) return false;
    this.overflow.push(source);
    return true;
  }

  add(text) {
    const size = Buffer.byteLength(text);
    if (this.remaining < size) return false;
    this.text += text;
    this.remaining -= size;
    return true;
  }

  // A long document can span multiple harvests. Split only between UTF-8 code points.
  excerpt(source, text, offset = 0) {
    const bytes = Buffer.from(text);
    const header = `${source}\n`;
    const space = this.remaining - Buffer.byteLength(header) - 1;
    let end = Math.min(bytes.length, offset + Math.max(space, 0));
    while (end > offset && (bytes[end] & 0xc0) === 0x80) end--;
    if (end > offset) this.add(header + bytes.toString("utf8", offset, end) + "\n");
    if (end === bytes.length) return null;
    this.overflow.push(source);
    return end;
  }
}

function localStat(path, source) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink() || (stat?.isFile() && stat.nlink !== 1)) {
    throw new Error(`Linked harvest source rejected: ${source}`);
  }
  return stat;
}

function localEntry(home, relative) {
  let path = home;
  let stat;
  for (const part of relative.split("/")) {
    path = join(path, part);
    stat = localStat(path, relative);
    if (!stat) return;
  }
  return stat;
}

function filesUnder(home, root, accepts) {
  const files = [];
  function visit(dir) {
    for (const entry of readdirSync(join(home, root, dir), { withFileTypes: true })) {
      const key = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory() && (!dir || root.endsWith("/sessions"))) visit(key);
      if (!entry.isFile() || !accepts.test(key)) continue;
      const source = `${root}/${key}`;
      const path = join(home, source);
      const stat = localStat(path, source);
      if (!stat?.isFile()) continue;
      const { size, mtimeMs } = stat;
      files.push({ path, source, key, stamp: { size, mtimeMs } });
    }
  }
  if (localEntry(home, root)?.isDirectory()) visit("");
  return files.sort((a, b) => b.stamp.mtimeMs - a.stamp.mtimeMs || a.key.localeCompare(b.key));
}

function readWatermark(home) {
  const path = `${RUNTIME}/memory/watermark.json`;
  const saved = localEntry(home, path) ? JSON.parse(readFileSync(join(home, path), "utf8")) : { version: 1 };
  if (saved.version !== 1) throw new Error("Unsupported harvest watermark version");
  return { ...saved, lastRunAt: new Date().toISOString(), scratchDocs: { ...saved.scratchDocs },
    tasks: { ...saved.tasks }, sessions: { ...saved.sessions } };
}

function unchanged(previous, stamp) {
  return previous?.mtimeMs === stamp.mtimeMs && previous.size === stamp.size;
}

function scratch(file, marks, output) {
  const previous = marks[file.source];
  const same = unchanged(previous, file.stamp);
  if (same && previous.excerptOffset === undefined) return;
  if (output.defer(file.source)) return;
  const excerptOffset = output.excerpt(file.source, readFileSync(file.path, "utf8"), same ? previous.excerptOffset : 0);
  marks[file.source] = excerptOffset === null ? file.stamp : { ...file.stamp, excerptOffset };
}

function eventSummary(event) {
  const { id, kind, action, name, outcome, status, itemId, text, message, prompt, error, title } = event;
  return [id, kind, action, name, outcome, status, itemId, error, text ?? message ?? prompt ?? title]
    .filter(Boolean).join(" ").slice(0, BOARD_EVENT_CHARS);
}

function board(file, marks, output) {
  const id = file.key.split("/")[0];
  const previous = marks[id];
  const terminal = previous?.status === "done" || previous?.status === "cancelled";
  if (terminal && previous.mtimeMs === file.stamp.mtimeMs &&
      (previous.size === undefined || previous.size === file.stamp.size)) return;
  if (output.defer(file.source)) return;
  const { title, status, timeline } = JSON.parse(readFileSync(file.path, "utf8"));
  const start = previous?.lastEventId ? timeline.findIndex(event => event.id === previous.lastEventId) + 1 : 0;
  const heading = `${file.source} ${String(title).slice(0, BOARD_TITLE_CHARS)} (${status})\n`;
  if ((start < timeline.length || previous?.status !== status) && !output.add(heading)) {
    output.overflow.push(file.source);
    return;
  }
  for (let index = start; index < timeline.length; index++) {
    const event = timeline[index];
    if (!output.add(eventSummary(event) + "\n")) {
      output.overflow.push(file.source);
      return;
    }
    marks[id] = { status, lastEventId: event.id };
  }
  marks[id] = { ...file.stamp, status, lastEventId: timeline.at(-1)?.id ?? null };
}

function gitHistory(home, marks, output) {
  const gitDir = lstatSync(join(home, ".git"), { throwIfNoEntry: false });
  if (!gitDir || gitDir.isSymbolicLink() || (gitDir.isFile() && gitDir.nlink !== 1)) return;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  const git = (...args) => spawnSync("git", ["--git-dir=.git", ...args], {
    cwd: home, encoding: "utf8", timeout: GIT_TIMEOUT_MS, maxBuffer: GIT_BUFFER_BYTES,
    env: { ...env, GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "", GIT_TERMINAL_PROMPT: "0" },
  });
  const current = git("rev-parse", "--verify", "--quiet", "HEAD").stdout?.trim();
  if (!current || current === marks.lastGitHead || output.defer("git")) return;
  const hash = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
  const ancestor = id => typeof id === "string" && hash.test(id) && git("merge-base", "--is-ancestor", id, current).status === 0;
  const cursor = ancestor(marks.gitPage?.head) ? marks.gitPage : { head: current, skip: 0, offset: 0 };
  const { head } = cursor;
  const base = marks.lastGitHead;
  const range = ancestor(base) ? `${base}..${head}` : head;
  for (let skip = cursor.skip; ; skip += COMMITS_PER_BATCH) {
    const log = git("log", "--format=%x00%H %s", "--stat", "--no-color", "--no-decorate", "--no-notes",
      "--no-ext-diff", "--no-textconv", `--skip=${skip}`, `--max-count=${COMMITS_PER_BATCH}`, range, "--");
    if (log.status !== 0) throw new Error("Unable to read workspace Git history");
    const commits = log.stdout.split("\0").slice(1);
    const offset = output.excerpt("git", commits.join(""), skip === cursor.skip ? cursor.offset : 0);
    if (offset !== null) {
      marks.gitPage = { head, skip, offset };
      return;
    }
    if (commits.length < COMMITS_PER_BATCH) break;
  }
  delete marks.gitPage;
  marks.lastGitHead = head;
  if (head !== current) output.overflow.push("git");
}

function harvest(home) {
  const nextWatermark = readWatermark(home);
  const output = new Digest();
  for (const file of filesUnder(home, ".scratch", /^[^/]+\/(retro|result)\.md$/)) {
    scratch(file, nextWatermark.scratchDocs, output);
  }
  for (const file of filesUnder(home, `${RUNTIME}/board/tasks`, /^[^/]+\/task\.json$/)) {
    board(file, nextWatermark.tasks, output);
  }
  for (const file of filesUnder(home, `${RUNTIME}/sessions`, /\.jsonl$/)) {
    const previous = nextWatermark.sessions[file.key];
    if (unchanged(previous, file.stamp) && !previous.partial) continue;
    if (!output.defer(file.source)) harvestPi(file, nextWatermark.sessions, output);
  }
  gitHistory(home, nextWatermark, output);
  return { digest: output.text, overflow: output.overflow, nextWatermark };
}

export default s => ({
  name: "harvest-records",
  description: `Summarize new workspace evidence in up to ${DIGEST_BYTES} bytes and propose the next harvest watermark.`,
  mode: "ro",
  inputSchema: s.object({}, { additionalProperties: false }),
  run(_input, ctx) {
    const caller = process.env.BOTS_CURRENT_BOT?.trim().toLowerCase();
    if (caller && caller !== "curator") throw new Error("Only curator can harvest workspace records in a Bot session");
    return harvest(ctx.home);
  },
});
