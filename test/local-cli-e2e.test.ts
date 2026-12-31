import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readJsoncFile } from "@herdr-bots/bots/workspace";
import { launchEnvironment } from "@herdr-bots/bots/config";
import { hcBinary as hc, launchHomeFixture, smokeWorkspace } from "./support/local-cli.ts";

for (const scenario of ["handoff", "blocked", "early exit", "silent success", "dispatch failure", "resume", "resume direct", "startup timeout", "exit while blocked"]) {
  test(`async delivery returns before readiness and handles ${scenario}`, {
    skip: hc ? false : "hc is absent from PATH",
  }, (t) => {
    const { home, meta, entry, bots, target, options } = smokeWorkspace(t);
    const name = `hb-async-${randomUUID().slice(0, 12)}`;
    const ready = join(target, "ready");
    const result = join(target, "result.md");
    const blocked = join(target, "blocked.md");
    const fixture = join(target, "agent.cjs");
    writeFileSync(fixture, `
      const fs = require("node:fs");
      const status = state => process.stdout.write("\\x1b]7501;state=" + state + ":app=fixture\\x07");
      // 就绪信号只涉及一个文件，使用 stat 轮询以适应共享主机的 inotify 配额。
      fs.watchFile("ready", { interval: 25 }, check);
      function check() {
        if (!fs.existsSync("ready")) return;
        fs.unwatchFile("ready", check);
        if (["early exit", "dispatch failure"].includes("${scenario}")) process.exit(1);
        const needsInput = ${JSON.stringify(["resume", "resume direct", "startup timeout", "exit while blocked"].includes(scenario))};
        process.stdin.on("data", data => {
          if (needsInput && data.toString().includes("continue-startup")) {
            if ("${scenario}" === "exit while blocked") process.exit(1);
            status("idle");
            status("idle");
            return;
          }
          if (!data.toString().includes("[TASK]")) return;
          status("working");
          if ("${scenario}" === "blocked") {
            status("blocked");
            return;
          }
          fs.appendFileSync("result.md", data);
          status("done");
        });
        status(needsInput ? "blocked" : "idle");
      }
      check();
    `);
    writeFileSync(join(meta, "adapters/smoke.mjs"), `export default {
      name: "smoke", binary: process.execPath, capabilities: [],
      build: () => ({ args: [${JSON.stringify(fixture)}] })
    }`);
    const direct = ["silent success", "dispatch failure", "resume direct"].includes(scenario);
    const teamLaunch = scenario === "silent success";
    if (teamLaunch) bots("team", "init", "delivery", "--bot", "helper");
    const prefix = teamLaunch ? ["team"] : [];
    const args = [teamLaunch ? "delivery" : "helper", "--cwd", target, "--bg", "--async", "--name", name, "--task", "check delivery",
      "--scope", "async-smoke"];
    if (scenario === "startup timeout") args.push("--blocked-timeout", "1");
    const ids = [name];
    try {
      if (direct) {
        // 隔离接收回报的终端，避免测试消息打进使用者的会话。
        const parent = JSON.parse(execFileSync("hc", ["run", "--bg", "--no-notify", "--json", "--",
          process.execPath, "-e", "process.stdin.resume()"], options)).address;
        ids.push(parent);
        options.env.HC_TERMINAL_ID = parent;
      } else args.push("--watch", result, "--watch", blocked);
      const preview = JSON.parse(bots(...prefix, "resolve", ...args, "--json"));
      const previewText = spawnSync(process.execPath, [entry, ...prefix, "resolve", ...args], {
        cwd: home, env: options.env, encoding: "utf8", timeout: 45000,
      });
      assert.equal(previewText.status, 0, previewText.stderr || previewText.stdout);
      assert.match(previewText.stdout, direct ? /auto-remove \(--rm\)/ : /retained \(--watch\)/);
      assert.match(preview.taskEnvelope, /Session rules: .*bots exec -- <cmd>/);
      assert.deepEqual(preview.watcher.files, direct ? [] : [result, blocked]);
      assert.equal(preview.watcher.notifyOnFailure, direct ? options.env.HC_TERMINAL_ID : undefined);
      assert.equal(existsSync(join(meta, "runtime", "bin")), false);
      const receipt = JSON.parse(bots(...prefix, "run", ...args, ...(direct ? ["--json"] : [])));
      ids.unshift(receipt.watcher);
      assert.equal(receipt.delivery, "pending");
      assert.equal(existsSync(result), false);
      const get = id => JSON.parse(execFileSync("hc", ["get", id, "--json"], options));
      if (direct) {
        const { labels } = get(receipt.target);
        assert.equal(receipt.scope, "async-smoke");
        assert.equal(receipt.owner, options.env.HC_TERMINAL_ID);
        assert.equal(receipt.bot, "helper");
        assert.equal(receipt.role, labels.role);
        assert.equal(receipt.mode, labels.mode);
        assert.equal(receipt.team, labels.team ?? null);
        assert.equal(receipt.runId, labels.run ?? null);
        if (teamLaunch) {
          assert.equal(receipt.team, "delivery");
          assert.notEqual(receipt.runId, preview.team.runId);
          assert.equal(receipt.runId, get(receipt.watcher).labels.run);
        }
        assert.equal(receipt.launch.cli, "smoke");
        assert.ok(!Object.hasOwn(receipt, "route"));
        assert.equal(new Date(receipt.queuedAt).toISOString(), receipt.queuedAt);
        assert.doesNotMatch(JSON.stringify(receipt), /check delivery|childEnvVars|taskEnvelope|sourceFile/);
      } else {
        assert.deepEqual(Object.keys(receipt).sort(), ["delivery", "files", "target", "watcher"]);
      }
      assert.equal(get(receipt.watcher).labels.target, receipt.target);
      assert.equal(get(receipt.watcher).labels.kind, "watcher");
      assert.equal(get(receipt.watcher).notify, !direct);
      assert.equal(preview.watcher.blockedTimeout, scenario === "startup timeout" ? 1 : 300);
      writeFileSync(ready, "go");
      if (["resume", "resume direct", "exit while blocked"].includes(scenario)) {
        execFileSync("hc", ["wait", receipt.watcher, "--output", "delivery=blocked", "--timeout", "10", "--json"], options);
        assert.equal(get(receipt.target).labels.delivery, "blocked");
        assert.equal(existsSync(result), false);
        // 模拟操作者在测试程序中解除阻塞，产品 watcher 不回答确认框。
        execFileSync("hc", ["send", receipt.target, "continue-startup", "--force"], options);
      }
      const completion = JSON.parse(execFileSync("hc", ["wait", receipt.watcher, "--timeout", "30", "--json"], options));
      if (direct) {
        const failure = scenario === "dispatch failure";
        assert.equal(completion.exit_code, failure ? 1 : 0, JSON.stringify(completion));
        const screen = execFileSync("hc", ["read", ids.at(-1)!], options);
        assert.equal(screen.includes("[DISPATCH]"), failure, screen);
        if (failure) {
          assert.match(screen, /reason=[^\n]+/);
          assert.ok(screen.includes(`target=${receipt.target}`), screen);
          assert.ok(screen.includes(`Inspect hc get/read ${receipt.target}`), screen);
        } else {
          assert.equal(get(receipt.target).labels.delivery, "sent");
          assert.equal(get(receipt.target).labels["bots.inbox_seq"], "1");
        }
        const goneDeadline = Date.now() + 15000;
        let gone = false;
        while (Date.now() < goneDeadline) {
          gone = spawnSync("hc", ["get", receipt.watcher, "--json"], options).status !== 0;
          if (gone) break;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
        }
        assert.equal(gone, true, `pure-delivery watcher ${receipt.watcher} must auto-remove`);
        return;
      }
      assert.equal(get(receipt.watcher).state, "finished");
      if (scenario !== "handoff" && scenario !== "resume") {
        assert.equal(completion.exit_code, 1, JSON.stringify(completion));
        assert.equal(existsSync(result), false);
        assert.equal(get(receipt.target).labels.delivery, scenario === "blocked" ? "sent" : "failed");
        return;
      }
      assert.equal(completion.exit_code, 0, JSON.stringify(completion));
      assert.match(readFileSync(result, "utf8"), /check delivery/);
      assert.equal(readFileSync(result, "utf8").split("bots exec -- <cmd>").length, 2);
      assert.equal(readFileSync(result, "utf8").split("[TASK]").length, 2);
      assert.equal(get(receipt.target).labels.delivery, "sent");
      assert.throws(() => bots("resolve", ...args), /already exists/);
    } catch (error) {
      for (const id of ids) t.diagnostic(spawnSync("hc", ["read", id], options).stdout || "No terminal output");
      throw error;
    } finally {
      for (const id of ids) {
        spawnSync("hc", ["kill", id], options);
        spawnSync("hc", ["rm", id], options);
      }
    }
  });
}

