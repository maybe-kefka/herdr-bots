import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_LIFECYCLE, connectionBadgeInfo, mergeLifecycle, staleBuildNotice, STALE_BUILD_RESTART_COMMAND,
} from "../src/board-ui/shared/lib/lifecycle.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const UI = join(ROOT, "src", "board-ui");
const readUI = (relativePath: string) => readFileSync(join(UI, relativePath), "utf8");
const bundledDir = join(ROOT, "skills", "herdr-bots", "scripts", "assets", "board");

function normalizeUnicode(text: string): string {
  return text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

test("web lifecycle defaults to staleBuild false and merges fresh, nested and partial updates", () => {
  assert.equal(DEFAULT_LIFECYCLE.staleBuild, false);
  assert.deepEqual(DEFAULT_LIFECYCLE, {
    activeSessions: 0, sessions: [], autoShutdown: false, idleGraceMs: 0, shutdownAt: null, staleBuild: false,
    activeWork: { deliveringAsks: 0, activeTasks: 0 },
  });

  const drifted = mergeLifecycle(DEFAULT_LIFECYCLE, {
    activeSessions: 2, autoShutdown: true, idleGraceMs: 30000, shutdownAt: "2026-01-01T00:00:30.000Z", staleBuild: true,
  });
  assert.deepEqual(drifted, {
    activeSessions: 2, sessions: [], autoShutdown: true, idleGraceMs: 30000, shutdownAt: "2026-01-01T00:00:30.000Z", staleBuild: true,
    activeWork: { deliveringAsks: 0, activeTasks: 0 },
  });

  const nested = mergeLifecycle(drifted, {
    lifecycle: { activeSessions: 1, autoShutdown: false, idleGraceMs: 1000, shutdownAt: null, staleBuild: false },
  });
  assert.deepEqual(nested, {
    activeSessions: 1, sessions: [], autoShutdown: false, idleGraceMs: 1000, shutdownAt: null, staleBuild: false,
    activeWork: { deliveringAsks: 0, activeTasks: 0 },
  });

  const partial = mergeLifecycle(drifted, { activeSessions: 3 });
  assert.equal(partial.activeSessions, 3);
  assert.equal(partial.staleBuild, true, "missing staleBuild keeps the previous flag");

  const unchanged = mergeLifecycle(drifted, null);
  assert.equal(unchanged, drifted);
  const badge = connectionBadgeInfo(drifted, Date.parse("2026-01-01T00:00:00.000Z"));
  assert.equal(badge.tone, "active");

  const activeWork = mergeLifecycle(DEFAULT_LIFECYCLE, {
    lifecycle: { activeWork: { deliveringAsks: 1, activeTasks: 2 } },
  });
  assert.deepEqual(activeWork.activeWork, { deliveringAsks: 1, activeTasks: 2 });
  assert.match(connectionBadgeInfo({ ...activeWork, autoShutdown: true }, 0).title, /保持运行/);
});

test("staleBuild notice is absent for false and carries the exact restart command for true", () => {
  assert.equal(staleBuildNotice({ staleBuild: false }), null);
  const notice = staleBuildNotice({ staleBuild: true });
  assert.ok(notice);
  assert.equal(notice!.text, "看板已更新，需重启");
  assert.equal(notice!.command, "bots board stop && bots board --bg");
  assert.equal(staleBuildNotice({ staleBuild: true })?.command, STALE_BUILD_RESTART_COMMAND);
  assert.ok(notice!.title.includes("bots board stop && bots board --bg"));
});

test("web stream, app and TopStrip wire staleBuild with no false placeholder and monochrome styling", () => {
  const streamSource = readUI("app/providers/useBoardStream.ts");
  const appSource = readUI("app/App.tsx");
  const topStripSource = readUI("app/ui/TopStrip.tsx");
  const endpointsSource = readUI("shared/api/endpoints.ts");
  const lifecycleSource = readUI("shared/lib/lifecycle.ts");

  assert.match(lifecycleSource, /staleBuild:\s*boolean/);
  assert.match(lifecycleSource, /staleBuild:\s*false/);
  assert.match(endpointsSource, /staleBuild\?:\s*boolean/);
  assert.match(streamSource, /setLifecycle\(prev => mergeLifecycle\(prev, data\)\)/);
  assert.match(appSource, /staleBuild=\{lifecycle\.staleBuild\}/);
  assert.match(topStripSource, /staleBuildNotice\(\{ staleBuild \}\)/);
  assert.match(topStripSource, /\{staleNotice \? \(/);
  assert.match(topStripSource, /title=\{staleNotice\.title\}/);
  assert.match(topStripSource, /\{staleNotice\.text\}/);
  assert.match(topStripSource, /\) : null\}/);
  assert.equal(/accent/.test(topStripSource), false, "stale build notice stays in the monochrome scale");

  const js = normalizeUnicode(readFileSync(join(bundledDir, "app.js"), "utf8"));
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  assert.ok(js.includes("看板已更新，需重启"), "bundled app.js must contain the stale build notice text");
  assert.ok(js.includes("bots board stop && bots board --bg"), "bundled app.js must contain the restart command");
  assert.ok(js.includes("data-stale-build"), "bundled app.js must emit the stale build state marker");
  for (const marker of [".text-\\[11\\.5px\\]", ".py-\\[2px\\]", ".bg-subtle", ".border-line-strong"]) {
    assert.ok(css.includes(marker), `styles.css must emit ${marker}`);
  }
});
