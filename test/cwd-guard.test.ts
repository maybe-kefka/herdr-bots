import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, setupHome } from "@herdr-bots/bots/runner";
import { readTask, writeTask } from "@herdr-bots/collab/storage";
import { createTaskEntry, handoffTaskEntry } from "@herdr-bots/collab/task-service";
import { boardTaskPorts } from "@herdr-bots/board/runner/task-ports";

function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(?:BOTS_|HC_|HERDR_BOTS_)/.test(key)) delete env[key];
  }
  return env;
}

function writeBot(home: string, name: string, spec: Record<string, unknown> = {}) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: false, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-cwd-guard-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  writeBot(home, "helper", { spawn: true });
  writeBot(home, "router", {
    mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    taskHandler: { session: "per-task", capabilities: ["software-dev"] },
  });
  const safe = join(home, "src");
  mkdirSync(safe, { recursive: true });
  return { root, home, safe };
}

test("buildLaunchPlan rejects cwds inside .herdr-bots internal directories including realpaths", async t => {
  const { root, home, safe } = fixture(t);
  const internal: string[] = [];
  for (const name of ["bots", "bots.local", "teams", "teams.local", "runtime"]) {
    const dir = join(home, ".herdr-bots", name, "nested");
    mkdirSync(dir, { recursive: true });
    internal.push(dir);
  }
  internal.push(join(home, ".herdr-bots", "bots"));
  const link = join(root, "link-to-runtime");
  symlinkSync(join(home, ".herdr-bots", "runtime"), link, "junction");
  internal.push(link);
  for (const cwd of internal) {
    await assert.rejects(
      buildLaunchPlan("helper", { homeOpts: home, cwd, env: cleanEnv() }),
      /Refusing cwd .*internal \.herdr-bots directory/,
      cwd,
    );
  }
  for (const cwd of [home, safe, join(home, ".herdr-bots")]) {
    const plan = await buildLaunchPlan("helper", { homeOpts: home, cwd, env: cleanEnv() });
    assert.equal(plan.cwd, cwd);
  }
});

test("launch checks the real ancestor of a missing cwd", async t => {
  const { home, safe } = fixture(t);
  const link = join(home, "link");
  symlinkSync(join(home, ".herdr-bots", "bots"), link, "junction");
  const launch = (cwd: string) => buildLaunchPlan("helper", { homeOpts: home, cwd, env: cleanEnv() });
  await assert.rejects(launch(join(link, "new", "dir")), /internal \.herdr-bots directory/);
  const missing = join(safe, "new", "dir");
  assert.equal((await launch(missing)).cwd, missing);
});

test("launch and tasks reject physical paths beneath a symlinked workspace metadata directory", async t => {
  const { root, home } = fixture(t);
  const meta = join(home, ".herdr-bots");
  const shared = join(root, "shared");
  renameSync(meta, shared);
  symlinkSync(shared, meta, "junction");
  const cwd = join(shared, "bots", "helper");
  for (const path of [cwd, join(shared, "bots"), join(shared, "runtime", "future")]) {
    await assert.rejects(buildLaunchPlan("helper", { homeOpts: home, cwd: path, env: cleanEnv() }),
      /internal \.herdr-bots directory/);
  }
  const catalog = { defaultWorkspace: home, workspaces: [home] };
  await assert.rejects(createTaskEntry({ home, catalog, env: cleanEnv(), hcEnabled: false, ports: boardTaskPorts },
    { title: "Bad cwd", handler: "router", cwd }), /internal \.herdr-bots directory/);
  const caller = join(root, "caller");
  setupHome({ homeDir: caller });
  writeFileSync(join(caller, ".herdr-bots", "config.local.jsonc"), JSON.stringify({ peers: { peer: home } }));
  await assert.rejects(buildLaunchPlan("peer:helper", { homeOpts: caller, cwd, env: cleanEnv() }),
    /internal \.herdr-bots directory/);
  const safe = join(shared, "bots-backup");
  mkdirSync(safe);
  assert.equal((await buildLaunchPlan("helper", { homeOpts: home, cwd: safe, env: cleanEnv() })).cwd, safe);
});

test("task creation and handoff reject cwds inside .herdr-bots internal directories", async t => {
  const { home, safe } = fixture(t);
  const peer = join(home, "peer");
  const shared = join(home, "shared");
  mkdirSync(peer);
  const internal = join(shared, "teams", "crew");
  mkdirSync(internal, { recursive: true });
  symlinkSync(shared, join(peer, ".herdr-bots"), "junction");
  const catalog = { defaultWorkspace: home, workspaces: [home, peer] };
  const executor = () => ({ status: 0, stdout: JSON.stringify({ ok: true, target: "t7001" }), stderr: "" });
  const baseContext = { home, catalog, env: cleanEnv(), hcEnabled: true, executor, source: "cli", ports: boardTaskPorts } as const;

  await assert.rejects(
    createTaskEntry(baseContext, { title: "Bad cwd", handler: "router", cwd: internal }),
    (error: unknown) => {
      assert.match(String(error), /internal \.herdr-bots directory/);
      assert.equal((error as { statusCode?: number }).statusCode, 400);
      return true;
    },
  );
  const created = await createTaskEntry(baseContext, { title: "Safe cwd", handler: "router", cwd: safe });
  assert.equal(created.cwd, safe);
  writeTask(home, { ...readTask(home, created.id), cwd: internal });
  const actor = { kind: "human", label: "test" } as const;
  await assert.rejects(
    handoffTaskEntry({ ...baseContext, env: cleanEnv() }, {
      taskId: created.id, target: "supervisor", actor,
    }),
    (error: unknown) => {
      assert.match(String(error), /internal \.herdr-bots directory/);
      assert.equal((error as { statusCode?: number }).statusCode, 400);
      return true;
    },
  );
});
