import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import * as fc from "fast-check";
import { addOwnerMessage, answerTaskAsk, createTask, openTaskAsk, planHandoffTaskRecord } from "@herdr-bots/collab/tasks";
import { selectDeliveryBatch, type DeliveryCandidate } from "@herdr-bots/collab/delivery";
import { validatePassthroughArgs } from "@herdr-bots/bots/config";
import { enforceStandaloneSpawn, launcherFiles, WINDOWS_LAUNCHER_HELPER } from "@herdr-bots/bots/runner";
import { resolveToolsFromStack } from "@herdr-bots/bots/tools";
import {
  buildContextSubjectStack, buildTeamMember, getBot, initTeam, loadTeam, resolveBotsPaths,
  resolveRepoContext, resolveSkillsFromStack, serializeEffectiveSpawnPolicy,
} from "@herdr-bots/bots/workspace";
import {
  createHcFrameDecoder, decodeResizePayload, encodeHcFrame, encodeResizePayload, HC_FRAME_HEADER_BYTES, HC_FRAME_RESIZE,
} from "@herdr-bots/hc";
import { checkTaskPermission, resolveTaskActor } from "@herdr-bots/collab/permissions";
import { currentTaskOwner, taskOwners } from "@herdr-bots/protocol/tasks";
import { localFixture, writeBot } from "./support/task-handoff.ts";

const runs = { seed: 0x5eed, numRuns: 100 };

test("HC emits each frame exactly when its final byte arrives, across arbitrary chunk boundaries", async () => {
  const frame = fc.record({
    channel: fc.nat(0xffffffff), kind: fc.nat(255),
    payload: fc.uint8Array({ maxLength: 128 }).map(bytes => Buffer.from(bytes)),
  }, { noNullPrototype: true });
  const stream = fc.array(frame, { minLength: 1, maxLength: 12 }).chain(frames => {
    const wire = Buffer.concat(frames.map(({ channel, kind, payload }) => encodeHcFrame(channel, kind, payload)));
    return fc.subarray(Array.from({ length: wire.length }, (_, i) => i))
      .map(cuts => ({ frames, cuts, wire }));
  });
  await fc.assert(fc.property(stream, ({ frames, cuts, wire }) => {
    const decoder = createHcFrameDecoder();
    let start = 0, consumed = 0, index = 0;
    for (const end of [...cuts, wire.length]) {
      for (const decoded of decoder.push(wire.subarray(start, end))) {
        assert.deepEqual(decoded, frames[index++]);
        consumed += HC_FRAME_HEADER_BYTES + decoded.payload.length;
      }
      assert.equal(decoder.pendingBytes(), end - consumed);
      if (index < frames.length) assert.ok(end - consumed < HC_FRAME_HEADER_BYTES + frames[index].payload.length);
      start = end;
    }
    assert.equal(index, frames.length);
    assert.equal(decoder.pendingBytes(), 0);
  }), runs);
});

test("HC resize frames accept unsigned 16-bit dimensions and identify the invalid axis", () => {
  for (const [cols, rows, hex] of [[0, 65535, "0000ffff"], [65535, 0, "ffff0000"], [300, 24, "2c011800"]] as const) {
    const payload = encodeResizePayload(cols, rows);
    assert.equal(payload.toString("hex"), hex);
    const wire = encodeHcFrame(1, HC_FRAME_RESIZE, payload);
    const [frame] = createHcFrameDecoder().push(wire);
    assert.deepEqual(decodeResizePayload(frame.payload), { cols, rows });
  }
  for (const value of [-1, 65536, 0.5, NaN, Infinity, -Infinity]) {
    assert.throws(() => encodeResizePayload(value, 24), new RangeError(`Invalid resize cols: ${value}`));
    assert.throws(() => encodeResizePayload(80, value), new RangeError(`Invalid resize rows: ${value}`));
  }
});

test("spawn rights are the intersection of live and inherited grants for bots and teams", async t => {
  const { home, second } = localFixture(t);
  const targets = ["helper", "reviewer", "team:crew"];
  const none: string[] = [];
  const allowlist = fc.subarray(targets).map(list => ({ policy: list, local: list, remote: false }));
  const unrestricted = { policy: true, local: targets, remote: true };
  const grant = fc.oneof(
    { weight: 4, arbitrary: allowlist },
    fc.constant(unrestricted),
    fc.constant({ policy: "self" as const, local: targets, remote: false }),
    fc.constant({ policy: false, local: none, remote: false }),
    fc.constant({ policy: "global" as const, local: none, remote: false }),
  );
  await fc.assert(fc.property(grant, grant, (live, inherited) => {
    writeBot(home, "caller", { spawn: live.policy });
    const env = {
      BOTS_CURRENT_BOT: "caller",
      BOTS_CURRENT_SPAWN: serializeEffectiveSpawnPolicy({
        callerHome: home, current: inherited.policy, portableExternal: inherited.policy, external: {},
      }),
    };
    for (const targetKey of targets) {
      const spawn = (targetHome: string) => enforceStandaloneSpawn({
        callerHome: home, targetHome, targetKey, targetLabel: targetKey, env,
      });
      if (live.local.includes(targetKey) && inherited.local.includes(targetKey)) spawn(home);
      else assert.throws(() => spawn(home), /Spawn denied/);
      if (live.remote && inherited.remote) spawn(second);
      else assert.throws(() => spawn(second), /Spawn denied/);
    }
  }), { ...runs, numRuns: 40, examples: [[unrestricted, unrestricted]] });
});

