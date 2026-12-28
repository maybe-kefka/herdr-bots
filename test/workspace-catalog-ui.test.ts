import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import {
  beginCatalogLoad, catalogListState, catalogPresets, catalogTargets, catalogWorktreeOptions,
  failCatalogLoad, idleCatalogState, sameCatalogTarget, succeedCatalogLoad, targetKey, targetLabel,
} from "../dist/board-ui/entities/workspace-catalog/model.js";
import type { WorkspaceCatalogPayload } from "../dist/board-ui/entities/workspace-catalog/types.js";
import { fetchWorkspaceCatalog } from "../dist/board-ui/shared/api/endpoints.js";

const UI_ROOT = join(PACKAGE_ROOT, "src", "board-ui");
const BUNDLED_DIR = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
const readUi = (path: string) => readFileSync(join(UI_ROOT, path), "utf8");
const readBundled = (name: string) => readFileSync(join(BUNDLED_DIR, name), "utf8");

function normalizeUnicode(text: string): string {
  return text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function payload(overrides: Partial<WorkspaceCatalogPayload> = {}): WorkspaceCatalogPayload {
  return {
    home: "/ws/alpha",
    bots: [
      { name: "alpha", description: "Alpha reader", mode: "ro", source: "shared", spawn: "forbidden" },
      { name: "beta", description: "", mode: "rw", source: "local", spawn: "allowed" },
    ],
    teams: [{
      name: "crew",
      description: "Crew team",
      leader: "lead",
      roles: [
        { name: "lead", bot: "alpha", mode: "ro", spawn: ["worker"] },
        { name: "worker", bot: "beta", mode: "rw", spawn: [] },
      ],
    }],
    launches: ["nightly", "daily", "nightly"],
    worktrees: ["/ws/alpha", "/ws/alpha/.worktrees/feature-a"],
    ...overrides,
  };
}

test("catalog model projects bots and teams with mode badges, tooltips and stable targets", () => {
  const entries = catalogTargets(payload());
  assert.equal(entries.length, 3);
  assert.deepEqual(entries[0], {
    kind: "bot",
    key: "bot:alpha",
    name: "alpha",
    description: "Alpha reader",
    mode: "ro",
    source: "shared",
    spawn: "forbidden",
    tooltip: "Alpha reader",
    target: { kind: "bot", bot: "alpha" },
  });
  assert.equal(entries[1].tooltip, "无简介");
  assert.equal(entries[1].mode, "rw");
  const team = entries[2];
  assert.equal(team.kind, "team");
  assert.equal(team.key, "team:crew");
  assert.equal(team.mode, "ro", "team badge reflects the leader role mode");
  assert.equal(team.leader, "lead");
  assert.equal(team.roles.length, 2);
  assert.ok(team.tooltip.includes("Crew team"));
  assert.ok(team.tooltip.includes("leader: lead"));
  assert.deepEqual(team.target, { kind: "team", team: "crew" });

  const bareTeam = catalogTargets(payload({
    bots: [],
    teams: [{ name: "bare", description: "", leader: "lead", roles: [{ name: "lead", bot: "beta", mode: "rw", spawn: [] }] }],
  }))[0];
  assert.equal(bareTeam.mode, "rw");
  assert.ok(bareTeam.tooltip.includes("leader: lead"));

  assert.deepEqual(catalogTargets(null), []);
  assert.equal(targetKey({ kind: "bot", bot: "alpha" }), "bot:alpha");
  assert.equal(targetKey({ kind: "team", team: "crew" }), "team:crew");
  assert.equal(targetLabel({ kind: "bot", bot: "alpha" }), "Bot alpha");
  assert.equal(targetLabel({ kind: "team", team: "crew" }), "Team crew");
  assert.equal(sameCatalogTarget({ kind: "bot", bot: "alpha" }, { kind: "bot", bot: "alpha" }), true);
  assert.equal(sameCatalogTarget({ kind: "bot", bot: "alpha" }, { kind: "team", team: "alpha" }), false);
  assert.equal(sameCatalogTarget(null, { kind: "team", team: "crew" }), false);
});

test("catalog model surfaces presets and controlled worktrees without leaking duplicate entries", () => {
  assert.deepEqual(catalogPresets(payload()), ["nightly", "daily"]);
  assert.deepEqual(catalogPresets(null), []);
  const options = catalogWorktreeOptions(payload({
    worktrees: ["/ws/alpha/.worktrees/feature-a", "/ws/alpha", "/ws/alpha/.worktrees/feature-a", "/elsewhere/other"],
  }));
  assert.deepEqual(options, [
    { path: "/ws/alpha", label: "工作区根", kind: "root" },
    { path: "/ws/alpha/.worktrees/feature-a", label: ".worktrees/feature-a", kind: "worktree" },
    { path: "/elsewhere/other", label: "other", kind: "worktree" },
  ]);
  assert.deepEqual(catalogWorktreeOptions(null), []);
});

test("catalog list state covers loading, errors, empty declarations, issues and refresh", () => {
  const loading = catalogListState({ status: "loading", catalog: null });
  assert.equal(loading.phase, "loading");
  assert.equal(loading.message, "正在读取工作区清单…");
  assert.equal(loading.emptyTargets, true);

  const idle = catalogListState({ status: "idle", catalog: null });
  assert.equal(idle.phase, "idle");
  assert.equal(idle.message, "未选择工作区");

  const failed = catalogListState({ status: "error", error: "workspace not registered", catalog: null });
  assert.equal(failed.phase, "error");
  assert.equal(failed.message, "workspace not registered");
  assert.deepEqual(failed.targets, []);
  const fallbackError = catalogListState({ status: "error", error: "", catalog: null });
  assert.equal(fallbackError.message, "工作区清单读取失败");

  const ready = catalogListState({ status: "ready", catalog: payload({ issues: [{ source: "bots", message: "bots: unavailable" }] }) });
  assert.equal(ready.phase, "ready");
  assert.equal(ready.emptyTargets, false);
  assert.equal(ready.targets.length, 3);
  assert.deepEqual(ready.presets, ["nightly", "daily"]);
  assert.equal(ready.worktrees[0].label, "工作区根");
  assert.equal(ready.issues[0].message, "bots: unavailable");
  assert.equal(ready.refreshing, false);

  const empty = catalogListState({ status: "ready", catalog: payload({ bots: [], teams: [], launches: [], worktrees: ["/ws/alpha"] }) });
  assert.equal(empty.emptyTargets, true);
  assert.equal(empty.presets.length, 0);
  assert.equal(empty.worktrees.length, 1);

  const refreshing = catalogListState({ status: "loading", catalog: payload() });
  assert.equal(refreshing.phase, "ready");
  assert.equal(refreshing.refreshing, true);
  assert.equal(refreshing.emptyTargets, false);
});

test("catalog load state isolates workspace switches and stale responses", () => {
  const initial = idleCatalogState();
  assert.equal(initial.status, "idle");
  assert.equal(initial.home, null);

  const loadA = beginCatalogLoad(initial, "/ws/a", 1);
  assert.equal(loadA.status, "loading");
  assert.equal(loadA.home, "/ws/a");
  assert.equal(loadA.catalog, null);

  // Switching workspaces immediately drops the previous workspace catalog and request.
  const loadB = beginCatalogLoad(loadA, "/ws/b", 2);
  assert.equal(loadB.home, "/ws/b");
  assert.equal(loadB.catalog, null);
  assert.equal(succeedCatalogLoad(loadB, "/ws/a", 1, payload({ home: "/ws/a" })), loadB);
  assert.equal(failCatalogLoad(loadB, "/ws/a", 1, "old failure"), loadB);

  const readyB = succeedCatalogLoad(loadB, "/ws/b", 2, payload({ home: "/ws/b" }));
  assert.equal(readyB.status, "ready");
  assert.equal(readyB.catalog?.home, "/ws/b");

  // A same-workspace refresh keeps the visible list while loading and ignores older responses.
  const refreshB = beginCatalogLoad(readyB, "/ws/b", 3);
  assert.equal(refreshB.status, "loading");
  assert.equal(refreshB.catalog?.home, "/ws/b");
  assert.equal(succeedCatalogLoad(refreshB, "/ws/b", 2, payload({ home: "/ws/stale" })), refreshB);
  const refreshedB = succeedCatalogLoad(refreshB, "/ws/b", 3, payload({ home: "/ws/b" }));
  assert.equal(refreshedB.status, "ready");

  const failedB = failCatalogLoad(refreshB, "/ws/b", 3, "HTTP 404");
  assert.equal(failedB.status, "error");
  assert.equal(failedB.catalog, null);
  assert.equal(failedB.error, "HTTP 404");

  // An old workspace failure must not overwrite a newer error state.
  const switchedAgain = beginCatalogLoad(failedB, "/ws/c", 4);
  assert.equal(failCatalogLoad(switchedAgain, "/ws/b", 3, "late failure"), switchedAgain);
});

test("fetchWorkspaceCatalog encodes the home and propagates API errors", async () => {
  const original = globalThis.fetch;
  const calls: Array<{ input: string; init: RequestInit | undefined }> = [];
  let respond = { status: 200, body: payload({ home: "/ws with space" }) };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ input: String(input), init });
    return new Response(JSON.stringify(respond.body), {
      status: respond.status,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const controller = new AbortController();
    const result = await fetchWorkspaceCatalog("/ws with space", controller.signal);
    assert.equal(result.home, "/ws with space");
    assert.equal(calls[0].input, "/api/workspace/catalog?home=%2Fws%20with%20space");
    assert.equal(calls[0].init?.signal, controller.signal);
    assert.equal(calls[0].init?.credentials, "same-origin");

    respond = { status: 404, body: { error: "workspace not registered" } as unknown as WorkspaceCatalogPayload };
    await assert.rejects(() => fetchWorkspaceCatalog("/ws/missing"), /workspace not registered/);
  } finally {
    globalThis.fetch = original;
  }
});