test("sync --bg task delivery initializes inbox_seq and --reply-to records a label without changing owner", {
  skip: hc ? false : "hc is absent from PATH",
}, (t) => {
  const { meta, entry, bots, target, options } = smokeWorkspace(t);
  const suffix = randomUUID().slice(0, 10);
  const script = join(target, "sync-agent.cjs");
  const output = join(target, "sync-task.txt");
  writeFileSync(script, `
    const fs = require("node:fs");
    process.stdout.write("\x1b]7501;state=idle:app=fixture\x07");
    process.stdin.on("data", data => fs.appendFileSync(process.argv[2], data.toString()));
    process.stdin.resume();
  `);
  writeFileSync(join(meta, "adapters/smoke.mjs"), `export default {
    name: "smoke", binary: process.execPath, capabilities: [],
    build: ({ context }) => ({ args: [${JSON.stringify(script)}, ${JSON.stringify(output)}, context.promptFiles[0].path] })
  }`);
  const spawnIdle = (label: string) => {
    const id = `hb-sync-${label}-${suffix}`;
    const created = JSON.parse(execFileSync("hc", ["run", "--bg", "--no-parent", "--no-notify", "--json",
      "--name", id, "--", process.execPath, "-e", "process.stdin.resume()"], options));
    return { id, address: created.address as string };
  };
  const owner = spawnIdle("owner");
  const reply = spawnIdle("reply");
  const name = `hb-sync-agent-${suffix}`;
  try {
    options.env.HC_TERMINAL_ID = owner.address;
    const rejected = spawnSync(process.execPath, [entry, "resolve", "helper", "--cwd", target,
      "--reply-to", reply.address], options);
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /--reply-to requires --bg/);
    const preview = JSON.parse(bots("resolve", "helper", "--cwd", target, "--bg",
      "--reply-to", reply.address, "--task", "sync task body", "--json"));
    assert.equal(preview.replyTo, reply.address);
    assert.ok(preview.hcCommand.args.includes(`owner=${owner.address}`));
    assert.ok(preview.hcCommand.args.includes(`reply_to=${reply.address}`));
    assert.match(preview.taskEnvelope, new RegExp(`reply="hc send ${reply.address}"`));
    const asyncPreview = JSON.parse(bots("resolve", "helper", "--cwd", target, "--bg", "--async",
      "--name", `hb-sync-async-${suffix}`, "--reply-to", reply.address, "--task", "async body", "--json"));
    assert.ok(asyncPreview.hcCommand.args.includes(`reply_to=${reply.address}`));
    assert.ok(asyncPreview.watcher.labels.includes(`owner=${owner.address}`));
    assert.equal(asyncPreview.replyTo, reply.address);
    assert.match(asyncPreview.taskEnvelope, new RegExp(`reply="hc send ${reply.address}"`));
    bots("run", "helper", "--cwd", target, "--bg", "--name", name, "--scope", "sync-e2e",
      "--reply-to", reply.address, "--task", "sync task body");
    const delivered = JSON.parse(execFileSync("hc", ["get", name, "--json"], options));
    assert.equal(delivered.labels.owner, owner.address);
    assert.equal(delivered.labels.reply_to, reply.address);
    assert.equal(delivered.labels.scope, "sync-e2e");
    assert.equal(delivered.labels["bots.inbox_seq"], "1");
    const deadline = Date.now() + 15000;
    let received = "";
    while (Date.now() < deadline) {
      try { received = readFileSync(output, "utf8"); } catch { received = ""; }
      if (received.includes("sync task body")) break;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
    assert.match(received, /\[TASK\] scope=sync-e2e \| sync task body/);
  } finally {
    for (const id of [name, owner.id, reply.id]) {
      spawnSync("hc", ["kill", id], options);
      spawnSync("hc", ["rm", id], options);
    }
  }
});

