export type TerminalTreeGroup = "working" | "needs_attention" | "idle" | "finished";

export interface TerminalTreeNode {
  address: string;
  name?: string | null;
  parent?: string | null;
  group: TerminalTreeGroup;
  state?: string;
}

export interface TerminalTreeRow<T extends TerminalTreeNode = TerminalTreeNode> {
  terminal: T;
  children: TerminalTreeRow<T>[];
}

export interface TerminalTreeRoot<T extends TerminalTreeNode = TerminalTreeNode> {
  node: TerminalTreeRow<T>;
  finishedOnly: boolean;
}

export interface TerminalForest<T extends TerminalTreeNode = TerminalTreeNode> {
  active: TerminalTreeRoot<T>[];
  finished: TerminalTreeRoot<T>[];
}

const GROUP_PRIORITY: Record<string, number> = {
  needs_attention: 0,
  working: 1,
  idle: 2,
  finished: 3,
};

function compareTerminals<T extends TerminalTreeNode>(a: T, b: T): number {
  const groupDelta = (GROUP_PRIORITY[a.group] ?? 99) - (GROUP_PRIORITY[b.group] ?? 99);
  if (groupDelta !== 0) return groupDelta;
  if (a.address !== b.address) return a.address < b.address ? -1 : 1;
  const aName = a.name ?? "";
  const bName = b.name ?? "";
  if (aName !== bName) return aName < bName ? -1 : 1;
  return 0;
}

function sortRows<T extends TerminalTreeNode>(rows: TerminalTreeRow<T>[]): void {
  rows.sort((a, b) => compareTerminals(a.terminal, b.terminal));
  for (const row of rows) {
    if (row.children.length > 1) sortRows(row.children);
  }
}

function subtreeFinishedOnly<T extends TerminalTreeNode>(row: TerminalTreeRow<T>): boolean {
  if (row.terminal.state !== "finished") return false;
  return row.children.every(child => subtreeFinishedOnly(child));
}

export function countTreeNodes<T extends TerminalTreeNode>(row: TerminalTreeRow<T>): number {
  let total = 1;
  for (const child of row.children) total += countTreeNodes(child);
  return total;
}

export function buildTerminalForest<T extends TerminalTreeNode>(terminals: readonly T[]): TerminalForest<T> {
  const byAddress = new Map<string, T>();
  for (const terminal of terminals) {
    if (!byAddress.has(terminal.address)) byAddress.set(terminal.address, terminal);
  }
  const addresses = [...byAddress.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const effectiveParent = new Map<string, string | null>();
  for (const address of addresses) {
    const candidate = byAddress.get(address)?.parent ?? null;
    effectiveParent.set(address, candidate !== null && candidate !== address && byAddress.has(candidate) ? candidate : null);
  }

  // Break parent-pointer cycles deterministically so every node renders exactly once.
  const visitState = new Map<string, 1 | 2>();
  for (const address of addresses) {
    if (visitState.get(address) === 2) continue;
    const path: string[] = [];
    let current: string | null = address;
    while (current !== null) {
      const state = visitState.get(current);
      if (state === 2) break;
      if (state === 1) {
        const closing = path[path.length - 1];
        if (closing !== undefined) effectiveParent.set(closing, null);
        break;
      }
      visitState.set(current, 1);
      path.push(current);
      current = effectiveParent.get(current) ?? null;
    }
    for (const node of path) visitState.set(node, 2);
  }

  const rows = new Map<string, TerminalTreeRow<T>>();
  for (const address of addresses) {
    rows.set(address, { terminal: byAddress.get(address) as T, children: [] });
  }
  const roots: TerminalTreeRow<T>[] = [];
  for (const address of addresses) {
    const row = rows.get(address);
    if (!row) continue;
    const parent = effectiveParent.get(address) ?? null;
    if (parent === null) {
      roots.push(row);
    } else {
      rows.get(parent)?.children.push(row);
    }
  }
  sortRows(roots);

  const active: TerminalTreeRoot<T>[] = [];
  const finished: TerminalTreeRoot<T>[] = [];
  for (const node of roots) {
    const finishedOnly = subtreeFinishedOnly(node);
    (finishedOnly ? finished : active).push({ node, finishedOnly });
  }
  return { active, finished };
}
