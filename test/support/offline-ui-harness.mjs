import assert from "node:assert/strict";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createSessionProvider } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { fixture as boardFixture, onBoardCleanup, startController } from "./board-server.ts";
import { installFakeHc } from "./fake-hc.mjs";
import { createBrowserEnv, mountApp } from "./minimal-dom.mjs";

export const PACKAGED_ASSETS = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");

export function cleanEnv(base = process.env) {
  const env = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || /^HERDR_BOTS_HOME$/i.test(key) || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

export function sleep(ms) {
  return new Promise(resolvePromise => { setTimeout(resolvePromise, ms); });
}

export async function waitFor(label, probe, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const value = probe();
      if (value !== undefined && value !== null && value !== false) return value;
    } catch {
      // DOM may be mid-update; retry until deadline.
    }
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
    await sleep(10);
  }
}

function catalogExecutor(state) {
  return command => {
    if (command.args[0] === "ls") return { status: 0, stderr: "", stdout: JSON.stringify(state.bots) };
    return { status: 0, stderr: "", stdout: JSON.stringify(state.teams) };
  };
}

function valueOf(args, flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

export function previewOutput(args) {
  const isTeam = args.includes("--team");
  const target = args[0] === "task" ? args[2] : args[1];
  const mode = valueOf(args, "--mode") ?? (target === "alpha" ? "ro" : "rw");
  return JSON.stringify({
    home: valueOf(args, "--home"),
    cwd: valueOf(args, "--cwd"),
    mode,
    terminalName: valueOf(args, "--name") ?? `auto-${target}`,
    scope: valueOf(args, "--scope") ?? null,
    taskId: valueOf(args, "--task-id") ?? null,
    bot: { name: isTeam ? "beta" : target, role: isTeam ? "lead" : "", dir: "/secret/bot" },
    ...(isTeam ? { team: { team: target, role: "lead", bot: "beta", runId: "run-abc", spawn: ["worker"] } } : {}),
    launch: { cli: "pi", model: "model-x", thinking: "high", matchedBy: "default" },
    cliCommand: { cmd: "/secret/bin/pi", trust: { effective: "always" } },
  });
}

export function receiptFor(args, terminal, watcher = null) {
  const isTeam = args.includes("--team");
  const target = args[0] === "task" ? args[2] : args[1];
  const mode = valueOf(args, "--mode") ?? (target === "alpha" ? "ro" : "rw");
  return JSON.stringify({
    ok: true,
    target: terminal,
    watcher,
    name: valueOf(args, "--name") ?? `auto-${target}`,
    mode,
    cwd: valueOf(args, "--cwd"),
    bot: isTeam ? "beta" : target,
    role: isTeam ? "lead" : null,
    launch: { cli: "pi", provider: null, model: "model-x", thinking: null },
    team: isTeam ? target : null,
    runId: isTeam ? "run-abc" : null,
    scope: valueOf(args, "--scope") ?? null,
  });
}

export async function createOfflineUi(t, options = {}) {
  const { root, home: homeDir } = boardFixture(t);
  mkdirSync(join(root, "work"), { recursive: true });
  const work = realpathSync(join(root, "work"));
  const home = realpathSync(homeDir);
  mkdirSync(join(work, ".herdr-bots"), { recursive: true });
  mkdirSync(join(work, "src", "nested"), { recursive: true });
  mkdirSync(join(work, "docs"), { recursive: true });
  mkdirSync(join(work, "node_modules", "pkg"), { recursive: true });
  writeFileSync(join(work, "src", "index.ts"), "export const hello = 'world';\nexport const count = 1;\n");
  writeFileSync(join(work, "src", "nested", "deep.ts"), "export const deep = 42;\n");
  writeFileSync(join(work, "docs", "guide.md"), "# Guide\n\nInitial content.\n");
  writeFileSync(join(work, "readme.md"), "# Readme\n\nSome docs.\n");
  writeFileSync(join(work, "node_modules", "pkg", "index.js"), "module.exports = 1;\n");
  if (options.tree) {
    for (let index = 0; index < 96; index += 1) {
      writeFileSync(join(work, `bulk-${String(index).padStart(3, "0")}.txt`), `bulk ${index}\n`);
    }
  }

  const fake = installFakeHc(root);
  const serverEnv = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
  });
  fake.update(state => {
    state.terminals.push(
      {
        address: "t9911", name: "ql-beta", agent: "pi", cwd: work, state: "live",
        status: { app: "pi", state: "done" }, cols: 80, rows: 24, labels: { kind: "agent", bot: "beta", mode: "rw" },
      },
      {
        address: "t9922", name: "ql-team", agent: "pi", cwd: work, state: "live",
        status: { app: "pi", state: "done" }, cols: 80, rows: 24, labels: { kind: "agent", team: "crew" },
      },
      {
        address: "t9933", name: "ql-alpha", agent: "pi", cwd: work, state: "live",
        status: { app: "pi", state: "done" }, cols: 80, rows: 24, labels: { kind: "agent", bot: "alpha", mode: "ro" },
      },
      {
        address: "t9990", name: "watcher-one", agent: "node", cwd: work, state: "live",
        status: null, cols: 80, rows: 24, labels: { kind: "watcher", target: "t9922" },
      },
    );
  });
  const catalogState = {
    bots: [
      { name: "alpha", description: "Alpha reader", mode: "ro", source: "shared", spawn: "forbidden" },
      { name: "beta", description: "Beta writer", mode: "rw", source: "shared", spawn: "allowed" },
    ],
    teams: [
      {
        name: "crew",
        description: "Crew team",
        leader: "lead",
        roles: { lead: { bot: "beta", mode: "rw", spawn: ["worker"] }, worker: { bot: "alpha", mode: "ro", spawn: [] } },
      },
    ],
  };

  const launchCalls = [];
  const { controller, info } = await startController(t, {
    sessionProvider: createSessionProvider(),
    home: work,
    hcEnabled: true,
    env: serverEnv,
    ...(options.fsWatchLimit !== undefined ? { fsWatchLimit: options.fsWatchLimit } : {}),
    ...(options.fsWatchSupported !== undefined ? { fsWatchSupported: options.fsWatchSupported } : {}),
    ...(options.fsWatchOverflowThreshold !== undefined ? { fsWatchOverflowThreshold: options.fsWatchOverflowThreshold } : {}),
    ...(options.fsTreeLimit !== undefined ? { fsTreeLimit: options.fsTreeLimit } : {}),
    catalogExecutor: catalogExecutor(catalogState),
    launchExecutor: command => {
      const args = [...command.args];
      const handler = args[0] === "task" && args[1] === "run";
      if (!handler && args[0] !== "launch") throw new Error(`Unexpected launch command: ${args[0]}`);
      const phase = args.includes("--preview") ? "preview" : "run";
      const target = handler ? args[2] : args[1];
      launchCalls.push({ phase, target, args });
      if (phase === "preview") return { status: 0, stderr: "", stdout: previewOutput(args) };
      const chosen = options.launchTerminal?.(args.includes("--team") ? "team" : "bot", target);
      const fallback = target === "crew" ? { terminal: "t9922", watcher: "t9990" }
        : target === "alpha" ? { terminal: "t9933", watcher: null }
        : { terminal: "t9911", watcher: null };
      const terminal = chosen?.terminal ?? fallback.terminal;
      if (handler && target === "supervisor") {
        fake.update(state => {
          const entry = state.terminals.find(item => item.address === terminal);
          if (!entry) return;
          entry.cwd = command.cwd;
          entry.labels = { ...entry.labels, kind: "agent", bot: target, role: target, mode: "rw",
            "bots.home": command.home, task: command.env.BOTS_TASK_ID };
        });
      }
      const watcher = chosen ? (chosen.watcher ?? null) : fallback.watcher;
      return { status: 0, stderr: "", stdout: receiptFor(args, terminal, watcher) };
    },
  });
  const register = await fetch(`${info.url}/api/workspaces/register`, {
    method: "POST",
    headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ home: work }),
  });
  assert.equal(register.status, 200);

  const servedJs = await fetch(`${info.url}/app.js`, { headers: { Authorization: `Bearer ${info.token}` } });
  assert.equal(servedJs.status, 200);
  const appJs = await servedJs.text();
  assert.equal(appJs, readFileSync(join(PACKAGED_ASSETS, "app.js"), "utf8"));
  const servedIndex = await fetch(`${info.url}/`, { headers: { Authorization: `Bearer ${info.token}` } });
  assert.equal(servedIndex.status, 200);
  const html = await servedIndex.text();
  assert.ok(html.includes("app-root"));
  const servedCss = await fetch(`${info.url}/styles.css`, { headers: { Authorization: `Bearer ${info.token}` } });
  assert.equal(servedCss.status, 200);
  assert.equal(await servedCss.text(), readFileSync(join(PACKAGED_ASSETS, "styles.css"), "utf8"));

  const viewport = {
    ...(options.viewportWidth !== undefined ? { viewportWidth: options.viewportWidth } : {}),
    ...(options.viewportHeight !== undefined ? { viewportHeight: options.viewportHeight } : {}),
  };
  async function mountBrowser(storage) {
    const browser = createBrowserEnv({ baseUrl: info.url, token: info.token, appJs, html, storage, beforeRequest: options.beforeRequest, ...viewport });
    onBoardCleanup(t, () => browser.close());
    // In-flight requests can finish after close and restart transcript polling or SSE reconnects.
    for (const name of ["setTimeout", "setInterval"]) {
      const schedule = browser.timers[name];
      const whileOpen = (...args) => browser.document.defaultView === null ? 0 : schedule(...args);
      browser.timers[name] = whileOpen;
      browser.globals[name] = whileOpen;
      browser.window[name] = whileOpen;
    }
    await mountApp(browser);
    return browser;
  }
  const browser = await mountBrowser();
  const fixture = {
    root, home, work, info, controller, fake, env: browser, launchCalls, catalogState, storage: browser.storage,
    remount: async () => {
      fixture.env.close();
      fixture.env = await mountBrowser(browser.storage);
      return fixture.env;
    },
  };
  return fixture;
}

