import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController, type CreateBoardServerOptions } from "../dist/board/server/index.js";
import { initBot, setupHome } from "../dist/runner/index.js";

import { collectWorkspaceCatalog } from "../dist/board/store/catalog.js";

interface CatalogBotRow {
  name: string;
  description: string;
  mode: string;
  source: string;
  spawn: string;
}

interface CatalogTeamRow {
  name: string;
  description: string;
  leader: string;
  roles: Array<{ name: string; bot: string; mode: string; spawn: string[] }>;
}

interface CatalogPayload {
  home: string;
  bots: CatalogBotRow[];
  teams: CatalogTeamRow[];
  launches: string[];
  worktrees: string[];
  issues?: Array<{ source: string; message: string }>;
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-catalog-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  return { root, home };
}

function writeTeam(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "teams", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "team.jsonc"), JSON.stringify(spec, null, 2));
}

function writeLaunches(home: string, local: Record<string, unknown>, base?: Record<string, unknown>) {
  const meta = join(home, ".herdr-bots");
  if (base) writeFileSync(join(meta, "base.jsonc"), JSON.stringify(base, null, 2));
  writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({
    $schema: "./runtime/schemas/config.schema.json",
    ...(base ? { extends: "./base.jsonc" } : {}),
    ...local,
  }, null, 2));
}

