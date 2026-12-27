import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createFauxFixture, hasHc, waitFor } from "./support/pi-faux-harness.mjs";

test("faux A10.1 startup failure and early exit remove pure watchers and retain --watch logs", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  try {
    fx.initBot("worker");
    const parent = fx.createIdleTerminal({ labels: { kind: "agent", role: "leader", scope: `${fx.prefix}-parent` } });

    fx.scenarioForBot("worker", { name: "startup-failure", exitBeforeReady: 1 });
    const failed = fx.launchAsync({
      botRef: "worker", sender: parent.address, task: "never delivered",
      scope: `${fx.prefix}-fail`, name: `${fx.prefix}-fail`,
    });
    await waitFor(() => fx.hcGet(failed.watcher) === null, "pure watcher auto-remove after failure");
    await waitFor(() => {
      const screen = fx.hcRead(parent.address);
      return screen.includes("[DISPATCH]")
        && screen.includes(`target=${failed.target}`)
        && screen.includes(`Inspect hc get/read ${failed.target}`);
    }, "owner dispatch failure notice", 15000);
    const screen = fx.hcRead(parent.address);
    assert.match(screen, /\[DISPATCH\][^\n]*reason=[^\n]+/);
    assert.equal(fx.hcGet(parent.address)?.labels?.["bots.inbox_seq"], undefined);
    assert.equal(fx.hcGet(failed.target)?.state, "finished");

    fx.scenarioForBot("worker", { name: "early-exit", exitAfterIdle: true, exitCode: 1 });
    const watchedFile = `${fx.prefix}-handoff.md`;
    const watched = fx.launchAsync({
      botRef: "worker", sender: parent.address, task: "watch lifecycle",
      scope: `${fx.prefix}-watch`, name: `${fx.prefix}-watch`,
      watch: [watchedFile],
    });
    await waitFor(() => {
      const watcher = fx.hcGet(watched.watcher);
      return watcher?.state === "finished";
    }, "explicit --watch watcher retained", 20000);
    assert.ok(fx.hcGet(watched.watcher));
    const watcherLog = await waitFor(() => {
      const text = fx.hcRead(watched.watcher);
      return text.includes("Inspect hc get/read") ? text : null;
    }, "retained watcher failure log", 15000);
    assert.ok(watcherLog.includes(watched.target));
    await waitFor(() => fx.hcGet(watched.target)?.state === "finished", "early-exit target finished");

    fx.scenarioForBot("worker", { name: "early-exit-pure", exitAfterIdle: true, exitCode: 1 });
    const earlyPure = fx.launchAsync({
      botRef: "worker", sender: parent.address, task: "early exit pure",
      scope: `${fx.prefix}-early-pure`, name: `${fx.prefix}-early-pure`,
    });
    await waitFor(() => fx.hcGet(earlyPure.watcher) === null, "pure watcher auto-remove after early exit");
    await waitFor(() => {
      const text = fx.hcRead(parent.address);
      return text.includes(`target=${earlyPure.target}`) && text.includes(`Inspect hc get/read ${earlyPure.target}`);
    }, "early exit dispatch notice", 15000);
    assert.match(fx.hcRead(parent.address), new RegExp(`target=${earlyPure.target}[^\\n]*reason=`));
  } finally {
    fx.cleanup();
  }
});

