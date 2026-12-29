import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { waitForTerminalDelivery } from "../dist/board/hc/terminal-delivery.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";

const hcProbe = spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8" });
const hc = hcProbe.status === 0 ? hcProbe.stdout?.trim().split(/\r?\n/)[0] : "";
const CLI = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  return { ...env, ...extra };
}

function realFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-collab-e2e-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const suffix = randomUUID().slice(0, 8);
  const ids: string[] = [];
  const script = join(root, "agent.cjs");
  writeFileSync(script, `
    const fs = require("node:fs");
    process.stdout.write("\\x1b]7501;state=idle:app=fixture\\x07");
    process.stdin.on("data", data => fs.appendFileSync(process.argv[2], data.toString()));
    process.stdin.resume();
  `);
  function hcJson(args: string[]) {
    const res = spawnSync("hc", args, { encoding: "utf8", timeout: 15000 });
    assert.equal(res.status, 0, `${args.join(" ")}\n${res.stdout}\n${res.stderr}`);
    return JSON.parse(res.stdout) as Record<string, any>;
  }
  function get(address: string) {
    const res = spawnSync("hc", ["get", address, "--json"], { encoding: "utf8", timeout: 10000 });
    if (res.status !== 0) return null;
    return JSON.parse(res.stdout) as Record<string, any>;
  }
  function agent(label: string, labels: Record<string, string>, parentAddress?: string) {
    const name = `p12-${suffix}-${label}`;
    const output = join(root, `${label}.out`);
    const args = ["run", "--bg", "--no-notify", "--json", "--name", name, "--cwd", root];
    if (parentAddress) args.push("--parent", parentAddress, "--outlive-parent");
    else args.push("--no-parent");
    for (const [key, value] of Object.entries(labels)) args.push("--label", `${key}=${value}`);
    args.push("--", process.execPath, script, output);
    const res = spawnSync("hc", args, { encoding: "utf8", timeout: 15000 });
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const address = JSON.parse(res.stdout).address as string;
    ids.push(address);
    return { address, name, output };
  }
  function cli(args: string[], sender: string) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: root,
      env: cleanEnv({ HC_TERMINAL_ID: sender, HERDR_BOTS_HOME: root }),
      encoding: "utf8",
      timeout: 20000,
    });
  }
  function confirmation(receipt: Record<string, any>) {
    if (receipt.status !== "queued") return receipt;
    assert.equal(receipt.progressSeq, null);
    assert.equal(receipt.targetInboxSeq, null);
    const final = waitForTerminalDelivery(root, receipt.id, 15000);
    assert.equal(final.status, "delivered");
    assert.equal(final.target, receipt.to);
    return final.confirmation as Record<string, any>;
  }
  async function waitForFile(file: string, needle: string) {
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      try {
        if (readFileSync(file, "utf8").includes(needle)) return true;
      } catch { /* not created yet */ }
      await new Promise(resolvePromise => setTimeout(resolvePromise, 50));
    }
    return false;
  }
  function cleanup() {
    for (const id of ids.reverse()) {
      spawnSync("hc", ["kill", id], { encoding: "utf8", timeout: 10000 });
      spawnSync("hc", ["rm", id], { encoding: "utf8", timeout: 10000 });
    }
  }
  return { root, ids, hcJson, get, agent, cli, confirmation, waitForFile, cleanup };
}

