import type { VisibleTreeEntryRow, VisibleTreeRow } from "./model.js";

export type TreeMenuSource = "keyboard" | "context-key" | "pointer";

export interface TreeContextMenuState {
  readonly path: string;
  readonly kind: "dir" | "file";
  readonly source: TreeMenuSource;
  readonly x: number | null;
  readonly y: number | null;
}

export interface TreeNavigationState {
  readonly selectedPath: string | null;
  readonly contextMenu: TreeContextMenuState | null;
}

export interface TreeKeyInput {
  readonly key: string;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
}

export type TreeKeyCommand =
  | { readonly type: "none" }
  | { readonly type: "select"; readonly path: string }
  | { readonly type: "toggle-dir"; readonly path: string }
  | { readonly type: "preview-file"; readonly path: string }
  | { readonly type: "open-menu"; readonly menu: TreeContextMenuState }
  | { readonly type: "close-menu" };

export interface TreeKeyResult {
  readonly navigation: TreeNavigationState;
  readonly command: TreeKeyCommand;
  readonly handled: boolean;
}

const NO_COMMAND: TreeKeyCommand = { type: "none" };

function isEntryRow(row: VisibleTreeRow): row is VisibleTreeEntryRow {
  return row.kind === "entry";
}

export function createTreeNavigation(): TreeNavigationState {
  return { selectedPath: null, contextMenu: null };
}

export function selectTreeRow(navigation: TreeNavigationState, path: string): TreeNavigationState {
  if (navigation.selectedPath === path) return navigation;
  return { ...navigation, selectedPath: path };
}

export function closeTreeContextMenu(navigation: TreeNavigationState): TreeNavigationState {
  if (!navigation.contextMenu) return navigation;
  return { ...navigation, contextMenu: null };
}

export function findEntryRow(rows: readonly VisibleTreeRow[], path: string): VisibleTreeEntryRow | null {
  for (const row of rows) {
    if (isEntryRow(row) && row.path === path) return row;
  }
  return null;
}

export function rowIndexForPath(rows: readonly VisibleTreeRow[], path: string): number {
  return rows.findIndex(row => isEntryRow(row) && row.path === path);
}

export function openTreeContextMenu(
  navigation: TreeNavigationState,
  rows: readonly VisibleTreeRow[],
  path: string,
  source: TreeMenuSource = "pointer",
  point: { readonly x: number; readonly y: number } | null = null,
): TreeNavigationState {
  const row = findEntryRow(rows, path);
  if (!row) return navigation;
  return {
    selectedPath: path,
    contextMenu: {
      path,
      kind: row.entry.kind,
      source,
      x: point ? point.x : null,
      y: point ? point.y : null,
    },
  };
}

export function reconcileTreeNavigation(
  navigation: TreeNavigationState,
  rows: readonly VisibleTreeRow[],
): TreeNavigationState {
  const selectedPath = navigation.selectedPath !== null && findEntryRow(rows, navigation.selectedPath)
    ? navigation.selectedPath
    : null;
  const contextMenu = navigation.contextMenu && findEntryRow(rows, navigation.contextMenu.path)
    ? navigation.contextMenu
    : null;
  if (selectedPath === navigation.selectedPath && contextMenu === navigation.contextMenu) return navigation;
  return { selectedPath, contextMenu };
}

function selectResult(navigation: TreeNavigationState, path: string): TreeKeyResult {
  return {
    navigation: selectTreeRow(navigation, path),
    command: { type: "select", path },
    handled: true,
  };
}

function commandResult(navigation: TreeNavigationState, command: TreeKeyCommand, handled = true): TreeKeyResult {
  return { navigation, command, handled };
}

function firstChildEntry(rows: readonly VisibleTreeRow[], row: VisibleTreeEntryRow): VisibleTreeEntryRow | null {
  const rowIndex = rows.indexOf(row);
  if (rowIndex < 0) return null;
  for (let index = rowIndex + 1; index < rows.length; index += 1) {
    const candidate = rows[index]!;
    if (candidate.depth <= row.depth) return null;
    if (isEntryRow(candidate)) return candidate;
  }
  return null;
}