test("faux A10.2 silent idle keeps inbox_seq visible without progress", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  try {
    fx.initBot("worker");
    const scenario = fx.scenarioForBot("worker", {
      responses: [{ plain: "pondering without calling bots" }],
    });
    const parent = fx.createIdleTerminal({ labels: { kind: "agent", role: "leader", scope: `${fx.prefix}-parent` } });
    const receipt = fx.launchAsync({
      botRef: "worker", sender: parent.address, task: "silent task",
      scope: `${fx.prefix}-silent`, name: `${fx.prefix}-silent`,
    });
    await waitFor(() => fx.hcGet(receipt.watcher) === null, "pure watcher auto-remove", 15000);
    await waitFor(() => {
      const child = fx.hcGet(receipt.target);
      const log = fx.readLog(scenario.logFile);
      return child?.labels?.["bots.inbox_seq"] === "1"
        && log.some(entry => entry.event === "assistantText" && String(entry.text).includes("pondering"))
        && log.some(entry => entry.event === "turnComplete");
    }, "silent idle turn complete", 15000);
    const child = fx.hcGet(receipt.target);
    assert.equal(child?.state, "live");
    assert.equal(child?.labels?.["bots.inbox_seq"], "1");
    assert.equal(child?.labels?.["bots.progress_seq"], undefined);
    assert.equal(child?.labels?.["bots.state"], undefined);
    assert.equal(fx.hcGet(parent.address)?.labels?.["bots.inbox_seq"], undefined);
    assert.equal(fx.readLog(scenario.logFile).some(entry => entry.event === "botsAction"), false);
    assert.match(fx.hcRead(receipt.target), /pondering without calling bots/);
    const closed = fx.command(["close", receipt.target, "--json"], { sender: parent.address });
    assert.equal(closed.status, 0, closed.stderr || closed.stdout);
    await waitFor(() => fx.hcGet(receipt.target) === null, "silent child removal");
  } finally {
    fx.cleanup();
  }
});

