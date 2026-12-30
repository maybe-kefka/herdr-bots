import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import test from "node:test";
import { setupHome } from "@herdr-bots/board/runner";
import { launcherFiles } from "@herdr-bots/bots/runner";
import { waitForTerminalDelivery } from "@herdr-bots/hc/delivery";
import { installFakeHc } from "../../../test/support/fake-hc.mjs";

const entry = join(import.meta.dirname, "../dist/entry.js");

function confirm(home, receipt) {
  if (receipt.status === "queued") assert.equal(waitForTerminalDelivery(home, receipt.id, 5000).status, "delivered");
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "board-dispatch-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fake = installFakeHc(root);
  const home = join(root, "home");
  const setup = setupHome({ homeDir: home, withSupervisor: true, withRouter: true, withImplementer: true });
  writeFileSync(setup.localConfigFile, JSON.stringify({ defaults: { launch: { cli: "pi" } } }));
  const crew = join(setup.metaDir, "teams", "crew");
  mkdirSync(join(crew, "roles", "lead"), { recursive: true });
  writeFileSync(join(crew, "team.jsonc"), JSON.stringify({ leader: "lead", roles: { lead: { bot: "implementer", spawn: [] } } }));
  const env = fake.env({ PATH: [dirname(process.execPath), "/usr/bin"].join(delimiter), FAKE_HC_RUN_SKIP_EXEC: "1", BOTS_NO_BOARD: "1",
    BOTS_BOARD_PORT: String(20000 + process.pid % 12000), BOTS_BOARD_ENTRY: join(root, "untrusted.mjs") });
  function run(args, session = env, cmd = process.execPath) {
    const result = spawnSync(cmd, args, { cwd: home, env: session, encoding: "utf8", timeout: 15000 });
    assert.equal(result.status, 0, result.stderr || String(result.error));
    return result.stdout;
  }
  const board = (...args) => JSON.parse(run([entry, ...args, "--json"]));
  // Replay hc's actual launch argv with a stand-in for the model CLI. Only the
  // child's environment can resolve the workspace shims used below.
  writeFileSync(join(fake.binDir, "pi"), "#!/usr/bin/env node\nconsole.log(JSON.stringify(process.env));\n", { mode: 0o755 });
  function session(id) {
    const terminal = fake.readState().terminals.find(item => item.address === id);
    const [cmd, ...args] = terminal.argv;
    const child = JSON.parse(run(args, { ...env, HC_TERMINAL_ID: id }, cmd));
    return {
      child, terminal,
      board: (...argv) => JSON.parse(run([...argv, "--json"], child, "board")),
      bots: (...argv) => run(argv, child, "bots"),
    };
  }
  return { root, home, env, fake, run, board, session };
}

test("task launch previews select the local Board shim, skills and role rules without writing", t => {
  const { home, board } = fixture(t);
  const plan = board("task", "run", "implementer", "--task-id", "task-preview", "--preview", "--mode", "ro");
  assert.equal(plan.bg, true);
  assert.equal(board("launch", "implementer", "--preview", "--bg").bg, true);
  assert.deepEqual(plan.extraBinShims, { board: entry });
  assert.deepEqual(plan.skills.slice(0, 2).map(skill => skill.name), ["bots-cli", "board-cli"]);
  const bin = plan.childEnvVars.PATH.split(delimiter)[0];
  assert.equal(existsSync(join(bin, "board")), false);
  assert.equal(existsSync(plan.sessionRulesPath), false);
  assert.equal(plan.childEnvVars.BOTS_CURRENT_MODE, "ro");
  assert.equal(plan.childEnvVars.BOTS_TASK_DIR, join(home, ".herdr-bots/runtime/board/tasks/task-preview"));
  const files = launcherFiles({ platform: "win32", name: "board", nodePath: process.execPath, cliPath: plan.extraBinShims.board });
  assert.match(files.find(file => file.name === "board.cmd").content, /herdr-board-launcher\.ps1/);
  assert.ok(files.find(file => file.name === "herdr-board-launcher.ps1").content.includes(Buffer.from(entry).toString("base64")));
});

