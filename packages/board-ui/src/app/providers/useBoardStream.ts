import { useEffect, useRef, useState } from "preact/hooks";
import { boardEvents, supportsBoardEvents } from "../../shared/api/client.js";
import { boardHealthIssue, boardProtocolIssue } from "../../shared/api/protocol.js";
import {
  fetchArtifactsSnapshot, fetchBoardHealth, fetchItemsSnapshot, fetchTasks, fetchTerminalsSnapshot, fetchWorkspaces,
  type BoardLifecyclePayload, type BoardWorkspaceEntry, type BoardWorkspacesPayload,
} from "../../shared/api/endpoints.js";
import { DEFAULT_LIFECYCLE, mergeLifecycle, type BoardLifecycle } from "../../shared/lib/lifecycle.js";
import { reconcileItemUpdate, sortItems } from "../../entities/ask-item/model.js";
import type { BoardItem } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { ArtifactView } from "../../entities/artifact/types.js";
import { reconcileTaskUpdate } from "../../entities/task/model.js";
import type { TaskRecord } from "../../entities/task/types.js";
import {
  createSnapshotFenceState, reconcileArtifactsSnapshot, reconcileItemsSnapshot, reconcileSnapshot, reconcileTerminalsSnapshot,
  type SnapshotFenceState,
} from "./snapshot.js";
import { parseSseData, parseSseReason } from "./sse.js";
import {
  isBoardFsEvent, publishFsConnection, publishFsDisconnect, publishFsEvent,
} from "../../shared/lib/fs-stream.js";

async function checkBoardProtocol(): Promise<string | null> {
  try {
    return boardProtocolIssue(await fetchBoardHealth());
  } catch (error) {
    return boardHealthIssue(error);
  }
}