test("faux A10.3 routing and cleanup safety boundaries are enforced", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  try {
    fx.initBot("worker");
    fx.initBot("childbot");
    fx.initBot("midbot");
    fx.initBot("leafbot");
    const runId = randomUUID();
    fx.createTeam("secure", {
      leader: { spawn: ["peer"] },
      peer: { spawn: [] },
    });
    const parent = fx.createIdleTerminal({
      labels: {
        kind: "agent", role: "leader", team: "secure", run: runId, scope: `${fx.prefix}-parent`,
      },
    });
    const parentScreenStable = () => fx.hcRead(parent.address);

    // Ambiguous role and finished/remote/board/self/unauthorized targets.
    fx.scenarioForRole("peer", { responses: [{ plain: "peer waiting" }] });
    const childScenario = fx.scenarioForBot("childbot", {
      responses: [{
        actions: [
          { bots: ["close", parent.address, "--json"], allowFailure: true },
          { bots: ["send", parent.address, "legit child report", "--json"] },
        ],
      }],
    });
    fx.scenarioForBot("midbot", {
      responses: [{
        actions: [
          { bots: ["run", "leafbot", "--cwd", ".", "--bg", "--async", "--no-board", "--no-repo",
            "--name", `${fx.prefix}-leaf`, "--scope", `${fx.prefix}-leaf`, "--task", "wait leaf", "--json"] },
        ],
      }],
    });
    fx.scenarioForBot("leafbot", { responses: [{ plain: "leaf waiting" }] });

    const teamEnv = fx.teamEnv("secure", runId, "leader", ["peer"]);
    const peerA = fx.launchAsync({
      role: "peer", teamEnv, sender: parent.address, task: "wait a",
      scope: `${fx.prefix}-peer-a`, name: `${fx.prefix}-peer-a`,
    });
    const peerB = fx.launchAsync({
      role: "peer", teamEnv, sender: parent.address, task: "wait b",
      scope: `${fx.prefix}-peer-b`, name: `${fx.prefix}-peer-b`,
    });
    await waitFor(() => fx.hcGet(peerA.target) && fx.hcGet(peerB.target), "two same-role peers live");
    assert.equal(fx.hcGet(peerA.target)?.labels?.run, runId);
    assert.equal(fx.hcGet(peerB.target)?.labels?.run, runId);
    const ambiguous = fx.command(["send", "peer", "ambiguous?", "--json"], { sender: parent.address, expectFail: true });
    assert.equal(ambiguous.status, 1);
    assert.match(ambiguous.stderr, /Ambiguous target "peer" matches multiple live terminals/);
    assert.ok(ambiguous.stderr.includes(peerA.target));
    assert.ok(ambiguous.stderr.includes(peerB.target));
    assert.ok(ambiguous.stderr.includes(`${fx.prefix}-peer-a`));
    assert.ok(ambiguous.stderr.includes(`${fx.prefix}-peer-b`));

    const child = fx.launchAsync({
      botRef: "childbot", sender: parent.address, task: "report to owner",
      scope: `${fx.prefix}-child`, name: `${fx.prefix}-child`,
    });
    const childActions = await waitFor(() => {
      const actions = fx.readLog(childScenario.logFile).filter(entry => entry.event === "botsAction");
      return actions.length === 2 ? actions : null;
    }, "child owner-report actions", 15000);
    assert.equal(childActions[0].status, 1);
    assert.match(`${childActions[0].stderr}${childActions[0].stdout}`, /ancestor|owner/i);
    assert.equal(childActions[1].status, 0);
    await waitFor(() => {
      const p = fx.hcGet(parent.address);
      const c = fx.hcGet(child.target);
      return p?.labels?.["bots.inbox_seq"] === "1"
        && c?.labels?.["bots.progress_seq"] === "1"
        && c?.labels?.["bots.state"] === "sent";
    }, "legitimate child to owner send", 15000);
    assert.match(parentScreenStable(), /legit child report/);
    assert.ok(fx.hcGet(parent.address));

    const outsider = fx.createIdleTerminal({
      label: "outsider",
      labels: { owner: "t999999", run: `${fx.prefix}-other-run`, scope: `${fx.prefix}-other` },
    });
    const outsiderSend = fx.command(["send", outsider.address, "hi", "--json"], { sender: parent.address, expectFail: true });
    assert.equal(outsiderSend.status, 1);
    assert.match(outsiderSend.stderr, /Permission denied/);
    const outsiderClose = fx.command(["close", outsider.address, "--json"], { sender: parent.address, expectFail: true });
    assert.equal(outsiderClose.status, 1);
    assert.match(outsiderClose.stdout, /Permission denied/);
    assert.ok(fx.hcGet(outsider.address));

    const finished = fx.runRawTerminal(process.execPath, ["-e", "process.exit(0)"], { label: "finished", labels: { owner: parent.address } });
    await waitFor(() => fx.hcGet(finished.address)?.state === "finished", "raw finished target", 10000);
    const finishedSend = fx.command(["send", finished.address, "hi", "--json"], { sender: parent.address, expectFail: true });
    assert.equal(finishedSend.status, 1);
    assert.match(finishedSend.stderr, /not live/i);
    const finishedReply = fx.command(["reply", "--result", "hi", "--to", finished.address, "--json"], { sender: parent.address, expectFail: true });
    assert.equal(finishedReply.status, 1);
    assert.match(finishedReply.stderr, /not live/i);

    const board = fx.createIdleTerminal({ label: "board", labels: { kind: "board" } });
    const boardLink = fx.createIdleTerminal({ label: "board-link", labels: { kind: "board-link" } });
    for (const [target, pattern] of [[board, /board/i], [boardLink, /board-link|infrastructure/i]] as const) {
      const sendByName = fx.command(["send", target.name, "hi", "--json"], { sender: parent.address, expectFail: true });
      assert.equal(sendByName.status, 1);
      assert.match(sendByName.stderr, pattern);
      const sendByAddress = fx.command(["send", target.address, "hi", "--json"], { sender: parent.address, expectFail: true });
      assert.equal(sendByAddress.status, 1);
      assert.match(sendByAddress.stderr, pattern);
      const closeTarget = fx.command(["close", target.address, "--json"], { sender: parent.address, expectFail: true });
      assert.equal(closeTarget.status, 1);
      assert.match(closeTarget.stdout, pattern);
      assert.ok(fx.hcGet(target.address));
    }
    for (const target of [board, boardLink]) {
      const replyTarget = fx.command(["reply", "--result", "hi", "--to", target.address, "--json"], { sender: parent.address, expectFail: true });
      assert.equal(replyTarget.status, 1);
      assert.match(replyTarget.stderr, /board/i);
    }
    const selfSend = fx.command(["send", parent.address, "self", "--json"], { sender: parent.address, expectFail: true });
    assert.equal(selfSend.status, 1);
    assert.match(selfSend.stderr, /self/i);
    const selfReply = fx.command(["reply", "--result", "self", "--to", parent.address, "--json"], { sender: parent.address, expectFail: true });
    assert.equal(selfReply.status, 1);
    assert.match(selfReply.stderr, /self/i);
    const selfClose = fx.command(["close", parent.address, "--json"], { sender: parent.address, expectFail: true });
    assert.equal(selfClose.status, 1);
    assert.match(selfClose.stdout, /current terminal/i);
    assert.ok(fx.hcGet(parent.address));

    for (const args of [
      ["send", "machine/t999", "hi", "--json"],
      ["close", "machine/t999", "--json"],
      ["reply", "--result", "hi", "--to", "machine/t999", "--json"],
    ]) {
      const remote = fx.command(args, { sender: parent.address, expectFail: true });
      assert.equal(remote.status, 1, args.join(" "));
      assert.match(`${remote.stderr}${remote.stdout}`, /remote/i);
    }

    // Active descendant blocks non --tree close; --tree removes both faux nodes.
    const mid = fx.launchAsync({
      botRef: "midbot", sender: parent.address, task: "launch leaf",
      scope: `${fx.prefix}-mid`, name: `${fx.prefix}-mid`,
    });
    const leafAddress = await waitFor(() => fx.findByName(`${fx.prefix}-leaf`), "faux leaf terminal", 20000);
    await waitFor(() => fx.hcGet(leafAddress) && fx.hcGet(mid.target), "mid and leaf live");
    await waitFor(() => fx.hcGet(leafAddress)?.labels?.["bots.inbox_seq"] === "1", "leaf initial task delivered", 15000);
    await waitFor(() => fx.hcListByLabel(`target=${leafAddress}`).length === 0, "leaf pure watcher removed", 15000);
    await waitFor(() => fx.hcListByLabel(`target=${mid.target}`).length === 0, "mid pure watcher removed", 15000);
    const blockedTree = fx.command(["close", mid.target, "--json"], { sender: parent.address, expectFail: true });
    assert.equal(blockedTree.status, 1);
    const blockedResults = JSON.parse(blockedTree.stdout) as Array<Record<string, unknown>>;
    assert.equal(blockedResults[0].stage, "guard");
    assert.match(String(blockedResults[0].error), /active descendant|--tree/i);
    assert.ok(fx.hcGet(mid.target));
    assert.ok(fx.hcGet(leafAddress));
    const treeClose = fx.command(["close", mid.target, "--tree", "--json"], { sender: parent.address });
    assert.equal(treeClose.status, 0, treeClose.stderr || treeClose.stdout);
    const treeResults = JSON.parse(treeClose.stdout) as Array<Record<string, unknown>>;
    assert.deepEqual(new Set(treeResults.map(entry => entry.address)), new Set([mid.target, leafAddress]));
    await waitFor(() => fx.hcGet(mid.target) === null && fx.hcGet(leafAddress) === null, "mid tree cleanup");

    // A terminal without owner, --to or reply_to fails explicitly.
    const orphan = fx.createIdleTerminal({ label: "orphan", labels: { scope: `${fx.prefix}-orphan` } });
    const noTarget = fx.command(["reply", "--result", "hi", "--json"], { sender: orphan.address, expectFail: true });
    assert.equal(noTarget.status, 1);
    assert.match(noTarget.stderr, /No reply target/i);
  } finally {
    fx.cleanup();
  }
});
