/// <reference path="../../../runtime/types/tool.d.ts" />
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { embed, hasEmbedding } from "../embeddings.mjs";
import { MAX_BODY_CHARS, memoryStores, memvidEnv, missingFrame } from "../memory-stores.mjs";

const TOP_K = { min: 1, max: 15, default: 5 };
const SNIPPET_CHARS = { min: 120, max: 1200, default: 480 };
const TIMELINE_PREVIEW_CHARS = 240;
const ERROR_CHARS = 500;
const READ_TIMEOUT_MS = 5000;
const RRF_CONSTANT = 60;

function bounded(value, limits) {
  return Math.max(limits.min, Math.min(limits.max, value ?? limits.default));
}

function memvid(args) {
  const stdout = execFileSync("memvid", [...args, "--json"], {
    encoding: "utf8", timeout: READ_TIMEOUT_MS, stdio: ["ignore", "pipe", "pipe"], env: memvidEnv(),
  });
  return JSON.parse(stdout);
}

function stripIndexFooter(text) {
  return (text ?? "").split("\ntitle: ", 1)[0].trim();
}

function view(stores, uri) {
  const frames = [];
  for (const { layer, bot, file } of stores) {
    let result;
    try {
      result = memvid(["view", file, "--uri", uri, "--page-size", String(MAX_BODY_CHARS)]);
    } catch (error) {
      if (missingFrame(error.stderr, uri)) continue;
      throw error;
    }
    const frame = result.frame;
    if (frame?.uri !== uri || (frame.status && frame.status !== "active")) continue;
    frames.push({
      layer, bot, id: frame.id, uri, title: frame.title, track: frame.track, kind: frame.kind,
      labels: frame.labels ?? [], extraMetadata: frame.extra_metadata ?? {},
      content: result.content || stripIndexFooter(frame.search_text),
    });
  }
  return { ok: true, action: "view", frame: frames[0] ?? null, frames };
}

function timeline(stores, topK) {
  const entries = stores.flatMap(({ layer, bot, file }) => {
    const recent = memvid(["timeline", file, "--reverse", "--limit", String(topK)]);
    return recent.map(entry => ({
      layer, bot, frameId: entry.frame_id, uri: entry.uri, timestamp: entry.timestamp,
      preview: stripIndexFooter(entry.preview).slice(0, TIMELINE_PREVIEW_CHARS),
    }));
  });
  entries.sort((a, b) => b.timestamp - a.timestamp);
  return { ok: true, action: "timeline", entries: entries.slice(0, topK) };
}

// vec-search cannot filter by URI or exclude inherited embeddings. Widen only when
// validation discards neighbors, keeping the usual path to one call per store.
function* neighbors(file, vector, limit) {
  const seen = new Set();
  const query = `--vector=${vector.join(",")}`;
  for (;;) {
    const matches = memvid(["vec-search", file, query, "--limit", String(limit)]);
    const previous = seen.size;
    for (const match of matches) {
      if (seen.has(match.frame_id)) continue;
      seen.add(match.frame_id);
      yield match;
    }
    if (matches.length < limit || previous === seen.size) return;
    limit *= 2;
  }
}

function semanticHits({ layer, bot, file }, vector, { scope, topK, snippetChars }) {
  const hits = [];
  for (const { frame_id, distance } of neighbors(file, vector, topK)) {
    if (!Number.isSafeInteger(frame_id) || frame_id < 0 || !Number.isFinite(distance) || distance < 0) continue;
    const { frame, content } = memvid(["view", file, "--frame-id", String(frame_id), "--page-size", String(MAX_BODY_CHARS)]);
    if (frame?.id !== frame_id || frame.status !== "active" || !frame.uri || !hasEmbedding(frame)) continue;
    if (scope && !frame.uri.startsWith(scope)) continue;
    // memvid returns Euclidean distance between unit vectors.
    hits.push({
      layer, bot, uri: frame.uri, title: frame.title, score: 1 - distance ** 2 / 2,
      track: frame.track ?? null,
      createdAt: frame.timestamp === null || frame.timestamp === undefined ? null : new Date(frame.timestamp * 1000).toISOString(),
      snippet: stripIndexFooter(content || frame.search_text).slice(0, snippetChars),
    });
    if (hits.length === topK) break;
  }
  return hits;
}

// Tantivy can return multiple chunks of the same frame, including indexed metadata.
function topHits(hits, topK) {
  const unique = new Map();
  for (const hit of hits.sort((a, b) => b.score - a.score)) {
    const key = JSON.stringify([hit.layer, hit.bot, hit.uri]);
    if (!unique.has(key)) unique.set(key, hit);
    if (unique.size === topK) break;
  }
  return unique;
}

function fuse(lexical, semantic) {
  const merged = new Map();
  for (const list of [lexical, semantic]) {
    let rank = 0;
    for (const [key, hit] of list) {
      rank++;
      if (!merged.has(key)) merged.set(key, { ...hit, score: 0 });
      merged.get(key).score += 1 / (RRF_CONSTANT + rank);
    }
  }
  return [...merged.values()].sort((a, b) => b.score - a.score);
}

function search(stores, options) {
  const { query, scope, topK, snippetChars } = options;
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
      snippet: stripIndexFooter(hit.text).slice(0, snippetChars),
    }));
  });
  const lexical = topHits(hits, topK);
  const vector = embed("query", query);
  const semantic = vector ? stores.flatMap(store => {
    try {
      return semanticHits(store, vector, options);
    } catch {
      // One unavailable vector index must not hide lexical matches from either store.
      return [];
    }
  }) : [];
  const results = semantic.length ? fuse(lexical, topHits(semantic, topK)) : [...lexical.values()];
  const ranked = results.slice(0, topK).map((hit, i) => ({ ...hit, rank: i + 1 }));
  const engine = semantic.length ? "hybrid" : "tantivy";
  return { ok: true, action: "search", engine, elapsedMs, totalHits: ranked.length, hits: ranked };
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
    topK: s.integer().optional(TOP_K.default)
      .describe(`Maximum results across stores (${TOP_K.min} to ${TOP_K.max}).`),
    snippetChars: s.integer().optional(SNIPPET_CHARS.default)
      .describe(`Search snippet length (${SNIPPET_CHARS.min} to ${SNIPPET_CHARS.max} characters).`),
    query: s.string().optional().describe("Keywords or error text required for search."),
  }, { additionalProperties: false }),

  run(input, ctx) {
    const { action = "search" } = input;
    const query = input.query?.trim();
    const uri = input.uri?.trim();
    if (action === "search" && !query) throw new Error("A non-empty query is required.");
    if (action === "view" && !uri) throw new Error("A frame URI is required.");
    const topK = bounded(input.topK, TOP_K);
    const snippetChars = bounded(input.snippetChars, SNIPPET_CHARS);
    const stores = memoryStores(ctx.home, input).filter(store => existsSync(store.file));
    if (!stores.length) return { ok: true, empty: true, hits: [], note: "Memory store not initialized." };
    try {
      if (action === "view") return view(stores, uri);
      if (action === "timeline") return timeline(stores, topK);
      return search(stores, { query, scope: input.scope?.trim(), topK, snippetChars });
    } catch (error) {
      if (error.code === "ENOENT") return { ok: false, unavailable: true, note: "memvid CLI not found in PATH." };
      return { ok: false, error: (error.stderr?.trim() || error.message).slice(0, ERROR_CHARS) };
    }
  },
});