test("runtime passthrough allows ordinary arguments and guards managed options at any position", async () => {
  const ordinary = fc.array(fc.constantFrom("--verbose", "--debug", "value with spaces", "--model-name", "✓"));
  const managed = fc.constantFrom("--mode", "--model", "--sandbox", "--tools", "--config", "--approve",
    "--agent-dir", "--append-system-prompt", "--session-dir", "--yolo", "-m", "-na");
  const cliName = fc.constantFrom("pi", "agy", "codex");
  await fc.assert(fc.property(cliName, ordinary, ordinary, managed, fc.boolean(), (cli, left, right, flag, inline) => {
    const validate = (arg: string, ephemeral = false) =>
      validatePassthroughArgs(cli, [...left, arg, ...right], { ephemeral });
    validate("--verbose", true);
    assert.throws(() => validate(inline ? `${flag}=value` : flag), /Managed argument/);
    assert.throws(() => validate("value\0tail"), /NUL/);
    const continuation = cli === "codex" ? "resume" : "-c";
    validate(continuation);
    assert.throws(() => validate(continuation, true), /--ephemeral/);
    if (cli === "codex") assert.throws(() => validate("-c"), /Managed argument/);
  }), runs);
});

test("Windows launchers round-trip Unicode paths and preserve the raw argument tail", async t => {
  const token = fc.constantFrom("a b", "汉字", "100% %pair%", "!bang!", "&", "(", ")", "^", "'", "🙂", "$", "=", "a\\b", "");
  const part = fc.array(token, { maxLength: 10 }).map(tokens => tokens.join(""));
  const argv = fc.array(part, { minLength: 1, maxLength: 8 });
  await fc.assert(fc.property(part, part, argv, (node, cli, args) => {
    const nodePath = "C:\\Program Files\\" + node + "\\node.exe";
    const cliPath = "D:\\Tools\\" + cli + "\\bots.mjs";
    const files = launcherFiles({ platform: "win32", nodePath, cliPath });
    const cmd = files.find(file => file.name === "bots.cmd")?.content;
    const ps = files.find(file => file.name === WINDOWS_LAUNCHER_HELPER)?.content;
    assert.ok(cmd && ps);
    assert.match(cmd + ps, /^[\x00-\x7f]+$/);
    const paths = [...ps.matchAll(/\$(node|cli) = \[Text.Encoding\]::UTF8\.GetString\(\[Convert\]::FromBase64String\('([^']+)'\)\)/g)];
    assert.deepEqual(Object.fromEntries(paths.map(([, key, value]) => [key, Buffer.from(value, "base64").toString()])),
      { node: nodePath, cli: cliPath });
    const invocation = cmd.split("\r\n").find(line => line.includes(`-File "%~dp0${WINDOWS_LAUNCHER_HELPER}"`));
    const pattern = /\[regex\]::Match\(\$commandLine, '([^']+)'\)/.exec(ps)?.[1];
    assert.ok(invocation && pattern);
    const raw = args.map(arg => `"${arg}"`).join(" ");
    const expanded = invocation.replace("%*", () => raw);
    assert.deepEqual(expanded.split(new RegExp(pattern)).slice(1), [" " + raw]);
    assert.match(cmd, /setlocal DisableDelayedExpansion/i);
    assert.ok(ps.includes("[Environment]::CommandLine"));
    assert.ok(ps.includes("$rest = $commandLine.Substring($match.Index + $match.Length)"));
    assert.ok(ps.includes(`$arguments = '"' + $cli + '"'`));
    assert.ok(ps.includes("$arguments = $arguments + ' ' + $rest"));
    assert.ok(ps.includes("$startInfo.Arguments = $arguments"));
  }), runs);

  // Exercise cmd.exe and PowerShell together where the native interpreters are available.
  if (process.platform === "win32") {
    const { root } = localFixture(t);
    const cliPath = join(root, "参数 %pair% probe.mjs");
    writeFileSync(cliPath, "process.stdout.write(JSON.stringify(process.argv.slice(2)))");
    for (const file of launcherFiles({ platform: "win32", nodePath: process.execPath, cliPath })) {
      writeFileSync(join(root, file.name), file.content);
    }
    await fc.assert(fc.property(argv, args => {
      const env: NodeJS.ProcessEnv = { ...process.env, pair: "expanded" };
      const command = ["bots.cmd", ...args.map((arg, i) => {
        if (arg === "") return '""';
        env["PROBE_" + i] = arg;
        return '"%PROBE_' + i + '%"';
      })].join(" ");
      const result = spawnSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/v:off", "/c", command], {
        cwd: root, env, encoding: "utf8", windowsVerbatimArguments: true, timeout: 10000,
      });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), args);
    }), { ...runs, numRuns: 5, examples: [[["", "arg with spaces", "汉字", "!bang!", "a & b", "100% %pair%"]]] });
  }
});

