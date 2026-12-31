import { randomUUID } from "node:crypto";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { bindTaskWorker } from "@herdr-bots/collab/task-workers";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { installFakeHc } from "./fake-hc.mjs";

export function seedTaskTrace(home: string, fake: ReturnType<typeof installFakeHc>) {
  const task = createTaskRecord({
    home, workspace: home, cwd: home, title: "Trace", source: "board",
    owner: { workspace: home, session: "resident", name: "supervisor", terminalId: "t9911" },
  });
  const worker = bindTaskWorker({
    home, taskId: task.id, workspace: home, ownerEpoch: 1, kind: "team", name: "crew",
    terminalId: "t-lead", reportToTerminalId: "t9911",
  }).roles[1];
  const run = randomUUID();
  const nested = randomUUID();
  const agent = (options: {
    address: string;
    role: string;
    parent: string;
    team?: string;
    runId?: string;
  }) => {
    const { address, role, parent, team = "crew", runId = run } = options;
    const dir = join(home, ".herdr-bots", "runtime", "sessions", "teams", team, runId, role);
    const id = randomUUID();
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `session_${id}.jsonl`);
    const envelope = address === "t-lead" ? `[TASK] task_id=${task.id} | Lead` : "[TASK] scope=inspect | Check";
    writeFileSync(file, [
      { type: "session", id, version: 3, cwd: home },
      { type: "message", message: { role: "user", content: envelope } },
      { type: "message", message: { role: "assistant", content: `Step from ${address}` } },
    ].map(row => JSON.stringify(row)).join("\n") + "\n");
    const labels: Record<string, string> = {
      kind: "agent", team, run: runId, role, bot: `${role}-bot`, "bots.home": home, "bots.cli": "pi", "bots.launch_id": id,
    };
    if (address === "t-lead") labels.task = task.id;
    else labels.scope = "inspect";
    return { file, terminal: {
      address, parent, labels, cwd: home, state: "live", status: { app: "pi", state: "working" },
      argv: ["env", "PRIVATE_ENV=credential", "pi", "--session-dir", dir, "--session-id", id],
    } };
  };
  const lead = agent({ address: "t-lead", role: "leader", parent: "t9911" });
  const member = agent({ address: "t-review", role: "reviewer", parent: "t-lead" });
  const child = agent({ address: "t-child", role: "leader", parent: "t-review", team: "child", runId: nested });
  child.terminal.labels.parent_run = run;
  const foreign = agent({ address: "t-foreign", role: "worker", parent: "t-lead" });
  foreign.terminal.labels.task = "other";
  fake.update(state => {
    state.terminals.push(child.terminal, member.terminal, lead.terminal, foreign.terminal,
      { ...member.terminal, address: "t-unrelated", parent: "t-other" },
      { ...member.terminal, address: "t-wrong", labels: { ...member.terminal.labels, run: "wrong" } },
      { address: "t-job", state: "live", labels: { kind: "job", job: "build", owner: "t-child", run: nested } },
      { address: "t-watch", state: "live", parent: "t-lead", labels: { kind: "watcher", run } });
    state.missedToken = Number(state.missedToken ?? 0) + 1;
  });
  return { task, worker, member, lead, child };
}
