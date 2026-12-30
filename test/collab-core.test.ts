import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import { confirmedCollab } from "./support/collab.ts";
import { installFakeHc } from "./support/fake-hc.mjs";

test("the orchestration runner starts its own CLI as the delivery holder", t => {
  const home = mkdtempSync(join(tmpdir(), "hb-runner-collab-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const fake = installFakeHc(home);
  fake.writeState({ seq: 9000, terminals: [
    { address: "t1", state: "live", labels: { owner: "t2" } },
    { address: "t2", state: "live", labels: {} },
  ] });
  const runner = import.meta.resolve("@herdr-bots/bots/runner");
  const probe = join(home, "probe.mjs");
  const record = join(home, "holder.txt");
  writeFileSync(probe, `import { writeFileSync } from "node:fs";
    if (process.argv[2] === "--internal-terminal-deliver") writeFileSync(${JSON.stringify(record)}, process.argv[1]);`);
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { executeReply } from ${JSON.stringify(runner)};
    console.log(JSON.stringify(executeReply({ result: "done" })));
  `], {
    cwd: home, encoding: "utf8", timeout: 15000,
    env: fake.env({
      ...process.env, HERDR_BOTS_HOME: home, HC_TERMINAL_ID: "t1", NODE_OPTIONS: `--import=${pathToFileURL(probe)}`,
    }),
  });
  assert.equal(confirmedCollab(home, result).targetInboxSeq, 1);
  assert.equal(readFileSync(record, "utf8"), fileURLToPath(new URL("entry.js", import.meta.resolve("@herdr-bots/cli"))));
});

test("standalone reply, send and close use hc labels and ownership without application policies", t => {
  const home = mkdtempSync(join(tmpdir(), "hb-standalone-collab-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const fake = installFakeHc(home);
  fake.writeState({ seq: 9000, terminals: [
    { address: "t1", state: "live", labels: { owner: "t2", "bots.inbox_seq": "4" } },
    { address: "t2", state: "live", labels: { kind: "board", "bots.inbox_seq": "6" } },
    { address: "t3", state: "live", parent: "t1", labels: { kind: "agent", role: "peer" } },
  ] });
  const entry = join(home, "standalone.mjs");
  const { metafile } = buildSync({
    stdin: { resolveDir: process.cwd(), contents: `
      import { runTerminalDeliveryHolder } from "@herdr-bots/hc/delivery";
      import { runtimeEntriesFor, withRuntimeEntries } from "@herdr-bots/bots/config";
      import { executeReply, executeSend, executeClose, confirmCollabDelivery } from "@herdr-bots/bots/runner";
      const [, , action, home, id] = process.argv;
      if (action === "--internal-terminal-deliver") {
        await runTerminalDeliveryHolder({ home, id, confirm: confirmCollabDelivery });
      } else {
        await withRuntimeEntries(runtimeEntriesFor(import.meta.filename), async () => {
          const result = action === "close" ? await executeClose(["t2", "t3"])
            : action === "send" ? executeSend({ target: "peer", message: "next" })
            : executeReply({ result: "ready" });
          console.log(JSON.stringify(result));
        });
      }
    ` },
    bundle: true, platform: "node", mainFields: ["module", "main"], format: "esm", metafile: true, outfile: entry,
  });
  for (const path of Object.keys(metafile.inputs)) assert.doesNotMatch(path, /\/board\//);
  const run = (action: string) => spawnSync(process.execPath, [entry, action], {
    cwd: home, encoding: "utf8", timeout: 15000,
    env: fake.env({ ...process.env, HERDR_BOTS_HOME: home, HC_TERMINAL_ID: "t1" }),
  });
  const reply = confirmedCollab(home, run("reply"));
  assert.equal(reply.progressSeq, 4);
  assert.equal(reply.targetInboxSeq, 7);
  assert.equal(fake.readState().terminals[0].labels["bots.state"], "replied");
  const sent = confirmedCollab(home, run("send"));
  assert.equal(sent.receipt.to, "t3");
  assert.equal(sent.targetInboxSeq, 1);
  assert.deepEqual(fake.logs().filter(entry => entry.cmd === "send-delivered").map(entry => entry.text), ["[RESULT] ready", "next"]);
  const closed = run("close");
  assert.equal(closed.status, 0, closed.stderr);
  const [owner, child] = JSON.parse(closed.stdout).results;
  assert.equal(owner.stage, "guard");
  assert.equal(child.ok, true);
  assert.equal(child.operation, "kill+rm");
  assert.deepEqual(fake.readState().terminals.map(terminal => terminal.address), ["t1", "t2"]);
});