test("handoffs transfer sole authority and only unanswered Asks in the current term keep a task waiting", async () => {
  const home = process.cwd();
  const owner = (epoch: number) => ({
    name: `handler-${epoch}`, workspace: home, session: "per-task" as const, terminalId: `t${epoch}`,
  });
  const initial = createTask({ workspace: home, cwd: home, title: "Review", source: "cli", owner: owner(1) });
  const action = fc.oneof(fc.constantFrom("handoff", "message", "ask"), fc.nat());
  await fc.assert(fc.property(fc.array(action, { minLength: 1, maxLength: 32 }), actions => {
    let task = initial, epoch = 1;
    const pending: { id: string; epoch: number }[] = [];
    function checkState() {
      const active = currentTaskOwner(task);
      assert.deepEqual(taskOwners(task).filter(role => role.active), [active]);
      assert.equal(task.ownerEpoch, epoch);
      assert.equal(active.epoch, epoch);
      assert.equal(active.terminalId, owner(epoch).terminalId);
      const actor = resolveTaskActor(task, { hcTerminalId: owner(epoch).terminalId });
      assert.equal(checkTaskPermission(task, actor, "handoff").ok, true);
      const open = task.timeline.flatMap(event => event.kind === "ask" && event.status === "open" ? [event.itemId] : []);
      assert.deepEqual(open, pending.map(ask => ask.id));
      assert.equal(task.status, pending.some(ask => ask.epoch === epoch) ? "waiting" : "working");
    }
    function answer(index: number) {
      const [ask] = pending.splice(index, 1);
      task = answerTaskAsk(task, ask.id);
      checkState();
    }
    checkState();
    for (const [i, event] of actions.entries()) {
      if (event === "handoff") {
        const previous = resolveTaskActor(task, { hcTerminalId: owner(epoch).terminalId });
        task = planHandoffTaskRecord({ task, cwd: home, target: owner(++epoch) });
        assert.equal(checkTaskPermission(task, previous, "handoff").ok, false);
      } else if (event === "message") {
        task = addOwnerMessage(task, "Progress");
      } else if (typeof event === "number" && pending.length) {
        answer(event % pending.length);
        continue;
      } else {
        const id = `ask-${i}`;
        pending.push({ id, epoch });
        task = openTaskAsk(task, id, { home, askerId: currentTaskOwner(task).id });
      }
      checkState();
    }
    while (pending.length) answer(0);
  }), { ...runs, examples: [[["ask", "handoff", "ask", "ask", 0, 1, "message", 0]]] });
});

test("dequeue keeps every active segment in order up to the first delivery fence", async () => {
  const segment = fc.constantFrom("TASK_FOLLOWUP", "BOARD_REPLY", "RESULT", "BLOCKED");
  const fence = fc.constantFrom("unknown", "handoff", "done", "other", "inactive", "ack", "target");
  const current = { id: "a", title: "Review", status: "waiting", ownerEpoch: 3, target: "t1", active: true, pending: true } as const;
  const attempt = { taskId: "a", ownerEpoch: 3, target: "t1", status: "queued", current } as const;
  await fc.assert(fc.property(fc.array(segment, { maxLength: 24 }), fence, (kinds, reason) => {
    const prefix = kinds.map((kind, i): DeliveryCandidate => {
      const item = { ...attempt, id: `d${i}`, eventId: `e${i}` };
      const body = `event_id=e${i} | body ${i}`;
      return kind === "TASK_FOLLOWUP"
        ? { ...item, kind, taskDir: "/a", message: `[TASK_FOLLOWUP] | task=a | task_dir=/a | ${body}` }
        : { ...item, kind, message: `[${kind}] ${body}` };
    });
    const stop = { ...attempt, id: "stop", eventId: "end", kind: "RESULT", message: "private" } as const;
    const barriers: Record<typeof reason, DeliveryCandidate> = {
      unknown: { ...stop, status: "unknown" }, handoff: { ...stop, ownerEpoch: 2 },
      done: { ...stop, current: { ...current, status: "done" } },
      other: { ...stop, taskId: "b", current: { ...current, id: "b" } },
      inactive: { ...stop, current: { ...current, active: false } },
      ack: { ...stop, current: { ...current, pending: false } }, target: { ...stop, target: "t2" },
    };
    const batch = selectDeliveryBatch([...prefix, barriers[reason], { ...stop, id: "later", message: "suffix" }]);
    if (!prefix.length) {
      if (reason === "inactive") assert.equal(batch?.kind, "digest");
      else if (reason === "other") assert.deepEqual(batch, { kind: "send", count: 1, message: "private" });
      else assert.equal(batch, undefined);
      return;
    }
    assert.ok(batch?.kind === "send");
    assert.equal(batch.count, prefix.length);
    assert.doesNotMatch(batch.message, /private|suffix/);
    assert.deepEqual([...batch.message.matchAll(/event_id=(\w+) \| body (\d+)/g)].map(match => [match[1], Number(match[2])]),
      prefix.map((item, i) => [item.eventId, i]));
  }), runs);
});