export function useBoardStream({ onError, onReset }: { onError: (error: unknown) => void; onReset?: () => void }) {
  const [hostHome, setHostHome] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<string[]>([]);
  const [defaultWorkspace, setDefaultWorkspace] = useState<string | null>(null);
  const [defaultWorkspaceSource, setDefaultWorkspaceSource] = useState<"host" | "config" | "board" | null>(null);
  const [defaultWorkspaceError, setDefaultWorkspaceError] = useState<string | null>(null);
  const [workspaceEntries, setWorkspaceEntries] = useState<BoardWorkspaceEntry[]>([]);
  const [items, setItems] = useState<BoardItem[]>([]);
  const [terminals, setTerminals] = useState<TerminalView[]>([]);
  const [terminalsAvailable, setTerminalsAvailable] = useState(true);
  const [artifacts, setArtifacts] = useState<ArtifactView[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [lifecycle, setLifecycle] = useState<BoardLifecycle>(DEFAULT_LIFECYCLE);
  const [protocolReady, setProtocolReady] = useState(false);
  const [protocolError, setProtocolError] = useState<string | null>(null);
  const itemsRef = useRef<BoardItem[]>([]);
  const terminalsRef = useRef<TerminalView[]>([]);
  const terminalsAvailableRef = useRef(true);
  const artifactsRef = useRef<ArtifactView[]>([]);
  const tasksRef = useRef<TaskRecord[]>([]);
  const itemsFenceRef = useRef<SnapshotFenceState>(createSnapshotFenceState());
  const terminalsFenceRef = useRef<SnapshotFenceState>(createSnapshotFenceState());
  const artifactsFenceRef = useRef<SnapshotFenceState>(createSnapshotFenceState());
  const tasksFenceRef = useRef<SnapshotFenceState>(createSnapshotFenceState());
  const stampRef = useRef(0);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onResetRef = useRef(onReset);
  onResetRef.current = onReset;
  itemsRef.current = items;
  terminalsRef.current = terminals;
  terminalsAvailableRef.current = terminalsAvailable;
  artifactsRef.current = artifacts;
  tasksRef.current = tasks;
  const nextStamp = () => {
    const next = Math.max(Date.now(), stampRef.current + 1);
    stampRef.current = next;
    return next;
  };
  const applyLifecycle = (data: unknown) => {
    setLifecycle(prev => mergeLifecycle(prev, data));
  };

  const applyWorkspaces = (data: (
    Partial<Omit<BoardWorkspacesPayload, "workspaces">> & {
      hostHome?: string; home?: string; workspaces?: readonly string[];
    }
  ) | null) => {
    if (!data) return;
    const host = typeof data.hostHome === "string" ? data.hostHome : data.home;
    if (typeof host === "string") setHostHome(host);
    const list = Array.isArray(data.workspaces)
      ? data.workspaces.filter((entry): entry is string => typeof entry === "string")
      : null;
    if (list) setWorkspaces(list);
    if (typeof data.defaultWorkspace === "string") setDefaultWorkspace(data.defaultWorkspace);
    else if (list && typeof host === "string") setDefaultWorkspace(current => current ?? host);
    if (data.defaultWorkspaceSource === "host" || data.defaultWorkspaceSource === "config" || data.defaultWorkspaceSource === "board") {
      setDefaultWorkspaceSource(data.defaultWorkspaceSource);
    }
    if (typeof data.defaultWorkspaceError === "string") setDefaultWorkspaceError(data.defaultWorkspaceError);
    else if (data.defaultWorkspaceError === null) setDefaultWorkspaceError(null);
    if (Array.isArray(data.entries)) setWorkspaceEntries([...data.entries]);
    else if (list && typeof host === "string") {
      const fallbackDefault = typeof data.defaultWorkspace === "string" ? data.defaultWorkspace : host;
      setWorkspaceEntries(list.map(path => ({
        path, name: path.split(/[\\/]/).filter(Boolean).pop() ?? path,
        host: path === host, valid: true, isDefault: path === fallbackDefault,
      })));
    }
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

  const sortTasks = (list: TaskRecord[]) => [...list].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id));

  const applyTaskLocal = (incoming: TaskRecord) => {
    const index = tasksRef.current.findIndex(entry => entry.id === incoming.id);
    const current = tasksRef.current[index];
    const task = reconcileTaskUpdate(current, incoming);
    if (task === current) return task;
    tasksFenceRef.current = { ...tasksFenceRef.current, lastMutationAt: nextStamp() };
    const next = index >= 0
      ? tasksRef.current.map((entry, position) => (position === index ? task : entry))
      : [task, ...tasksRef.current];
    const sorted = sortTasks(next);
    tasksRef.current = sorted;
    setTasks(sorted);
    return task;
  };

  const applyTasks = (data: { tasks?: TaskRecord[] } | null, requestedAt: number) => {
    if (!data || !Array.isArray(data.tasks)) return;
    const result = reconcileSnapshot(tasksRef.current, sortTasks(data.tasks), {
      state: tasksFenceRef.current, requestedAt,
    });
    if (!result.accepted) return;
    tasksFenceRef.current = result.state;
    tasksRef.current = result.value;
    setTasks(result.value);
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
      ? itemsRef.current.map((entry, i) => (i === index ? reconcileItemUpdate(entry, item) : entry))
      : [item, ...itemsRef.current];
    const sorted = sortItems(next);
    itemsRef.current = sorted;
    setItems(sorted);
  };

  const refreshTerminals = async (): Promise<TerminalView[] | null> => {
    const requestedAt = nextStamp();
    try {
      const data = await fetchTerminalsSnapshot<TerminalView>("all");
      applyTerminals(data, requestedAt);
      return data.terminals ?? [];
    } catch {
      return null;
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
    let connection: ReturnType<typeof boardEvents> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const failProtocol = (message: string) => {
      if (disposed) return;
      connection?.close();
      connection = null;
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      setSseConnected(false);
      setProtocolReady(false);
      setProtocolError(message);
      publishFsDisconnect();
    };
    const start = async () => {
      const issue = await checkBoardProtocol();
      if (disposed) return;
      if (issue) {
        failProtocol(issue);
        return;
      }
      setProtocolReady(true);
      const loadInitial = async () => {
        const requestedAt = nextStamp();
        try {
          const [ws, itemData, termData, artifactData, taskData] = await Promise.all([
            fetchWorkspaces(),
            fetchItemsSnapshot<BoardItem>(),
            fetchTerminalsSnapshot<TerminalView>("all"),
            fetchArtifactsSnapshot<ArtifactView>(),
            fetchTasks(),
          ]);
          if (disposed) return;
          applyWorkspaces(ws);
          applyItems(itemData, requestedAt);
          applyTerminals(termData, requestedAt);
          applyArtifacts(artifactData, requestedAt);
          applyTasks(taskData, requestedAt);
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
        const tasksRequestedAt = nextStamp();
        void fetchTasks().then(data => applyTasks(data, tasksRequestedAt)).catch(() => undefined);
      };

      if (!supportsBoardEvents()) {
        setSseConnected(false);
        pollTimer = setInterval(poll, 5000);
        return;
      }
      const source = boardEvents("/api/events");
      connection = source;
      source.onopen = () => setSseConnected(true);
      source.onerror = () => {
        setSseConnected(false);
        publishFsDisconnect();
      };
      source.addEventListener("ready", event => {
        const data = parseSseData<Record<string, unknown> & BoardLifecyclePayload>(event);
        if (!data) return;
        const issue = boardProtocolIssue(data);
        if (issue) {
          failProtocol(issue);
          return;
        }
        const requestedAt = nextStamp();
        applyWorkspaces(data as { hostHome?: string; workspaces?: string[] });
        applyLifecycle(data);
        applyArtifacts(data as { hostHome?: string; workspaces?: string[]; artifacts?: ArtifactView[] }, requestedAt);
        if (typeof data.clientId === "string" && data.clientId) {
          publishFsConnection(data.clientId, typeof data.fsSeq === "number" ? data.fsSeq : 0);
        }
      });
      source.addEventListener("fs", event => {
        const data = parseSseData<unknown>(event);
        if (isBoardFsEvent(data)) publishFsEvent(data);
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
      const handleTasksEvent = (event: Event) => {
        const data = parseSseData<{ tasks?: TaskRecord[]; task?: TaskRecord; reason?: unknown }>(event);
        if (!data) return;
        if (Array.isArray(data.tasks)) applyTasks(data, nextStamp());
        else if (data.task) applyTaskLocal(data.task);
      };
      source.addEventListener("tasks", handleTasksEvent);
      pollTimer = setInterval(() => {
        if (source.readyState !== 1) poll();
      }, 5000);
    };
    void start();
    const timerCleanup = () => {
      disposed = true;
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
      publishFsDisconnect();
      connection?.close();
      connection = null;
    };
    return timerCleanup;
  }, []);

  return {
    hostHome, workspaces, defaultWorkspace, defaultWorkspaceSource, defaultWorkspaceError, workspaceEntries,
    items, terminals, terminalsAvailable, artifacts, tasks, sseConnected, lifecycle,
    protocolReady, protocolError,
    beginLocalMutation, updateItemLocal, applyTaskLocal, refreshTerminals, refreshArtifacts,
    applyWorkspaceSnapshot: applyWorkspaces,
  };
}

export function useWorkspaceBoundary({
  selectedWorkspace,
  workspaces,
  defaultWorkspace,
  onSelect,
}: {
  selectedWorkspace: string;
  workspaces: string[];
  defaultWorkspace: string | null;
  onSelect: (workspace: string) => void;
}) {
  useEffect(() => {
    if (selectedWorkspace === "all" || workspaces.length === 0) return;
    if (workspaces.includes(selectedWorkspace)) return;
    onSelect(defaultWorkspace && workspaces.includes(defaultWorkspace) ? defaultWorkspace : "all");
  }, [workspaces, selectedWorkspace, defaultWorkspace, onSelect]);
}