test("real hc reply/send/close update labels, deliver envelopes and clean owned trees", {
  skip: hc ? false : "hc is absent from PATH",
}, async t => {
  const fx = realFixture(t);
  try {
    const run = `run-${randomUUID()}`;
    const parent = fx.agent("parent", { kind: "agent", role: "leader", run, scope: "p12-e2e" });
    const peer = fx.agent("peer", { kind: "agent", role: "reviewer", run, scope: "p12-e2e" });
    const sender = fx.agent("sender", {
      kind: "agent", role: "developer", run, scope: "p12-e2e", owner: parent.address,
    });
    const ref = join(fx.root, "evidence.md");
    writeFileSync(ref, "evidence");

    const reply = fx.cli(["reply", "--result", "done e2e", "--file", ref, "--json"], sender.address);
    assert.equal(reply.status, 0, reply.stderr || reply.stdout);
    const replyReceipt = JSON.parse(reply.stdout) as Record<string, any>;
    assert.equal(replyReceipt.to, parent.address);
    assert.equal(replyReceipt.scope, "p12-e2e");
    const progress = fx.confirmation(replyReceipt);
    assert.equal(progress.progressSeq, 1);
    assert.equal(progress.targetInboxSeq, 1);
    assert.deepEqual(replyReceipt.files, [ref]);
    assert.equal(fx.get(parent.address)!.labels["bots.inbox_seq"], "1");
    assert.equal(fx.get(sender.address)!.labels["bots.progress_seq"], "1");
    assert.equal(fx.get(sender.address)!.labels["bots.state"], "replied");
    assert.equal(await fx.waitForFile(parent.output, `[RESULT] scope=p12-e2e | done e2e | ref=${ref}`), true);

    const sent = fx.cli(["send", "reviewer", "mesh e2e", "--handoff", "--scope", "mesh", "--json"], sender.address);
    assert.equal(sent.status, 0, sent.stderr || sent.stdout);
    const sentReceipt = JSON.parse(sent.stdout) as Record<string, any>;
    assert.equal(sentReceipt.to, peer.address);
    assert.equal(sentReceipt.kind, "handoff");
    assert.equal(fx.confirmation(sentReceipt).targetInboxSeq, 1);
    assert.equal(fx.get(peer.address)!.labels["bots.inbox_seq"], "1");
    assert.equal(fx.get(sender.address)!.labels["bots.state"], "sent");
    assert.equal(await fx.waitForFile(peer.output, "[HANDOFF] scope=mesh | mesh e2e"), true);

    const dash = fx.cli(["send", peer.address, "--message", "- item from markdown", "--json"], sender.address);
    assert.equal(dash.status, 0, dash.stderr || dash.stdout);
    const dashReceipt = JSON.parse(dash.stdout) as Record<string, any>;
    assert.equal(dashReceipt.message, "- item from markdown");
    assert.equal(fx.confirmation(dashReceipt).targetInboxSeq, 2);
    assert.equal(fx.get(peer.address)!.labels["bots.inbox_seq"], "2");
    assert.equal(await fx.waitForFile(peer.output, "- item from markdown"), true);

    const child = fx.agent("child", { kind: "agent", owner: sender.address });
    const childClose = fx.cli(["close", child.address, "--json"], sender.address);
    assert.equal(childClose.status, 0, childClose.stderr || childClose.stdout);
    const childResults = JSON.parse(childClose.stdout) as Array<Record<string, any>>;
    assert.equal(childResults[0].ok, true);
    assert.equal(childResults[0].operation, "kill+rm");
    assert.equal(fx.get(child.address), null);

    const guard = fx.cli(["close", parent.address, "--json"], sender.address);
    assert.equal(guard.status, 1);
    const guardResults = JSON.parse(guard.stdout) as Array<Record<string, any>>;
    assert.equal(guardResults[0].ok, false);
    assert.equal(guardResults[0].stage, "guard");
    assert.ok(fx.get(parent.address)!.state === "live");

    const mid = fx.agent("mid", { kind: "agent", owner: sender.address }, sender.address);
    const leaf = fx.agent("leaf", { kind: "agent", owner: mid.address }, mid.address);
    const guarded = fx.cli(["close", mid.address, "--tree", "--json"], sender.address);
    assert.equal(guarded.status, 0, guarded.stderr || guarded.stdout);
    assert.equal(fx.get(mid.address), null);
    assert.equal(fx.get(leaf.address), null);
  } finally {
    fx.cleanup();
  }
});