test("a resident Owner dispatches a read-only Bot and a Team through the installed shims", { skip: process.platform === "win32" }, t => {
  const { board, session, fake, run, env } = fixture(t);
  const task = board("task", "create", "--title", "Ship", "--handler", "supervisor");
  const starter = task.roles.find(role => role.role === "owner").terminalId;
  assert.ok(starter, JSON.stringify(task.timeline));
  const owner = session(starter);
  assert.equal(JSON.parse(owner.child.BOTS_SESSION_PROFILE).taskRole, "owner-resident");
  assert.equal(owner.child.BOTS_TASK_LAUNCH_ROLE, undefined);
  owner.board("task", "use", task.id);
  const args = ["task", "run", "implementer", "--mode", "ro", "--async", "--task", "Review"];
  const preview = owner.board(...args, "--preview");
  const receipt = owner.board(...args);
  assert.equal(receipt.owner, starter);
  assert.equal(receipt.delivery, "pending");
  const watcher = fake.readState().terminals.find(item => item.address === receipt.watcher);
  assert.equal(watcher.labels.target, receipt.target);
  assert.ok(watcher.argv.some(arg => arg.includes("task_id=" + task.id)));
  fake.update(state => { state.terminals.find(item => item.address === receipt.target).status = "idle"; });
  run(watcher.argv.slice(1), { ...env, HC_TERMINAL_ID: watcher.address, FAKE_HC_WAIT_IDLE: "1", FAKE_HC_SEND_STARTED: "1" }, watcher.argv[0]);
  const worker = session(receipt.target);
  assert.equal(worker.terminal.lastSent, preview.taskEnvelope);
  assert.equal(worker.child.BOTS_TASK_DIR, owner.child.BOTS_TASK_DIR);
  assert.equal(worker.child.BOTS_CURRENT_MODE, "ro");
  assert.equal(worker.child.BOTS_TASK_ID, task.id);
  assert.equal(worker.child.BOTS_NO_BOARD, "1");
  assert.match(worker.bots("skills", "read", "board-cli"), /board task run/);
  const rules = readFileSync(preview.sessionRulesPath, "utf8");
  assert.match(rules, /board reply --result/);
  assert.doesNotMatch(rules, /bots reply|board task run/);
  assert.ok(worker.terminal.argv.includes(preview.sessionRulesPath));
  const artifact = worker.board("artifact", "add", "https://example.test/report");
  const ask = worker.board("ask", "--title", "Review", "--field", "note:text:Note", "--artifact", artifact.id);
  assert.equal(ask.taskId, task.id);
  assert.deepEqual(ask.artifacts, [artifact.id]);
  const team = owner.board("task", "team", "crew");
  assert.equal(session(team.target).child.BOTS_CURRENT_ROLE, "lead");
  const updated = worker.board("task", "show", "--task-id", task.id);
  assert.deepEqual(updated.roles.filter(role => role.role === "worker").map(role =>
    [role.kind, role.terminalId, role.reportToTerminalId, role.ownerEpoch]), [
    ["bot", receipt.target, starter, 1], ["team", team.target, starter, 1],
  ]);
});

