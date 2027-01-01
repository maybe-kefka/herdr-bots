import type { BoardItem } from "@herdr-bots/protocol";
import { listBoardItems, queryBoardItems } from "@herdr-bots/collab/asks";
import { readTaskWorkspaceLocation, readWorkspaceLocation } from "@herdr-bots/collab/assets";
import { sameBoardHome } from "@herdr-bots/collab/paths";
import { createCollaboration } from "@herdr-bots/collab/scoped";

interface OfflineWorkspaceScope {
  readonly registered: boolean;
  readonly workspaceId: string;
}

// Offline CLI/TUI reads mirror the online home filter: only the caller workspace's
// own scope and its task-scoped records are visible, and unregistered workspaces
// see an empty list without creating a store.
function resolveOfflineWorkspaceScope(storeHome: string, workspaceHome: string): OfflineWorkspaceScope {
  if (sameBoardHome(workspaceHome, storeHome)) {
    return { registered: true, workspaceId: createCollaboration({ home: storeHome }).workspace().scope.workspaceId };
  }
  const workspaceId = createCollaboration({ home: workspaceHome }).workspace().scope.workspaceId;
  const location = readWorkspaceLocation(storeHome, workspaceId);
  return location?.registered
    ? { registered: true, workspaceId: location.id }
    : { registered: false, workspaceId: "" };
}

function boundTaskItems(storeHome: string, boundTaskId: string | undefined): BoardItem[] {
  if (!boundTaskId || !readTaskWorkspaceLocation(storeHome, boundTaskId)) return [];
  return listBoardItems(storeHome).filter(item => item.taskId === boundTaskId);
}

function sortItems(items: BoardItem[]): BoardItem[] {
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

// A bound task session keeps access to its own task-scoped items while its caller
// workspace still limits workspace-scoped visibility.
export function listOfflineWorkspaceItems(
  storeHome: string, workspaceHome: string, boundTaskId?: string,
): BoardItem[] {
  const scope = resolveOfflineWorkspaceScope(storeHome, workspaceHome);
  const items = scope.registered
    ? queryBoardItems(storeHome, { status: "all", workspaceId: scope.workspaceId }).items
    : [];
  const extra = boundTaskItems(storeHome, boundTaskId);
  if (extra.length === 0) return items;
  const merged = new Map(items.map(item => [item.id, item]));
  for (const item of extra) merged.set(item.id, item);
  return sortItems([...merged.values()]);
}

export function findOfflineWorkspaceItem(
  storeHome: string, workspaceHome: string, id: string, boundTaskId?: string,
): BoardItem | null {
  const scope = resolveOfflineWorkspaceScope(storeHome, workspaceHome);
  if (!scope.registered) return null;
  const page = queryBoardItems(storeHome, { status: "all", workspaceId: scope.workspaceId, id });
  const item = page.items.find(entry => entry.id === id);
  if (item) return item;
  return boundTaskItems(storeHome, boundTaskId).find(entry => entry.id === id) ?? null;
}

export function requireOfflineWorkspaceItem(
  storeHome: string, workspaceHome: string, id: string,
  options: { requireRegistered?: boolean; boundTaskId?: string } = {},
): BoardItem {
  const scope = resolveOfflineWorkspaceScope(storeHome, workspaceHome);
  if (!scope.registered) {
    if (options.requireRegistered) {
      throw new Error(`Workspace is not registered in store ${storeHome}: ${workspaceHome}`);
    }
    throw new Error(`Board item not found: ${id}`);
  }
  const item = findOfflineWorkspaceItem(storeHome, workspaceHome, id, options.boundTaskId);
  if (!item) throw new Error(`Board item not found: ${id}`);
  return item;
}