for (const team of [false, true]) {
  test(`hc run --bg propagates the project CLI and ${team ? "team role" : "workspace"} to an external repo`, {
    skip: hc ? false : "hc is absent from PATH",
  }, (t) => {
    const { home, bots, target, repoMemory, options } = smokeWorkspace(t);
    const name = `hb-smoke-${randomUUID().slice(0, 16)}`;
    let launched = false;
    try {
      if (team) bots("team", "init", "smoke", "--bot", "helper");
      const command = team ? ["team", "run", "smoke"] : ["run", "helper"];
      bots(...command, "--bg", "--cwd", target, "--name", name, "--scope", "smoke-bg");
      launched = true;
      const result = JSON.parse(execFileSync("hc", ["wait", name, "--timeout", "30", "--json"], options));
      assert.equal(result.exit_code, 0, JSON.stringify(result));
      assert.equal(readFileSync(join(home, "helper.done"), "utf8"), target);
      if (team) assert.match(readFileSync(join(home, "team.done"), "utf8"), /^smoke:leader:[0-9a-f-]{36}$/);
      assert.equal(readFileSync(repoMemory, "utf8"), "repo memory from helper");
    } catch (err) {
      t.diagnostic(spawnSync("hc", ["read", name], options).stdout || "No terminal output");
      throw err;
    } finally {
      spawnSync("hc", ["kill", name], options);
      const removed = spawnSync("hc", ["rm", name], options);
      if (launched) assert.equal(removed.status, 0, removed.stderr || removed.stdout);
    }
  });
}