export function findRow(env, path) {
  return env.findByAttribute("data-fs-path", path);
}

export function findRowText(env, text) {
  return env.findAll(env.root, element => element.hasAttribute("data-fs-path") && element.textContent.includes(text))[0] ?? null;
}

export async function clickText(env, text, selector = "button") {
  const button = await waitFor(`clickable ${text}`, () =>
    env.findAll(env.root, element => element.localName === selector && element.textContent.includes(text)).at(0));
  env.click(button);
  return button;
}

export async function openFilesView(env) {
  if (!env.findByAttribute("role", "tree")) {
    const workspaceNav = await waitFor("workspace nav button", () =>
      env.findAll(env.root, element => element.hasAttribute("data-workspace-nav")).at(0));
    env.click(workspaceNav);
    const filesTab = await waitFor("workspace files tab", () =>
      env.findByAttribute("data-workspace-tab", "files"));
    env.click(filesTab);
  }
  await waitFor("files tree", () => env.findByAttribute("role", "tree"));
  await waitFor("root tree entries", () =>
    env.findAll(env.root, element => element.hasAttribute("data-fs-path")).length > 0);
  return env.findByAttribute("role", "tree");
}

export async function expandRow(env, path) {
  const row = await waitFor(`row ${path}`, () => findRow(env, path));
  env.click(row.querySelector('[role="treeitem"]') ?? row);
  return row;
}

export function treePaths(env) {
  return env.findAll(env.root, element => element.hasAttribute("data-fs-path"))
    .map(element => element.getAttribute("data-fs-path"));
}
