import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createOfflineUi, openFilesView, sleep, waitFor } from "./support/offline-ui-harness.mjs";

type OfflineUi = Awaited<ReturnType<typeof createOfflineUi>>;

function typeInto(env: OfflineUi["env"], element: Element, value: string) {
  element.value = value;
  env.fire(element, "input");
}

function selectValue(env: OfflineUi["env"], element: Element, value: string) {
  element.value = value;
  env.fire(element, "change");
}

function flagValue(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

async function openModalFromFilesPreview(fixture: OfflineUi) {
  await openFilesView(fixture.env);
  const launch = await waitFor("preview header launch", () =>
    fixture.env.findByAttribute("data-fs-preview-launch", "true"));
  fixture.env.click(launch);
  return waitFor("quick launch modal", () =>
    fixture.env.findByAttribute("data-quick-launch-modal", "true"));
}

function readyPreview(env: OfflineUi["env"]) {
  return env.findByAttribute("data-quick-launch-preview", "ready");
}

test("quick launch renders two-column target cards, auto preflight and task-aware submit", async t => {
  const catalog = Promise.withResolvers<void>();
  const fixture = await createOfflineUi(t, {
    beforeRequest: async ({ url }: { url: string }) => {
      if (new URL(url).pathname === "/api/workspace/catalog") await catalog.promise;
    },
  });
  const { env, work } = fixture;
  const modal = await openModalFromFilesPreview(fixture);
  assert.ok(env.findByAttribute("data-quick-launch-target-empty", "true"),
    "the modal opens while the workspace catalog is pending");
  catalog.resolve();

  const grid = await waitFor("quick launch target grid", () =>
    env.findByAttribute("data-quick-launch-target-grid", "true"));
  assert.equal(env.findByAttribute("aria-label", "选择启动目标"), null,
    "native target select is removed from the quick launch modal");
  assert.ok(grid, "target options render as a card grid");
  assert.ok((grid.getAttribute("class") ?? "").split(/\s+/).includes("grid-cols-2"),
    "target cards use a two-column grid");

  const alphaCard = await waitFor("alpha target card auto-selected", () => {
    const card = env.findByAttribute("data-quick-launch-target", "bot:alpha");
    return card?.getAttribute("aria-pressed") === "true" ? card : null;
  });
  const betaCard = await waitFor("beta target card", () =>
    env.findByAttribute("data-quick-launch-target", "bot:beta"));
  assert.equal(alphaCard.getAttribute("aria-pressed"), "true",
    "directory entries auto-select the first declared target");
  assert.match(alphaCard.textContent, /ro/);
  assert.match(betaCard.textContent, /rw/);
  assert.match(betaCard.textContent, /Beta writer/);
  assert.equal(env.findAll(modal, element => element.localName === "button" &&
    element.textContent.trim() === "预览").length, 0, "manual preview button is removed");

  const firstPreview = await waitFor("initial auto preview", () => readyPreview(env));
  assert.match(firstPreview.textContent, /pi/);
  assert.match(firstPreview.textContent, /default\/model-x/);
  assert.match(firstPreview.textContent, /ro/);
  assert.match(firstPreview.textContent, /trust:always/);
  assert.equal(firstPreview.getAttribute("data-quick-launch-preview-cwd"), work);

  env.click(betaCard);
  const submit = () => env.findByAttribute("data-quick-launch-submit", "true");
  await waitFor("beta card selected", () => {
    const currentAlpha = env.findByAttribute("data-quick-launch-target", "bot:alpha");
    const currentBeta = env.findByAttribute("data-quick-launch-target", "bot:beta");
    return currentAlpha?.getAttribute("aria-pressed") === "false" && currentBeta?.getAttribute("aria-pressed") === "true";
  });
  await waitFor("beta preview ready", () => {
    const preview = readyPreview(env);
    return preview && preview.textContent.includes("rw") && preview.getAttribute("data-quick-launch-preview-cwd") === work;
  });

  assert.equal(submit().textContent.trim(), "启动终端");
  const taskInput = env.findByAttribute("data-quick-launch-task", "true");
  assert.ok(taskInput, "inline optional task prompt is present");
  typeInto(env, taskInput, "check the receipt");
  await waitFor("submit label switches to dispatch", () => submit().textContent.trim() === "异步派发");
  await waitFor("task preview settled", () => {
    const preview = readyPreview(env);
    return preview && preview.textContent.includes("rw");
  });

  env.click(submit());
  const launchCall = await waitFor("beta run launch", () =>
    fixture.launchCalls.find(call => call.phase === "run" && call.target === "beta" && call.args.includes("--async")));
  assert.equal(flagValue(launchCall.args, "--task"), "check the receipt");
  assert.equal(flagValue(launchCall.args, "--cwd"), work);
  const launchRequest = await waitFor("beta launch request recorded", () =>
    env.requests.filter(entry => entry.url.endsWith("/api/launch") && entry.method === "POST").at(-1));
  assert.ok(launchRequest);
  assert.deepEqual(launchRequest.body, {
    kind: "bot", home: work, cwd: work, bot: "beta", task: "check the receipt",
  });
  await waitFor("modal closes after dispatch", () =>
    env.findByAttribute("data-quick-launch-modal", "true") === null);
  await waitFor("drawer opens", () => env.findByAttribute("aria-label", "终端检视器"));
});

test("quick launch cwd bar switches worktrees and folds the subdirectory picker", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;
  const worktree = join(work, ".worktrees", "feature-a");
  mkdirSync(worktree, { recursive: true });
  await openFilesView(env);
  env.click(await waitFor("preview header launch", () =>
    env.findByAttribute("data-fs-preview-launch", "true")));
  await waitFor("quick launch modal", () => env.findByAttribute("data-quick-launch-modal", "true"));

  const rootChip = await waitFor("root worktree chip", () =>
    env.findByAttribute("data-quick-launch-worktree", work));
  const worktreeChip = await waitFor("feature worktree chip", () =>
    env.findByAttribute("data-quick-launch-worktree", worktree));
  assert.equal(env.findByAttribute("data-quick-launch-cwd", "true").textContent.trim(), work);
  env.click(worktreeChip);
  await waitFor("worktree cwd applied", () =>
    env.findByAttribute("data-quick-launch-cwd", "true").textContent.trim() === worktree);
  await waitFor("worktree preview", () =>
    readyPreview(env)?.getAttribute("data-quick-launch-preview-cwd") === worktree);
  env.click(rootChip);
  await waitFor("root preview", () =>
    readyPreview(env)?.getAttribute("data-quick-launch-preview-cwd") === work);

  const toggle = env.findByAttribute("data-quick-launch-picker-toggle", "true");
  assert.ok(toggle, "subdirectory picker toggle is present");
  assert.equal(env.findByAttribute("data-directory-picker", "true"), null, "picker starts folded");
  env.click(toggle);
  await waitFor("directory picker", () => env.findByAttribute("data-directory-picker", "true"));
  env.click(await waitFor("src picker entry", () => env.findByAttribute("data-picker-dir", "src")));
  await waitFor("picker browses src", () => env.findByAttribute("title", join(work, "src")));
  env.click(env.findByAttribute("data-picker-select", "true"));
  await waitFor("subdirectory cwd applied", () =>
    env.findByAttribute("data-quick-launch-cwd", "true").textContent.trim() === join(work, "src"));
  await waitFor("picker collapses after selection", () =>
    env.findByAttribute("data-directory-picker", "true") === null);
  await waitFor("subdirectory preview", () =>
    readyPreview(env)?.getAttribute("data-quick-launch-preview-cwd") === join(work, "src"));
});