test("workspace catalog UI components wire the header entry, reusable list and bundled assets", () => {
  const topStrip = readUi("app/ui/TopStrip.tsx");
  const app = readUi("app/App.tsx");
  const endpoints = readUi("shared/api/endpoints.ts");
  const hook = readUi("entities/workspace-catalog/useWorkspaceCatalog.ts");
  const list = readUi("entities/workspace-catalog/ui.tsx");
  const panel = readUi("features/workspace-catalog/WorkspaceCatalogPanel.tsx");
  const entry = readUi("features/workspace-catalog/WorkspaceCatalogEntry.tsx");

  assert.match(topStrip, /WorkspaceCatalogEntry/);
  assert.match(topStrip, /catalogHome:\s*string \| null/);
  assert.match(topStrip, /onOpenCatalogTarget:/);
  assert.match(topStrip, /<WorkspaceCatalogEntry home=\{catalogHome\} onSelectTarget=\{onOpenCatalogTarget\} \/>/);
  assert.match(app, /catalogHome=\{selectedWorkspace === "all" \? hostHome : selectedWorkspace\}/);
  assert.match(app, /onOpenCatalogTarget=/);
  assert.match(endpoints, /fetchWorkspaceCatalog/);
  assert.match(endpoints, /\/api\/workspace\/catalog\?home=/);

  assert.match(hook, /useEffect\(\(\) => \{/);
  assert.match(hook, /\[home\]/);
  assert.match(hook, /abort\(\)/);
  assert.match(hook, /fetchWorkspaceCatalog/);

  assert.match(entry, /快捷启动/);
  assert.match(entry, /aria-expanded=\{open\}/);
  assert.match(entry, /event\.key === "Escape"/);
  assert.match(entry, /mousedown/);
  assert.match(panel, /useWorkspaceCatalog\(home\)/);
  assert.match(panel, /TargetCatalogList/);
  assert.match(panel, /entry: "target"/);
  assert.match(panel, /role="dialog"/);

  assert.match(list, /title=\{entry\.tooltip\}/);
  assert.match(list, /data-catalog-target=\{entry\.key\}/);
  assert.match(list, /data-target-mode=\{entry\.mode\}/);
  assert.match(list, /aria-pressed=\{selected\}/);
  assert.match(list, /role="alert"/);
  assert.match(list, /data-catalog-preset=\{name\}/);
  assert.match(list, /data-catalog-worktree=\{option\.path\}/);
  assert.match(list, /启动预设/);
  assert.match(list, /受控工作目录/);
  assert.match(list, /受控工作树/);
  assert.match(list, /未声明 Bot/);
  assert.match(list, /未声明 Team/);
  assert.match(list, /无命名预设/);

  const js = normalizeUnicode(readBundled("app.js"));
  for (const marker of [
    "/api/workspace/catalog", "快捷启动", "受控工作目录", "启动预设", "工作区根",
    "data-catalog-target", "data-workspace-catalog-panel", "data-catalog-worktree",
  ]) {
    assert.ok(js.includes(marker), `bundled app.js must contain ${marker}`);
  }
  const css = readBundled("styles.css");
  for (const marker of [".bg-attention-soft", ".text-danger", ".max-h-\\[min\\(70vh\\,520px\\)\\]"]) {
    assert.ok(css.includes(marker), `bundled styles.css must contain ${marker}`);
  }
});