const priority = ["cwd", "repo", "bot", "team", "role"] as const;
type Layer = typeof priority[number];

function writeLayer(dir: string, source: Layer, options: { local: boolean; writable: boolean }) {
  const skill = join(dir, "skills", "probe");
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), `---\nname: probe\ndescription: ${source}\n---\n`);
  if (source === "cwd") return;
  const tools = join(dir, "tools");
  mkdirSync(tools, { recursive: true });
  function tool(suffix: string, mode: "ro" | "rw") {
    const info = { name: "probe", description: source + suffix, mode, inputSchema: { type: "object" } };
    writeFileSync(join(tools, `probe${suffix}.mjs`), `export default { ...${JSON.stringify(info)}, run() {} };\n`);
  }
  const sharedWritable = options.local ? !options.writable : options.writable;
  tool("", sharedWritable ? "rw" : "ro");
  if (options.local) tool(".local", options.writable ? "rw" : "ro");
}

test("skill and tool priority selects the highest layer, then local overrides, before ro filtering", async t => {
  const { root } = localFixture(t);
  const layers = fc.subarray(priority, { minLength: 1 });
  const overrides = fc.record({ locals: fc.subarray(priority), writable: fc.subarray(priority) });
  await fc.assert(fc.property(layers, overrides, async (sources, { locals, writable }) => {
    const base = mkdtempSync(join(root, "subjects-"));
    const home = join(base, "home"), cwd = join(base, "project");
    const repoContext = resolveRepoContext({ cwd, homeOpts: home });
    assert.ok(repoContext);
    writeBot(home, "worker", {});
    const bot = getBot("worker", home);
    const paths = resolveBotsPaths(home);
    const teamDir = initTeam(paths, "crew", bot.name, true);
    const dirs = {
      cwd: join(cwd, ".agents"), repo: repoContext.dir, bot: bot.dir,
      team: teamDir, role: join(teamDir, "roles", "leader"),
    };
    for (const source of sources) {
      writeLayer(dirs[source], source, { local: locals.includes(source), writable: writable.includes(source) });
    }
    const team = buildTeamMember(loadTeam(paths, "crew"), "leader", "run-test");
    const selected = sources.includes("team") ? ["probe"] : [];
    const stack = buildContextSubjectStack({
      bot, repoContext, settings: { skills: { repo: true, bot: true } },
      team: { ...team, skills: selected, tools: selected },
    });
    const skills = resolveSkillsFromStack(stack, { cwd, homeOpts: home, includeBotsSkill: false, inheritCwdContext: true });
    const winner = sources[sources.length - 1];
    assert.deepEqual(skills.entries.map(entry => entry.source), [winner]);
    const rw = await resolveToolsFromStack(stack, "rw");
    const ro = await resolveToolsFromStack(stack, "ro");
    if (winner === "cwd") {
      assert.equal(rw.definitions.size, 0);
      return;
    }
    const local = locals.includes(winner);
    const description = local ? winner + ".local" : winner;
    assert.equal(rw.definitions.get("probe")?.description, description);
    assert.deepEqual(rw.view.available.map(tool => tool.source), [winner]);
    const blocked = writable.includes(winner);
    assert.equal(ro.definitions.has("probe"), !blocked);
    assert.deepEqual(ro.view.available.map(tool => tool.description), blocked ? [] : [description]);
    assert.deepEqual(ro.view.blocked.map(tool => tool.description), blocked ? [description] : []);
  }), {
    ...runs, numRuns: 32,
    examples: priority.map((winner, i): [Layer[], { locals: Layer[]; writable: Layer[] }] =>
      [priority.slice(0, i + 1), { locals: [winner], writable: [] }]),
  });
});
