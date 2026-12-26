import { useEffect, useRef, useState } from "preact/hooks";
import {
  fetchArtifactsSnapshot, fetchItemsSnapshot, fetchTerminalsSnapshot, fetchWorkspaces, type BoardLifecyclePayload,
} from "../../shared/api/endpoints.js";
import { DEFAULT_LIFECYCLE, type BoardLifecycle } from "../../shared/lib/lifecycle.js";
import { sortItems } from "../../entities/ask-item/model.js";
import type { BoardItem } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { ArtifactView } from "../../entities/artifact/types.js";
import {
  createSnapshotFenceState, reconcileArtifactsSnapshot, reconcileItemsSnapshot, reconcileTerminalsSnapshot,
  type SnapshotFenceState,
} from "./snapshot.js";
import { parseSseData, parseSseReason } from "./sse.js";

export function useBoardStream({ onError, onReset }: { onError: (error: unknown) => void; onReset?: () => void }) {
  const [hostHome, setHostHome] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<string[]>([]);
  const [items, setItems] = useState<BoardItem[]>([]);
  const [terminals, setTerminals] = useState<TerminalView[]>([]);
  const [terminalsAvailable, setTerminalsAvailable] = useState(true);
  const [artifacts, setArtifacts] = useState<ArtifactView[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [lifecycle, setLifecycle] = useState<BoardLifecycle>(DEFAULT_LIFECYCLE);
  const itemsRef = useRef<BoardItem[]>([]);
  const terminalsRef = useRef<TerminalView[]>([]);
  const terminalsAvailableRef = useRef(true);
  const artifactsRef = useRef<ArtifactView[]>([]);
  const itemsFenceRef = useRef<SnapshotFenceState>(createSnapshotFenceState());
  const terminalsFenceRef = useRef<SnapshotFenceState>(createSnapshotFenceState());
  const artifactsFenceRef = useRef<SnapshotFenceState>(createSnapshotFenceState());
  const stampRef = useRef(0);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onResetRef = useRef(onReset);
  onResetRef.current = onReset;
  itemsRef.current = items;
  terminalsRef.current = terminals;
  terminalsAvailableRef.current = terminalsAvailable;
  artifactsRef.current = artifacts;

  const nextStamp = () => {
    const next = Math.max(Date.now(), stampRef.current + 1);
    stampRef.current = next;
    return next;
  };

  const applyLifecycle = (data: unknown) => {
    if (!data || typeof data !== "object") return;
    const record = data as Record<string, unknown>;
    const nested = record.lifecycle && typeof record.lifecycle === "object"
      ? record.lifecycle as Record<string, unknown>
      : record;
    setLifecycle(prev => ({
      activeSessions: typeof nested.activeSessions === "number" ? nested.activeSessions : prev.activeSessions,
      autoShutdown: typeof nested.autoShutdown === "boolean" ? nested.autoShutdown : prev.autoShutdown,
      idleGraceMs: typeof nested.idleGraceMs === "number" ? nested.idleGraceMs : prev.idleGraceMs,
      shutdownAt: typeof nested.shutdownAt === "string" ? nested.shutdownAt : null,
    }));
  };

  const applyWorkspaces = (data: { hostHome?: string; home?: string; workspaces?: string[] } | null) => {
    if (!data) return;
    const host = data.hostHome ?? data.home;
    if (typeof host === "string") setHostHome(host);
    if (Array.isArray(data.workspaces)) setWorkspaces(data.workspaces.filter(entry => typeof entry === "string"));
  };

  const applyItems = (
    data: { home?: string; hostHome?: string; workspaces?: string[]; items?: BoardItem[]; lifecycle?: unknown } | null,
    requestedAt: number,
  ) => {
    if (!data) return;
    applyWorkspaces(data);
    if (Array.isArray(data.items)) {
      const result = reconcileItemsSnapshot(itemsRef.current, data.items, {
        state: itemsFenceRef.current,
        requestedAt,
      });
      if (result.accepted) {
        itemsFenceRef.current = result.state;
        itemsRef.current = result.items;
        setItems(result.items);
      }
    }
    if (data.lifecycle !== undefined) applyLifecycle(data.lifecycle);
  };

  const applyArtifacts = (
    data: { home?: string; hostHome?: string; workspaces?: string[]; artifacts?: ArtifactView[] } | null,
    requestedAt: number,
  ) => {
    if (!data) return;
    applyWorkspaces(data);
    if (Array.isArray(data.artifacts)) {
      const result = reconcileArtifactsSnapshot(artifactsRef.current, data.artifacts, {
        state: artifactsFenceRef.current,
        requestedAt,
      });
      if (result.accepted) {
        artifactsFenceRef.current = result.state;
        artifactsRef.current = result.artifacts;
        setArtifacts(result.artifacts);
      }
    }
  };

  const applyTerminals = (
    data: { available?: boolean; terminals?: TerminalView[] } | null,
    requestedAt: number,
  ) => {
    if (!data) return;
    const result = reconcileTerminalsSnapshot(
      { terminals: terminalsRef.current, available: terminalsAvailableRef.current },
      { terminals: data.terminals ?? [], available: Boolean(data.available) },
      { state: terminalsFenceRef.current, requestedAt },
    );
    if (!result.accepted) return;
    terminalsFenceRef.current = result.state;
    terminalsRef.current = result.terminals;
    terminalsAvailableRef.current = result.available;
    setTerminals(result.terminals);
    setTerminalsAvailable(result.available);
  };

  const beginLocalMutation = () => {
    const stamp = nextStamp();
    itemsFenceRef.current = { ...itemsFenceRef.current, lastMutationAt: stamp };
    terminalsFenceRef.current = { ...terminalsFenceRef.current, lastMutationAt: stamp };
    artifactsFenceRef.current = { ...artifactsFenceRef.current, lastMutationAt: stamp };
    return stamp;
  };

  const updateItemLocal = (item: BoardItem) => {
    const stamp = nextStamp();
    itemsFenceRef.current = { ...itemsFenceRef.current, lastMutationAt: stamp };
    const key = `${item.home}|${item.id}`;
    const index = itemsRef.current.findIndex(entry => `${entry.home}|${entry.id}` === key);
    const next = index >= 0
      ? itemsRef.current.map((entry, i) => (i === index ? item : entry))
      : [item, ...itemsRef.current];
    const sorted = sortItems(next);
    itemsRef.current = sorted;
    setItems(sorted);
  };

  const refreshTerminals = async () => {
    const requestedAt = nextStamp();
    try {
      const data = await fetchTerminalsSnapshot<TerminalView>("all");
      applyTerminals(data, requestedAt);
    } catch {
      /* surfaced by SSE reconnect / next poll */
    }
  };

  const refreshArtifacts = async () => {
    const requestedAt = nextStamp();
    try {
      const data = await fetchArtifactsSnapshot<ArtifactView>();
      applyArtifacts(data, requestedAt);
    } catch (error) {
      onErrorRef.current(error);
    }
  };

  useEffect(() => {
    let disposed = false;
    const loadInitial = async () => {
      const requestedAt = nextStamp();
      try {
        const [ws, itemData, termData, artifactData] = await Promise.all([
          fetchWorkspaces(),
          fetchItemsSnapshot<BoardItem>(),
          fetchTerminalsSnapshot<TerminalView>("all"),
          fetchArtifactsSnapshot<ArtifactView>(),
        ]);
        if (disposed) return;
        applyWorkspaces(ws);
        applyItems(itemData, requestedAt);
        applyTerminals(termData, requestedAt);
        applyArtifacts(artifactData, requestedAt);
      } catch (error) {
        onErrorRef.current(error);
      }
    };
    void loadInitial();

    const poll = () => {
      const itemsRequestedAt = nextStamp();
      void fetchItemsSnapshot<BoardItem>().then(data => applyItems(data, itemsRequestedAt)).catch(() => undefined);
      void refreshTerminals();
      const artifactsRequestedAt = nextStamp();
      void fetchArtifactsSnapshot<ArtifactView>().then(data => applyArtifacts(data, artifactsRequestedAt)).catch(() => undefined);
    };

    if (typeof EventSource === "undefined") {
      setSseConnected(false);
      const timer = setInterval(poll, 5000);
      return () => { disposed = true; clearInterval(timer); };
    }
    const source = new EventSource("/api/events");
    source.onopen = () => setSseConnected(true);
    source.onerror = () => setSseConnected(false);
    source.addEventListener("ready", event => {
      const data = parseSseData<Record<string, unknown> & BoardLifecyclePayload>(event);
      if (!data) return;
      const requestedAt = nextStamp();
      applyWorkspaces(data as { hostHome?: string; workspaces?: string[] });
      applyLifecycle(data);
      applyArtifacts(data as { hostHome?: string; workspaces?: string[]; artifacts?: ArtifactView[] }, requestedAt);
    });
    source.addEventListener("lifecycle", event => {
      const data = parseSseData(event);
      if (data) applyLifecycle(data);
    });
    source.addEventListener("workspaces", event => {
      const data = parseSseData(event);
      if (data) applyWorkspaces(data);
    });
    const handleItemsEvent = (event: Event) => {
      const data = parseSseData<{ hostHome?: string; workspaces?: string[]; items?: BoardItem[]; lifecycle?: unknown; reason?: unknown }>(event);
      if (!data) return;
      const reason = parseSseReason(data.reason);
      if (reason === "reset") onResetRef.current?.();
      applyItems(data, nextStamp());
    };
    source.addEventListener("items", handleItemsEvent);
    const handleTerminalsEvent = (event: Event) => {
      const data = parseSseData<{ available?: boolean; terminals?: TerminalView[]; reason?: unknown }>(event);
      if (!data) return;
      applyTerminals(data, nextStamp());
    };
    source.addEventListener("terminals", handleTerminalsEvent);
    const handleArtifactsEvent = (event: Event) => {
      const data = parseSseData<{ hostHome?: string; workspaces?: string[]; artifacts?: ArtifactView[]; reason?: unknown }>(event);
      if (!data) return;
      applyArtifacts(data, nextStamp());
    };
    source.addEventListener("artifacts", handleArtifactsEvent);
    const timer = setInterval(() => {
      if (source.readyState !== 1) poll();
    }, 5000);
    return () => {
      disposed = true;
      clearInterval(timer);
      source.close();
    };
  }, []);

  return {
    hostHome, workspaces, items, terminals, terminalsAvailable, artifacts, sseConnected, lifecycle,
    beginLocalMutation, updateItemLocal, refreshTerminals, refreshArtifacts,
  };
}