test("quick launch drops stale preflight responses after parameter changes", async t => {
  let releaseFirst = () => {};
  let firstStarted = false;
  let blockedFirst = false;
  const fixture = await createOfflineUi(t, {
    beforeRequest: async ({ url, method, body }: { url: string; method: string; body: { cwd?: string } | null }) => {
      if (method !== "POST" || !url.endsWith("/api/launch/preview")) return;
      if (!blockedFirst && body?.cwd && !String(body.cwd).endsWith("/src")) {
        blockedFirst = true;
        firstStarted = true;
        await new Promise<void>(resolvePromise => { releaseFirst = resolvePromise; });
      }
    },
  });
  const { env, work } = fixture;
  await openFilesView(env);
  env.click(await waitFor("preview header launch", () =>
    env.findByAttribute("data-fs-preview-launch", "true")));
  await waitFor("quick launch modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  await waitFor("auto preview request started", () => firstStarted, 3000);

  env.click(env.findByAttribute("data-quick-launch-picker-toggle", "true"));
  await waitFor("directory picker", () => env.findByAttribute("data-directory-picker", "true"));
  env.click(await waitFor("src picker entry", () => env.findByAttribute("data-picker-dir", "src")));
  await waitFor("picker browses src", () => env.findByAttribute("title", join(work, "src")));
  env.click(env.findByAttribute("data-picker-select", "true"));
  await waitFor("latest preview applied", () =>
    readyPreview(env)?.getAttribute("data-quick-launch-preview-cwd") === join(work, "src"));

  releaseFirst();
  await sleep(250);
  const preview = readyPreview(env);
  assert.ok(preview);
  assert.equal(preview.getAttribute("data-quick-launch-preview-cwd"), join(work, "src"),
    "late response for the older directory must not overwrite the latest preview");
  assert.match(preview.textContent, /model-x/);
});

test("quick launch advanced options bind task-id, pass overrides and block invalid parameters", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;
  const botDir = join(work, ".herdr-bots", "bots", "beta");
  mkdirSync(botDir, { recursive: true });
  writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({
    mode: "rw",
    spawn: true,
    description: "Beta writer",
    taskHandler: { session: "per-task", capabilities: ["software-dev"] },
  }));
  writeFileSync(join(botDir, "AGENTS.md"), "# beta\n");
  const created = await fetch(`${fixture.info.url}/api/tasks`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${fixture.info.token}`,
      "Content-Type": "application/json",
      Origin: fixture.info.url,
      "Sec-Fetch-Site": "same-origin",
    },
    body: JSON.stringify({ title: "Ship board v2", prompt: "Do it", handler: "beta" }),
  });
  const createdText = await created.text();
  assert.equal(created.status, 200, createdText);
  const task = JSON.parse(createdText) as { id: string };
  fixture.launchCalls.length = 0;

  await openFilesView(env);
  env.click(await waitFor("preview header launch", () =>
    env.findByAttribute("data-fs-preview-launch", "true")));
  await waitFor("quick launch modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  env.click(await waitFor("alpha card", () =>
    env.findByAttribute("data-quick-launch-target", "bot:alpha")));
  const toggle = env.findByAttribute("data-quick-launch-advanced-toggle", "true");
  assert.ok(toggle, "advanced options toggle is present");
  env.click(toggle);
  const modeSelect = await waitFor("mode select", () =>
    env.findByAttribute("data-quick-launch-mode", "true"));
  const rwOption = env.findAll(modeSelect, element =>
    element.localName === "option" && (element.value === "rw" || element.getAttribute("value") === "rw" ||
      element.textContent.trim() === "rw"))[0];
  assert.ok(rwOption);
  assert.equal(rwOption.hasAttribute("disabled"), true, "read-only targets cannot be widened to rw");

  env.click(env.findByAttribute("data-quick-launch-target", "bot:beta"));
  await waitFor("beta card selected", () =>
    env.findByAttribute("data-quick-launch-target", "bot:beta").getAttribute("aria-pressed") === "true");
  const taskSelect = env.findByAttribute("data-quick-launch-task-id", "true");
  assert.ok(taskSelect, "advanced section exposes --task-id");
  await waitFor("open task option", () =>
    env.findAll(taskSelect, element => element.localName === "option" &&
      (element.value === task.id || element.getAttribute("value") === task.id)).length === 1);

  selectValue(env, modeSelect, "ro");
  selectValue(env, taskSelect, task.id);
  const scopeInput = env.findByAttribute("data-quick-launch-scope", "true");
  typeInto(env, scopeInput, "bad scope");
  await waitFor("scope validation error", () =>
    env.findByAttribute("data-quick-launch-preview", "error")?.textContent.includes("Invalid scope"));
  await waitFor("invalid preflight disables submit", () =>
    env.findByAttribute("data-quick-launch-submit", "true").hasAttribute("disabled"));
  assert.equal(env.requests.some(entry => entry.url.endsWith("/api/launch") && entry.method === "POST"), false,
    "invalid parameters never dispatch a launch request");

  typeInto(env, scopeInput, "receipt");
  typeInto(env, env.findByAttribute("data-quick-launch-name", "true"), "ql-live");
  await waitFor("bound task preview", () => {
    const preview = readyPreview(env);
    return preview && preview.textContent.includes(task.id);
  });
  env.click(env.findByAttribute("data-quick-launch-submit", "true"));
  const launchCall = await waitFor("bound worker launch", () =>
    fixture.launchCalls.find(call => call.phase === "run" && call.target === "beta" && call.args.includes("--task-id")));
  assert.equal(flagValue(launchCall.args, "--task-id"), task.id);
  assert.equal(flagValue(launchCall.args, "--mode"), "ro");
  assert.equal(flagValue(launchCall.args, "--scope"), "receipt");
  assert.equal(flagValue(launchCall.args, "--name"), "ql-live");
  const launchRequest = await waitFor("bound worker launch request recorded", () =>
    env.requests.filter(entry => entry.url.endsWith("/api/launch") && entry.method === "POST").at(-1));
  assert.ok(launchRequest);
  assert.deepEqual(launchRequest.body, {
    kind: "bot", home: work, cwd: work, bot: "beta",
    mode: "ro", taskId: task.id, scope: "receipt", name: "ql-live",
  });
});

test("workspace asset cards dispatch real bot and team quick launches", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;
  env.click(await waitFor("workspace nav", () =>
    env.findAll(env.root, element => element.hasAttribute("data-workspace-nav"))[0]));
  env.click(await waitFor("beta asset launch", () =>
    env.findByAttribute("data-asset-launch", "bot:beta")));
  await waitFor("asset modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  const botTarget = await waitFor("asset target prefill", () =>
    env.findByAttribute("data-quick-launch-target", "bot:beta"));
  assert.equal(botTarget.getAttribute("aria-pressed"), "true",
    "asset entry prefills the target card");
  await waitFor("asset preview", () => readyPreview(env));
  env.click(env.findByAttribute("data-quick-launch-submit", "true"));
  await waitFor("asset bot launch", () =>
    fixture.launchCalls.find(call => call.phase === "run" && call.target === "beta" &&
      flagValue(call.args, "--cwd") === work));
  const botRequest = await waitFor("asset bot launch request recorded", () =>
    env.requests.filter(entry => entry.url.endsWith("/api/launch") && entry.method === "POST").at(-1));
  assert.deepEqual(botRequest?.body, { kind: "bot", home: work, cwd: work, bot: "beta" });
  await waitFor("modal closed", () => env.findByAttribute("data-quick-launch-modal", "true") === null);
  const drawerClose = env.findByAttribute("aria-label", "关闭终端检视器");
  if (drawerClose) env.click(drawerClose);
  await waitFor("drawer closed", () => env.findByAttribute("aria-label", "终端检视器") === null);

  env.click(await waitFor("crew asset launch", () =>
    env.findByAttribute("data-asset-launch", "team:crew")));
  await waitFor("team asset modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  const teamKind = await waitFor("team kind prefill", () => {
    const element = env.findByAttribute("data-quick-launch-kind", "team");
    return element?.getAttribute("aria-selected") === "true" ? element : null;
  });
  assert.equal(teamKind.getAttribute("aria-selected"), "true");
  await waitFor("team preview", () => readyPreview(env));
  env.click(env.findByAttribute("data-quick-launch-submit", "true"));
  await waitFor("asset team launch", () =>
    fixture.launchCalls.find(call => call.phase === "run" && call.target === "crew" &&
      flagValue(call.args, "--cwd") === work));
  const teamRequest = await waitFor("asset team launch request recorded", () =>
    env.requests.filter(entry => entry.url.endsWith("/api/launch") && entry.method === "POST").at(-1));
  assert.deepEqual(teamRequest?.body, { kind: "team", home: work, cwd: work, team: "crew" });
});