test("bound reports follow the original starter across handoff and close settles blocked work", { skip: process.platform === "win32" }, t => {
  const { board, session, fake, home, root } = fixture(t);
  const task = board("task", "create", "--title", "Ship", "--handler", "supervisor");
  const starter = task.roles.find(role => role.role === "owner").terminalId;
  const owner = session(starter);
  owner.board("task", "use", task.id);
  const { target } = owner.board("task", "run", "implementer");
  const worker = session(target);
  const blocked = worker.board("reply", "--blocked", "Need approval");
  assert.equal(blocked.to, starter);
  confirm(home, blocked);
  const show = () => board("task", "show", "--task-id", task.id);
  const event = show().timeline.find(item => item.kind === "reply");
  assert.equal(event.outcome, "blocked");
  assert.equal(event.epoch, 1);
  assert.equal(event.terminalId, starter);
  assert.equal(owner.board("close", target)[0].ok, true);
  assert.equal(fake.readState().terminals.some(terminal => terminal.address === target), false);
  assert.notEqual(show().roles.find(role => role.terminalId === target).status, "blocked");

  const team = owner.board("task", "team", "crew", "--task-id", task.id);
  const lead = session(team.target);
  const draft = join(root, "draft");
  fake.update(state => { state.terminals.find(item => item.address === starter).draftFile = draft; });
  writeFileSync(draft, "typing");
  const pending = lead.board("reply", "--result", "Ready");
  assert.equal(pending.status, "queued");
  assert.equal(pending.to, starter);
  const handed = owner.board("task", "handoff", "router", "--task-id", task.id, "--force");
  assert.equal(handed.ownerEpoch, 2);
  rmSync(draft);
  confirm(home, pending);
  const late = lead.board("reply", "--result", "Late evidence");
  assert.equal(late.to, starter);
  confirm(home, late);
  assert.deepEqual(show(), handed);
  const messages = fake.logs().filter(row => row.cmd === "send-delivered" && row.text.includes("Ready"));
  assert.deepEqual(messages.map(row => row.target), [starter]);
  const newOwner = handed.roles.find(role => role.role === "owner" && role.active).terminalId;
  assert.throws(() => lead.board("reply", "--to", newOwner, "--result", "Denied"), /starter/);
  assert.throws(() => owner.board("task", "run", "implementer", "--task-id", task.id), /owner|permission/i);
});

test("Worker reports require a live binding and use its starter even with conflicting terminal labels", { skip: process.platform === "win32" }, t => {
  const { board, session, fake, home } = fixture(t);
  const task = board("task", "create", "--title", "Ship", "--handler", "supervisor");
  const starter = task.roles.find(role => role.role === "owner").terminalId;
  const owner = session(starter);
  const { target } = owner.board("task", "run", "implementer", "--task-id", task.id);
  const worker = session(target);
  fake.update(state => { state.terminals.find(item => item.address === target).labels.reply_to = "t777"; });
  const report = worker.board("reply", "--result", "Verified");
  assert.equal(report.to, starter);
  confirm(home, report);
  assert.equal(board("task", "show", task.id).roles.find(role => role.terminalId === target).status, "completed");
  assert.throws(() => owner.board("reply", "--to", target, "--result", "Unbound"), /binding|bound Worker/);
});

test("borrowed owners retain source policy, task isolation and the selected adapter", { skip: process.platform === "win32" }, t => {
  const { root, home, run, env } = fixture(t);
  const cwd = join(root, "borrowed");
  setupHome({ homeDir: cwd, withSupervisor: true });
  const preview = (id, ...options) => JSON.parse(run([entry, "task", "run", "supervisor", "--home", home,
    "--cwd", cwd, "--task-id", id, "--preview", "--no-repo", "--no-board", ...options],
    { ...env, BOTS_TASK_LAUNCH_ROLE: "owner" }));
  const first = preview("task-1", "--cli", "pi");
  const second = preview("task-2", "--cli", "pi");
  assert.equal(first.cwd, cwd);
  assert.equal(first.home, home);
  assert.equal(first.sessionProfile.taskRole, "owner-resident");
  assert.equal(first.sessionProfile.taskId, null);
  assert.equal(first.repoContext, null);
  assert.equal(first.childEnvVars.HERDR_BOTS_HOME, home);
  assert.ok(first.cliCommand.sessionsDir.startsWith(home));
  assert.notEqual(first.cliCommand.sessionsDir, second.cliCommand.sessionsDir);
  assert.equal(existsSync(first.sessionRulesPath), false);
  assert.equal(preview("task-3", "--cli", "codex").launch.cli, "codex");
  assert.throws(() => preview("task-3", "--cli", "pi", "--launch", "unexpected"), /--launch.*--cli|--cli.*--launch/);
});

