import assert from "node:assert/strict";
import type { SessionTerminal } from "../../dist/types.js";
import { currentTaskOwner } from "../../dist/board/shared/tasks.js";
import { createTaskRecord } from "../../dist/board/store/index.js";
import { TranscriptStore } from "../../dist/board/store/transcript.js";
import { createSessionProvider } from "../../dist/runner/session-provider.js";

export async function checkResidentTranscript({ terminal, workspace, root }: {
  terminal: SessionTerminal; workspace: string; root: string;
}) {
  const cli = terminal.labels["bots.cli"];
  const store = new TranscriptStore(createSessionProvider({ [cli]: root }));
  const task = createTaskRecord({
    home: workspace, id: "alpha", title: "First", source: "board", workspace, cwd: workspace,
    owner: { session: "resident", workspace, name: terminal.labels.bot, terminalId: terminal.address },
  });
  const input = {
    terminal: { ...terminal, labels: { ...terminal.labels, task: task.id } }, workspaces: [workspace], limit: 60,
  };
  const drawer = await store.terminal(input);
  assert.equal(drawer.cli, cli);
  assert.match(JSON.stringify(drawer.entries), /Private other/);
  const snapshot = await store.task({ ...input, task, role: currentTaskOwner(task), revision: null });
  assert.ok("entries" in snapshot && snapshot.available);
  assert.equal(snapshot.cli, cli);
  assert.doesNotMatch(JSON.stringify(snapshot), /Private/);
  assert.deepEqual(snapshot.entries.map(entry => entry.kind === "assistant" ? entry.text : entry.kind),
    ["First", "tool", "Back", "tool"]);
  assert.match(JSON.stringify(snapshot.entries.at(-1)), /Local output/);
}
