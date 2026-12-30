import assert from "node:assert/strict";
import test from "node:test";
import { buildTerminalForest, countTreeNodes, type TerminalTreeNode, type TerminalTreeRoot, type TerminalTreeRow } from "@herdr-bots/board-ui/shared/lib/terminal-tree";

interface SampleTerminal extends TerminalTreeNode {
  cwd?: string;
}

function terminal(address: string, group: TerminalTreeNode["group"], state: string, parent: string | null = null, name: string | null = null): SampleTerminal {
  return { address, name: name ?? address, parent, group, state };
}

function addresses<T extends TerminalTreeNode>(rows: TerminalTreeRoot<T>[]): string[] {
  return rows.map(root => root.node.terminal.address);
}

test("builds a real parent-child forest with missing or null parents as roots", () => {
  const forest = buildTerminalForest([
    terminal("t-root", "working", "live", null, "root"),
    terminal("t-child", "working", "live", "t-root", "child"),
    terminal("t-grand", "idle", "live", "t-child", "grand"),
    terminal("t-orphan", "idle", "live", "t-missing", "orphan"),
  ]);

  assert.deepEqual(addresses(forest.active), ["t-root", "t-orphan"]);
  assert.equal(forest.finished.length, 0);
  assert.equal(forest.active[0].finishedOnly, false);
  assert.equal(forest.active[0].node.terminal.address, "t-root");
  assert.equal(forest.active[0].node.children[0].terminal.address, "t-child");
  assert.equal(forest.active[0].node.children[0].children[0].terminal.address, "t-grand");
  assert.equal(countTreeNodes(forest.active[0].node), 3);
  assert.equal(forest.active[1].node.children.length, 0);
});

test("sorts siblings by group priority and stable address/name while preserving each terminal once", () => {
  const forest = buildTerminalForest([
    terminal("t-f", "finished", "finished", null),
    terminal("t-i-b", "idle", "live", null),
    terminal("t-w", "working", "live", null),
    terminal("t-a", "needs_attention", "live", null),
    terminal("t-i-a", "idle", "live", null),
    terminal("t-c", "working", "live", "t-a"),
    terminal("t-b", "working", "live", "t-a"),
  ]);

  assert.deepEqual(addresses(forest.active), ["t-a", "t-w", "t-i-a", "t-i-b"]);
  assert.equal(forest.finished.length, 1);
  assert.equal(forest.finished[0].node.terminal.address, "t-f");
  assert.deepEqual(forest.active[0].node.children.map(child => child.terminal.address), ["t-b", "t-c"]);
});

test("breaks self cycles and multi-node cycles deterministically without dropping terminals", () => {
  const forest = buildTerminalForest([
    terminal("t-self", "working", "live", "t-self"),
    terminal("t-a", "working", "live", "t-b"),
    terminal("t-b", "working", "live", "t-a"),
    terminal("t-c", "idle", "live", "t-b"),
    terminal("t-d", "idle", "live", "t-c"),
  ]);

  const roots = forest.active.map(root => root.node.terminal.address).sort();
  assert.deepEqual(roots, ["t-b", "t-self"]);
  const seen = new Set<string>();
  const visit = (row: TerminalTreeRow<SampleTerminal>) => {
    assert.equal(seen.has(row.terminal.address), false, `duplicate ${row.terminal.address}`);
    seen.add(row.terminal.address);
    for (const child of row.children) visit(child);
  };
  for (const root of forest.active) visit(root.node);
  assert.deepEqual([...seen].sort(), ["t-a", "t-b", "t-c", "t-d", "t-self"]);
  // t-a -> t-b is cut at a deterministic edge; the remaining chain stays attached.
  const allChildren = forest.active.flatMap(root => root.node.children.map(child => child.terminal.address));
  assert.ok(allChildren.includes("t-c"));
  assert.equal(countTreeNodes(forest.active.find(root => root.node.terminal.address === "t-b")!.node), 4);
});

test("classifies finished-only root subtrees separately from active subtrees with finished descendants", () => {
  const forest = buildTerminalForest([
    terminal("t-live-parent", "working", "live", null),
    terminal("t-done-child", "finished", "finished", "t-live-parent"),
    terminal("t-done-root", "finished", "finished", null),
    terminal("t-done-child-2", "finished", "finished", "t-done-root"),
    terminal("t-idle-root", "idle", "idle", null),
  ]);

  assert.deepEqual(addresses(forest.active), ["t-live-parent", "t-idle-root"]);
  assert.equal(forest.active[0].finishedOnly, false);
  assert.equal(forest.active[0].node.children[0].terminal.address, "t-done-child");
  assert.deepEqual(addresses(forest.finished), ["t-done-root"]);
  assert.equal(forest.finished[0].finishedOnly, true);
  assert.equal(countTreeNodes(forest.finished[0].node), 2);
});

test("returns an empty forest for no terminals and handles duplicate addresses once", () => {
  assert.deepEqual(buildTerminalForest([]), { active: [], finished: [] });
  const forest = buildTerminalForest([
    terminal("t-dup", "working", "live", null),
    terminal("t-dup", "idle", "live", null),
  ]);
  assert.equal(forest.active.length, 1);
  assert.equal(countTreeNodes(forest.active[0].node), 1);
});