test("an agent cannot use the internal Owner launch marker to bypass task authorization", { skip: process.platform === "win32" }, t => {
  const { board, session, fake, run } = fixture(t);
  const task = board("task", "create", "--title", "Ship", "--handler", "supervisor");
  const starter = task.roles.find(role => role.role === "owner").terminalId;
  const { child } = session(starter);
  const launch = ["task", "run", "implementer", "--task-id", task.id, "--json"];
  const before = fake.readState().terminals.length;
  assert.throws(() => run(launch, { ...child, BOTS_CURRENT_MODE: "ro" }, "board"), /read-only/i);
  assert.throws(() => run(launch, { ...child, BOTS_CURRENT_SPAWN: "false" }, "board"), /spawn denied/i);
  assert.throws(() => run(launch, { ...child, HC_TERMINAL_ID: "t777", BOTS_TASK_LAUNCH_ROLE: "owner" }, "board"),
    /owner|permission/i);
  assert.equal(fake.readState().terminals.length, before);
});

test("packaged task commands respect checkout boundaries and leave nested plain sessions clean", { skip: process.platform === "win32" }, t => {
  const { root, home, session, run } = fixture(t);
  const checkout = join(root, "Local Skill");
  const scripts = join(checkout, "scripts");
  cpSync(join(import.meta.dirname, "../../../skills/herdr-bots/scripts"), scripts, { recursive: true });
  const localEntry = join(scripts, "board.mjs");
  const runtime = join(home, ".herdr-bots", "runtime");
  const create = handler => JSON.parse(run([localEntry, "task", "create", "--title", "Ship", "--handler", handler, "--json"]));
  const ownerOf = task => session(task.roles.find(role => role.role === "owner").terminalId);
  const regular = ownerOf(create("router"));
  const bin = join(runtime, "bin");
  assert.equal(regular.child.PATH.split(delimiter)[0], bin);
  const launcher = readFileSync(join(bin, "board"), "utf8");
  assert.ok(launcher.includes(localEntry));
  const rules = readFileSync(regular.terminal.argv[regular.terminal.argv.indexOf("--append-system-prompt") + 1], "utf8");
  assert.match(rules, /board task handoff/);
  assert.doesNotMatch(rules, /board task run|board reply --result|bots reply/);

  writeFileSync(join(checkout, ".git"), "gitdir: ../metadata\n");
  const linked = ownerOf(create("supervisor"));
  const linkedBin = linked.child.PATH.split(delimiter)[0];
  assert.equal(dirname(linkedBin), join(runtime, "bin-alt"));
  assert.equal(readFileSync(join(bin, "board"), "utf8"), launcher);
  assert.ok(readFileSync(join(linkedBin, "board"), "utf8").includes(localEntry));
  assert.match(linked.bots("skills", "read", "board-cli"), /board ask/);
  linked.board("task", "use", linked.child.BOTS_TASK_ID);
  const worker = session(linked.board("task", "run", "implementer").target);
  assert.equal(worker.board("task", "show").id, linked.child.BOTS_TASK_ID);
  const result = worker.board("reply", "--result", "Packaged");
  confirm(home, result);
  assert.equal(linked.board("task", "show").timeline.find(item => item.kind === "reply").text, "Packaged");
  const pure = JSON.parse(linked.bots("resolve", "implementer", "--json"));
  assert.equal(pure.childEnvVars.BOTS_TASK_ID, undefined);
  assert.equal(pure.skills.some(skill => skill.name === "board-cli"), false);
  assert.equal(pure.childEnvVars.PATH.split(delimiter).includes(linkedBin), false);
  assert.equal(pure.childEnvVars.PATH.split(delimiter).includes(bin), false);
  const plain = session(JSON.parse(linked.bots("run", "implementer", "--name", "plain", "--bg", "--json")).target);
  assert.equal(plain.child.BOTS_TASK_ID, undefined);
  assert.equal(plain.child.BOTS_SESSION_SKILL_DIRS, undefined);
  const skill = plain.bots("skills", "read", "bots-cli");
  assert.equal(skill, readFileSync(join(import.meta.dirname, "../../../assets/bots-cli/SKILL.md"), "utf8"));
  assert.match(skill, /runtime\/bin-core\//);
  assert.doesNotMatch(skill, /board|bots (ask|inbox|artifact|task)\b/i);
  assert.equal(worker.bots("skills", "read", "bots-cli"), skill);
  assert.match(worker.bots("skills", "read", "board-cli"), /board reply --result/);
  assert.equal(plain.child.PATH.split(delimiter).some(dir => existsSync(join(dir, "board"))), false);
});