test("command, argv and private env reach the hc background target only", {
  skip: hc ? false : "hc is absent from PATH",
}, t => {
  const { home, meta, opts, write, call, json } = launchHomeFixture(t);
  const dir = join(meta, "adapters");
  mkdirSync(dir);
  const agent = join(home, "probe.cjs");
  const evidence = join(home, "evidence.json");
  const secret = "test-" + randomUUID();
  const args = ["one two", "dollar-$X", "a=b", "中文"];
  writeFileSync(agent, `
    const fs = require("node:fs");
    const { execFileSync } = require("node:child_process");
    if (process.env.BOTS_CURRENT_BOT === "reader") {
      const nested = execFileSync("bots", ["run", "coordinator"], { encoding: "utf8" });
      fs.writeFileSync(${JSON.stringify(evidence)}, JSON.stringify({
        value: process.env.HB_PRIVATE_EXAMPLE, args: process.argv.slice(3), nested,
        disabled: process.env.BOTS_NO_BOARD, inherited: process.env.bots_Task_Extra
      }));
    } else process.stdout.write(process.env.HB_PRIVATE_EXAMPLE || "unset");
  `);
  writeFileSync(join(dir, "probe.mjs"), `export default {
    name:"probe", binary:"missing-hb-probe", capabilities:[],
    build({context}) {return {args:[${JSON.stringify(agent)},context.promptFiles[0].path]}}
  }`);
  const readerConfigFile = join(meta, "bots", "reader", "bot.jsonc");
  const readerConfig = readJsoncFile<Record<string, unknown>>(readerConfigFile);
  writeFileSync(readerConfigFile, JSON.stringify({ ...readerConfig, mode: "rw", spawn: true }));
  const launch = { cli: "probe", command: process.execPath };
  write({ defaults: { launch }, bots: { reader: { launch: { ...launch, env: { HB_PRIVATE_EXAMPLE: secret }, args } } } });
  const name = "hb-launch-" + randomUUID().slice(0, 8);
  const flags = ["reader", "--cwd", home, "--bg", "--name", name];
  const p = json("resolve", ...flags);
  assert.equal(p.cliCommand.cmd, process.execPath);
  assert.equal(JSON.stringify(p).includes(secret), false);
  assert.equal(launchEnvironment(p.launch.envSource, {}).HB_PRIVATE_EXAMPLE, secret);
  try {
    opts.env.bots_Task_Extra = "parent";
    call("run", ...flags);
    const res = JSON.parse(execFileSync("hc", ["wait", name, "--timeout", "15", "--json"], opts));
    assert.equal(res.exit_code, 0);
    assert.equal(execFileSync("hc", ["get", name], opts).includes(secret), false);
    assert.deepEqual(JSON.parse(readFileSync(evidence, "utf8")), { value: secret, args, nested: "unset" });
  } finally {
    delete opts.env.bots_Task_Extra;
    for (const action of ["kill", "rm"]) spawnSync("hc", [action, name], opts);
  }
});