async function startServer(t: TestContext, options: CreateBoardServerOptions) {
  const controller: BoardServerController = createBoardServer({
    host: "127.0.0.1", port: 0, hcEnabled: false, ...options,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return info;
}

async function requestCatalog(
  info: { url: string; token: string },
  query: string,
  init: RequestInit = {},
) {
  const headers = new Headers(init.headers);
  if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${info.token}`);
  return fetch(`${info.url}/api/workspace/catalog${query}`, { ...init, headers });
}

test("workspace catalog retains child team references alongside role names", async t => {
  const { home } = fixture(t);
  const lead = { bot: "owner", mode: "rw", spawn: ["worker", "team:child-1"] };
  const worker = { bot: "helper", mode: "ro", spawn: ["team:review"] };
  const roles = { lead, worker, invalid: { ...lead, spawn: ["team:"] } };
  const teams = [{ name: "parent", leader: "lead", roles }];
  const catalog = await collectWorkspaceCatalog(home, {
    executor: ({ args }) => ({ status: 0, stdout: JSON.stringify(args[0] === "team" ? teams : []), stderr: "" }),
  });
  assert.deepEqual(catalog.teams.map(team => team.name), ["parent"]);
  assert.deepEqual(catalog.teams[0].roles, [{ name: "lead", ...lead }, { name: "worker", ...worker }]);
});

test("workspace catalog returns declared bots, teams, launches and controlled worktrees via the packaged CLI", async t => {
  const { root, home } = fixture(t);
  initBot("beta", { homeOpts: home, callerCwd: home, mode: "rw", spawn: true, description: "Beta writer" });
  initBot("alpha", { homeOpts: home, callerCwd: home, mode: "ro", spawn: false, description: "Alpha reader" });
  initBot("local-one", { homeOpts: home, callerCwd: home, local: true, description: "Local helper" });
  writeTeam(home, "squad", {
    description: "Squad team",
    leader: "lead",
    roles: {
      lead: { bot: "beta", spawn: ["worker"] },
      worker: { bot: "alpha" },
    },
  });
  mkdirSync(join(home, ".worktrees", "feature-b"), { recursive: true });
  mkdirSync(join(home, ".worktrees", "feature-a"), { recursive: true });
  writeFileSync(join(home, ".worktrees", "notes.txt"), "not a directory");
  const outside = join(root, "outside");
  mkdirSync(outside);
  symlinkSync(outside, join(home, ".worktrees", "escape"));
  const inside = join(home, "inside-target");
  mkdirSync(inside);
  symlinkSync(inside, join(home, ".worktrees", "inside-link"));
  writeLaunches(home, {
    launches: {
      zeta: { cli: "pi", env: { API_TOKEN: "alpha-token-7f3c" } },
      alpha: { cli: "pi" },
    },
  }, {
    launches: {
      shared: { cli: "pi" },
      alpha: { cli: "pi", model: "base-model" },
    },
  });

  const info = await startServer(t, { home });
  const unauthorized = await fetch(`${info.url}/api/workspace/catalog?home=${encodeURIComponent(home)}`);
  assert.equal(unauthorized.status, 401);

  const response = await requestCatalog(info, `?home=${encodeURIComponent(home)}`);
  const text = await response.text();
  assert.equal(response.status, 200, text);
  assert.equal(text.includes("alpha-token-7f3c"), false, "catalog response must not leak env values");
  assert.equal(text.includes("API_TOKEN"), false, "catalog response must not expose env keys");
  const catalog = JSON.parse(text) as CatalogPayload;
  assert.equal(catalog.home, home);
  assert.deepEqual(catalog.bots, [
    { name: "alpha", description: "Alpha reader", mode: "ro", source: "shared", spawn: "forbidden" },
    { name: "beta", description: "Beta writer", mode: "rw", source: "shared", spawn: "allowed" },
    { name: "local-one", description: "Local helper", mode: "rw", source: "local", spawn: "forbidden" },
  ]);
  assert.deepEqual(catalog.teams, [{
    name: "squad",
    description: "Squad team",
    leader: "lead",
    roles: [
      { name: "lead", bot: "beta", mode: "rw", spawn: ["worker"] },
      { name: "worker", bot: "alpha", mode: "ro", spawn: [] },
    ],
  }]);
  assert.deepEqual(catalog.launches, ["alpha", "shared", "zeta"]);
  assert.deepEqual(catalog.worktrees, [
    home,
    join(home, ".worktrees", "feature-a"),
    join(home, ".worktrees", "feature-b"),
    join(home, ".worktrees", "inside-link"),
  ]);
  assert.ok(!catalog.worktrees.some(entry => entry.includes("escape")), "escaping worktree symlink must be excluded");
  assert.ok(!catalog.worktrees.some(entry => entry.includes("notes.txt")), "non-directory entries must be excluded");
  assert.equal(catalog.issues, undefined);

  const wrongMethod = await requestCatalog(info, `?home=${encodeURIComponent(home)}`, { method: "POST", body: "{}" });
  assert.equal(wrongMethod.status, 405);
});

test("workspace catalog rejects missing and unregistered homes and serves registered secondary workspaces", async t => {
  const { home } = fixture(t);
  const other = join(home, "..", "other-workspace");
  mkdirSync(other, { recursive: true });
  const info = await startServer(t, { home });

  assert.equal((await requestCatalog(info, "")).status, 400);
  assert.equal((await requestCatalog(info, "?home=")).status, 400);
  assert.equal((await requestCatalog(info, "?home=%20")).status, 400);
  assert.equal((await requestCatalog(info, "?home=%00")).status, 400);
  assert.equal((await requestCatalog(info, `?home=${encodeURIComponent(join(home, "missing"))}`)).status, 404);

  const unregistered = await requestCatalog(info, `?home=${encodeURIComponent(other)}`);
  assert.ok([403, 404].includes(unregistered.status), `unexpected status ${unregistered.status}`);

  const register = await fetch(`${info.url}/api/workspaces/register`, {
    method: "POST",
    headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ home: other }),
  });
  assert.equal(register.status, 200);
  const registered = await requestCatalog(info, `?home=${encodeURIComponent(other)}`);
  assert.equal(registered.status, 200);
  const payload = await registered.json() as CatalogPayload;
  assert.equal(payload.home, other);
  assert.deepEqual(payload.bots, []);
  assert.deepEqual(payload.teams, []);
  assert.deepEqual(payload.launches, []);
  assert.deepEqual(payload.worktrees, [other]);

  rmSync(other, { recursive: true, force: true });
  const vanished = await requestCatalog(info, `?home=${encodeURIComponent(other)}`);
  assert.equal(vanished.status, 404);
});

test("workspace catalog supports an injected read-only executor and sanitizes its output", async t => {
  const { home } = fixture(t);
  writeLaunches(home, { launches: { nightly: { cli: "pi", env: { SECRET_KEY: "launch-secret-91bb" } } } });
  const calls: Array<{ args: string[]; home: string; cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number }> = [];
  const info = await startServer(t, {
    home,
    env: {
      PATH: process.env.PATH,
      KEEP_ME: "visible",
      BOTS_BOARD_URL: "http://127.0.0.1:4317/?token=board-secret-token-42",
      HC_TERMINAL_ID: "t-parent",
      HERDR_BOTS_HOME: "/somewhere/else",
    },
    catalogExecutor: async command => {
      calls.push({
        args: [...command.args], home: command.home, cwd: command.cwd, env: command.env, timeoutMs: command.timeoutMs,
      });
      if (command.args[0] === "ls") {
        return {
          status: 0,
          stderr: "",
          stdout: JSON.stringify([
            { name: "alpha", description: "Injected alpha", mode: "ro", source: "shared", spawn: "forbidden", dir: "/secret/path", launch: "pi/secret", env: { TOKEN: "output-secret-c0de" } },
            { name: "Bad Name", mode: "rw", source: "shared", spawn: "allowed" },
            { name: "beta", description: "Injected beta", mode: "rw", source: "local", spawn: "allowed" },
          ]),
        };
      }
      return {
        status: 0,
        stderr: "",
        stdout: JSON.stringify([{
          name: "crew",
          description: "Injected crew",
          leader: "lead",
          dir: "/secret/team/path",
          source: "shared",
          roles: {
            lead: { bot: "alpha", mode: "ro", spawn: ["worker"], skills: ["secret-skill"], tools: ["secret-tool"] },
            worker: { bot: "beta", mode: "rw", spawn: [], roleSkills: ["secret"], env: { TOKEN: "role-secret-77aa" } },
          },
        }]),
      };
    },
  });

  const response = await requestCatalog(info, `?home=${encodeURIComponent(home)}`);
  const text = await response.text();
  assert.equal(response.status, 200, text);
  for (const forbidden of ["/secret/path", "/secret/team/path", "secret-skill", "secret-tool", "launch-secret-91bb", "board-secret-token-42", "output-secret-c0de", "role-secret-77aa", "/somewhere/else", "http://127.0.0.1:4317"]) {
    assert.equal(text.includes(forbidden), false, `catalog response must not include ${forbidden}`);
  }
  const catalog = JSON.parse(text) as CatalogPayload;
  assert.deepEqual(catalog.bots, [
    { name: "alpha", description: "Injected alpha", mode: "ro", source: "shared", spawn: "forbidden" },
    { name: "beta", description: "Injected beta", mode: "rw", source: "local", spawn: "allowed" },
  ]);
  assert.deepEqual(catalog.teams, [{
    name: "crew",
    description: "Injected crew",
    leader: "lead",
    roles: [
      { name: "lead", bot: "alpha", mode: "ro", spawn: ["worker"] },
      { name: "worker", bot: "beta", mode: "rw", spawn: [] },
    ],
  }]);
  assert.deepEqual(catalog.launches, ["nightly"]);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(call => call.args), [
    ["ls", "--json", "--home", home],
    ["team", "ls", "--json", "--home", home],
  ]);
  for (const call of calls) {
    assert.equal(call.home, home);
    assert.equal(call.cwd, home);
    assert.ok(call.timeoutMs > 0);
    assert.equal(call.env.BOTS_BOARD_URL, undefined);
    assert.equal(call.env.HC_TERMINAL_ID, undefined);
    assert.equal(call.env.HERDR_BOTS_HOME, undefined);
    assert.equal(call.env.KEEP_ME, "visible");
    assert.equal(call.env.PATH, process.env.PATH);
  }
});

test("workspace catalog isolates concurrent workspace requests and tolerates malformed declarations", async t => {
  const { home } = fixture(t);
  const second = join(home, "..", "second-workspace");
  setupHome({ homeDir: second });
  const info = await startServer(t, {
    home,
    catalogExecutor: async command => {
      await new Promise(resolvePromise => setTimeout(resolvePromise, command.home === second ? 25 : 5));
      if (command.args[0] === "ls") {
        return {
          status: 0,
          stderr: "",
          stdout: JSON.stringify([{
            name: command.home === second ? "second-bot" : "first-bot",
            description: "",
            mode: "rw",
            source: "shared",
            spawn: "forbidden",
          }]),
        };
      }
      return { status: 0, stderr: "", stdout: "[]" };
    },
  });

  const register = await fetch(`${info.url}/api/workspaces/register`, {
    method: "POST",
    headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ home: second }),
  });
  assert.equal(register.status, 200);
  const [firstResponse, secondResponse] = await Promise.all([
    requestCatalog(info, `?home=${encodeURIComponent(home)}`),
    requestCatalog(info, `?home=${encodeURIComponent(second)}`),
  ]);
  const first = await firstResponse.json() as CatalogPayload;
  const secondPayload = await secondResponse.json() as CatalogPayload;
  assert.equal(first.home, home);
  assert.deepEqual(first.bots.map(bot => bot.name), ["first-bot"]);
  assert.equal(secondPayload.home, second);
  assert.deepEqual(secondPayload.bots.map(bot => bot.name), ["second-bot"]);

  const broken = join(home, "..", "broken-workspace");
  setupHome({ homeDir: broken });
  writeFileSync(join(broken, ".herdr-bots", "config.local.jsonc"), "{ \"launches\": ");
  const brokenInfo = await startServer(t, { home: broken });
  const brokenResponse = await requestCatalog(brokenInfo, `?home=${encodeURIComponent(broken)}`);
  const brokenText = await brokenResponse.text();
  assert.equal(brokenResponse.status, 200, brokenText);
  const brokenCatalog = JSON.parse(brokenText) as CatalogPayload;
  assert.deepEqual(brokenCatalog.bots, []);
  assert.deepEqual(brokenCatalog.teams, []);
  assert.deepEqual(brokenCatalog.launches, []);
  assert.deepEqual(brokenCatalog.worktrees, [broken]);
  assert.ok(brokenCatalog.issues?.some(issue => issue.source === "bots"));
  assert.ok(brokenCatalog.issues?.some(issue => issue.source === "launches"));
});

test("workspace catalog degrades when the injected executor fails without echoing stderr secrets", async t => {
  const { home } = fixture(t);
  const info = await startServer(t, {
    home,
    catalogExecutor: command => {
      if (command.args[0] === "ls") {
        return { status: 1, stdout: "", stderr: "failure stderr-secret-55ff" };
      }
      return { status: 0, stdout: "{ not json", stderr: "" };
    },
  });
  const response = await requestCatalog(info, `?home=${encodeURIComponent(home)}`);
  const text = await response.text();
  assert.equal(response.status, 200, text);
  assert.equal(text.includes("stderr-secret-55ff"), false);
  const catalog = JSON.parse(text) as CatalogPayload;
  assert.deepEqual(catalog.bots, []);
  assert.deepEqual(catalog.teams, []);
  assert.equal(catalog.issues?.length, 2);
  assert.deepEqual(catalog.issues?.map(issue => issue.source).sort(), ["bots", "teams"]);
  assert.ok(catalog.issues?.every(issue => !issue.message.includes("stderr-secret-55ff")));
  assert.equal(realpathSync(home), realpathSync(catalog.worktrees[0]));
});