function moveSelection(navigation: TreeNavigationState, entries: readonly VisibleTreeEntryRow[], direction: 1 | -1): TreeKeyResult {
  if (entries.length === 0) return commandResult(navigation, NO_COMMAND, false);
  const currentIndex = entries.findIndex(entry => entry.path === navigation.selectedPath);
  const targetIndex = currentIndex < 0
    ? (direction > 0 ? 0 : entries.length - 1)
    : Math.min(entries.length - 1, Math.max(0, currentIndex + direction));
  const target = entries[targetIndex]!;
  if (target.path === navigation.selectedPath) return commandResult(navigation, NO_COMMAND);
  return selectResult(navigation, target.path);
}

function handleMenuKey(
  navigation: TreeNavigationState,
  selected: VisibleTreeEntryRow,
  source: "keyboard" | "context-key",
): TreeKeyResult {
  const menu: TreeContextMenuState = {
    path: selected.path,
    kind: selected.entry.kind,
    source,
    x: null,
    y: null,
  };
  return {
    navigation: { ...navigation, contextMenu: menu },
    command: { type: "open-menu", menu },
    handled: true,
  };
}

export function reduceTreeKey(
  navigation: TreeNavigationState,
  rows: readonly VisibleTreeRow[],
  input: TreeKeyInput,
): TreeKeyResult {
  if (input.key === "Escape") {
    if (!navigation.contextMenu) return commandResult(navigation, NO_COMMAND, false);
    return commandResult(closeTreeContextMenu(navigation), { type: "close-menu" });
  }
  if (input.ctrlKey || input.metaKey || input.altKey) return commandResult(navigation, NO_COMMAND, false);
  const base = navigation.contextMenu ? closeTreeContextMenu(navigation) : navigation;
  const wantsMenu = input.key === "ContextMenu" || (input.key === "F10" && input.shiftKey === true);
  if (wantsMenu) {
    const selected = findEntryRow(rows, base.selectedPath ?? "");
    if (!selected) return commandResult(navigation, NO_COMMAND, false);
    return handleMenuKey(base, selected, input.key === "ContextMenu" ? "context-key" : "keyboard");
  }
  const entries = rows.filter(isEntryRow);
  if (input.key === "ArrowDown") return moveSelection(base, entries, 1);
  if (input.key === "ArrowUp") return moveSelection(base, entries, -1);
  const selected = findEntryRow(rows, base.selectedPath ?? "");
  if (input.key === "ArrowRight") {
    if (!selected) return commandResult(navigation, NO_COMMAND, false);
    if (selected.entry.kind !== "dir") return commandResult(base, NO_COMMAND);
    if (!selected.expanded) return commandResult(base, { type: "toggle-dir", path: selected.path });
    const child = firstChildEntry(rows, selected);
    return child ? selectResult(base, child.path) : commandResult(base, NO_COMMAND);
  }
  if (input.key === "ArrowLeft") {
    if (!selected) return commandResult(navigation, NO_COMMAND, false);
    if (selected.entry.kind === "dir" && selected.expanded) {
      return commandResult(base, { type: "toggle-dir", path: selected.path });
    }
    const parent = selected.parentPath ? findEntryRow(rows, selected.parentPath) : null;
    return parent ? selectResult(base, parent.path) : commandResult(base, NO_COMMAND);
  }
  if (input.key === "Enter") {
    if (!selected) return commandResult(navigation, NO_COMMAND, false);
    if (selected.entry.kind === "dir") return commandResult(base, { type: "toggle-dir", path: selected.path });
    return commandResult(base, { type: "preview-file", path: selected.path });
  }
  return commandResult(navigation, NO_COMMAND, false);
}
