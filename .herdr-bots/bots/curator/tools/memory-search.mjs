/// <reference path="../../../runtime/types/tool.d.ts" />
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { memoryStores } from "../memory-stores.mjs";

function memvid(args) {
  const stdout = execFileSync("memvid", [...args, "--json"], {
    encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(stdout);
}

function clean(text) {
  return (text ?? "").split("\ntitle: ", 1)[0].trim();
}

function view(stores, uri) {
  const frames = [];
  for (const { layer, bot, file } of stores) {
    let result;
    try {
      result = memvid(["view", file, "--uri", uri, "--page-size", "1500"]);
    } catch (error) {
      if (error.stderr?.trim() === `Frame with uri '${uri}' was not found`) continue;
      throw error;
    }
    const frame = result.frame;
    if (frame?.uri !== uri || (frame.status && frame.status !== "active")) continue;
    frames.push({
      layer, bot, id: frame.id, uri, title: frame.title, track: frame.track, kind: frame.kind,
      labels: frame.labels ?? [], extraMetadata: frame.extra_metadata ?? {},
      content: result.content || clean(frame.search_text),
    });
  }
  return { ok: true, action: "view", frame: frames[0] ?? null, frames };
}

function timeline(stores, topK) {
  const entries = stores.flatMap(({ layer, bot, file }) => {
    const recent = memvid(["timeline", file, "--reverse", "--limit", String(topK)]);
    return recent.map(entry => ({
      layer, bot, frameId: entry.frame_id, uri: entry.uri, timestamp: entry.timestamp,
      preview: clean(entry.preview).slice(0, 240),
    }));
  });
  entries.sort((a, b) => b.timestamp - a.timestamp);
  return { ok: true, action: "timeline", entries: entries.slice(0, topK) };
}

function search(stores, { query, scope, topK, snippetChars }) {
  let elapsedMs = 0;
  const hits = stores.flatMap(({ layer, bot, file }) => {
    const args = ["find", file, "--mode", "lex", "--top-k", String(topK), "--snippet-chars", String(snippetChars)];
    if (query.startsWith("-")) args.push(`--query=${query}`);
    else args.push("--query", query);
    if (scope) args.push("--scope", scope);
    const result = memvid(args);
    elapsedMs += result.metadata?.elapsed_ms ?? 0;
    return result.hits.filter(hit => !scope || hit.uri?.startsWith(scope)).map(hit => ({
      layer, bot, uri: hit.uri, title: hit.title, score: hit.score,
      track: hit.metadata?.track ?? null, createdAt: hit.metadata?.created_at ?? null,
      snippet: clean(hit.text).slice(0, snippetChars),
    }));
  });
  hits.sort((a, b) => b.score - a.score);
  const ranked = hits.slice(0, topK).map((hit, i) => ({ ...hit, rank: i + 1 }));
  return { ok: true, action: "search", engine: "tantivy", elapsedMs, totalHits: ranked.length, hits: ranked };
}

export default (s) => ({
  name: "memory-search",
  description: "Search offline workspace memory for past cases, decisions and corrections.",
  mode: "ro",
  inputSchema: s.object({
    action: s.enum(["search", "view", "timeline"]).optional("search").describe("Search, view a URI or list recent cases."),
    uri: s.string().optional().describe("Exact frame URI required for view."),
    layer: s.enum(["all", "repo", "bot"]).optional("all").describe("Shared, private or both stores."),
    bot: s.string().optional().describe("Private store owner. Only curator and direct operators can select another Bot."),
    scope: s.string().optional().describe("URI prefix for search, e.g. mv2://case/."),
    topK: s.integer().optional(5).describe("Maximum results across stores (1 to 15)."),
    snippetChars: s.integer().optional(480).describe("Search snippet length (120 to 1200 characters)."),
    query: s.string().optional().describe("Keywords or error text required for search."),
  }, { additionalProperties: false }),

  run(input, ctx) {
    const { action = "search" } = input;
    const query = input.query?.trim();
    const uri = input.uri?.trim();
    if (action === "search" && !query) throw new Error("A non-empty query is required.");
    if (action === "view" && !uri) throw new Error("A frame URI is required.");
    const topK = Math.max(1, Math.min(15, input.topK ?? 5));
    const snippetChars = Math.max(120, Math.min(1200, input.snippetChars ?? 480));
    const stores = memoryStores(ctx.home, input).filter(store => existsSync(store.file));
    if (!stores.length) return { ok: true, empty: true, hits: [], note: "Memory store not initialized." };
    try {
      if (action === "view") return view(stores, uri);
      if (action === "timeline") return timeline(stores, topK);
      return search(stores, { query, scope: input.scope?.trim(), topK, snippetChars });
    } catch (error) {
      if (error.code === "ENOENT") return { ok: false, unavailable: true, note: "memvid CLI not found in PATH." };
      return { ok: false, error: (error.stderr?.trim() || error.message).slice(0, 500) };
    }
  },
});
