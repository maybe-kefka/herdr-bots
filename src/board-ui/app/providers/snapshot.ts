export type SnapshotReason = "reset" | "update";

export interface SnapshotFenceState {
  appliedRequestedAt: number;
  lastMutationAt: number;
}

export function createSnapshotFenceState(): SnapshotFenceState {
  return { appliedRequestedAt: 0, lastMutationAt: 0 };
}

export function shouldAcceptSnapshot(state: SnapshotFenceState, requestedAt: number): boolean {
  return requestedAt >= state.appliedRequestedAt && requestedAt >= state.lastMutationAt;
}

export interface SnapshotReconcileResult<T> {
  value: T;
  state: SnapshotFenceState;
  accepted: boolean;
}

export function reconcileSnapshot<T>(
  previous: T,
  incoming: T,
  options: { state: SnapshotFenceState; requestedAt: number },
): SnapshotReconcileResult<T> {
  const { state, requestedAt } = options;
  if (!shouldAcceptSnapshot(state, requestedAt)) {
    return { value: previous, state, accepted: false };
  }
  return {
    value: incoming,
    state: { ...state, appliedRequestedAt: requestedAt },
    accepted: true,
  };
}

export interface SnapshotItemLike {
  home: string;
  id: string;
  createdAt: string;
}

function sortItemsItems<T extends SnapshotItemLike>(list: T[]): T[] {
  return list.slice().sort((a, b) => {
    const byTime = String(b.createdAt).localeCompare(String(a.createdAt));
    return byTime || String(a.id).localeCompare(String(b.id));
  });
}

export function reconcileItemsSnapshot<T extends SnapshotItemLike>(
  previous: T[],
  incoming: T[],
  options: { state: SnapshotFenceState; requestedAt: number },
): { items: T[]; state: SnapshotFenceState; accepted: boolean } {
  const next = reconcileSnapshot(previous, sortItemsItems(incoming), options);
  return { items: next.value, state: next.state, accepted: next.accepted };
}

export interface SnapshotTerminalLike {
  address: string;
}

export function reconcileTerminalsSnapshot<T extends SnapshotTerminalLike>(
  previous: { terminals: T[]; available: boolean },
  incoming: { terminals: T[]; available?: boolean },
  options: { state: SnapshotFenceState; requestedAt: number },
): { terminals: T[]; available: boolean; state: SnapshotFenceState; accepted: boolean } {
  const next = reconcileSnapshot(previous, {
    terminals: incoming.terminals ?? [],
    available: Boolean(incoming.available),
  }, options);
  return {
    terminals: next.value.terminals,
    available: next.value.available,
    state: next.state,
    accepted: next.accepted,
  };
}

export interface SnapshotArtifactLike {
  home: string;
  id: string;
  updatedAt?: string;
}

function sortArtifactsItems<T extends SnapshotArtifactLike>(list: T[]): T[] {
  return list.slice().sort((a, b) =>
    String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")) ||
    String(a.home ?? "").localeCompare(String(b.home ?? "")) ||
    String(a.id ?? "").localeCompare(String(b.id ?? "")));
}

export function reconcileArtifactsSnapshot<T extends SnapshotArtifactLike>(
  previous: T[],
  incoming: T[],
  options: { state: SnapshotFenceState; requestedAt: number },
): { artifacts: T[]; state: SnapshotFenceState; accepted: boolean } {
  const next = reconcileSnapshot(previous, sortArtifactsItems(incoming), options);
  return { artifacts: next.value, state: next.state, accepted: next.accepted };
}
