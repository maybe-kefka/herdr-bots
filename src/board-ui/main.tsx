import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./icons.js";
import { MarkdownView } from "./markdown.js";
import { baseName, GROUP_LABELS, TerminalDrawer, type TerminalGroup, type TerminalView } from "./terminal.js";
import { copyTextToClipboard } from "./clipboard.js";
import { buildTerminalForest, countTreeNodes, type TerminalTreeRow } from "../core/terminal-tree.js";

type BoardFieldType = "text" | "textarea" | "select" | "multiselect" | "boolean";

interface BoardField {
  name: string;
  type: BoardFieldType;
  label: string;
  required?: boolean;
  options?: string[];
  defaultValue?: string | boolean | string[];
}

interface BoardDelivery {
  status: "pending" | "delivering" | "delivered" | "delivery_failed";
  target: string | null;
  attempts: number;
  lastAttemptAt?: string;
  deliveredAt?: string;
  error?: string;
}

interface BoardItem {
  id: string;
  home: string;
  title: string;
  summary: string;
  scope: string | null;
  replyTo: string | null;
  bot: string | null;
  team: string | null;
  role: string | null;
  runId: string | null;
  status: "open" | "answered";
  fields: BoardField[];
  files: string[];
  answers?: Record<string, unknown>;
  answeredAt?: string;
  createdAt: string;
  updatedAt?: string;
  delivery: BoardDelivery;
}

interface BoardLifecycle {
  activeSessions: number;
  autoShutdown: boolean;
  idleGraceMs: number;
  shutdownAt: string | null;
}

type ConnectionBadgeTone = "active" | "countdown" | "muted";

const DEFAULT_LIFECYCLE: BoardLifecycle = {
  activeSessions: 0,
  autoShutdown: false,
  idleGraceMs: 0,
  shutdownAt: null,
};

function connectionBadgeInfo(lifecycle: BoardLifecycle, now: number): { tone: ConnectionBadgeTone; text: string; title: string } {
  const count = lifecycle.activeSessions;
  const graceSec = Math.max(0, Math.ceil(lifecycle.idleGraceMs / 1000));
  const shutdownAtMs = lifecycle.shutdownAt ? Date.parse(lifecycle.shutdownAt) : NaN;
  const countingDown = lifecycle.autoShutdown && count === 0 && Number.isFinite(shutdownAtMs);
  const remainingSec = countingDown ? Math.max(0, Math.ceil((shutdownAtMs - now) / 1000)) : 0;
  let tone: ConnectionBadgeTone = "muted";
  if (count > 0) tone = "active";
  else if (countingDown) tone = "countdown";
  const title = lifecycle.autoShutdown
    ? count > 0
      ? `${count} 个活跃连接维持看板运行（归零后 ${graceSec}s 自动关闭）`
      : countingDown
        ? `0 个活跃连接（看板将在 ${remainingSec}s 内自动关闭）`
        : "0 个活跃连接（自动托管模式）"
    : `${count} 个活跃连接（常驻模式，不会自动关闭）`;
  return { tone, text: String(count), title };
}

type InboxView = "inbox" | "failed" | "archived" | "all";
type View = InboxView | "kanban";

interface SplitFile {
  key: string;
  path: string;
  name: string;
  content: string;
  loading: boolean;
  error?: string;
}

const GROUPS: Array<{ key: TerminalGroup; label: string; zh: string }> = [
  { key: "working", label: "Working", zh: "运行中" },
  { key: "needs_attention", label: "Needs Attention", zh: "需关注" },
  { key: "idle", label: "Idle", zh: "空闲" },
  { key: "finished", label: "Finished", zh: "已结束" },
];

function itemKey(item: Pick<BoardItem, "home" | "id">): string {
  return `${item.home}|${item.id}`;
}

function deliveryStatus(item: BoardItem): BoardDelivery["status"] {
  return item.delivery?.status ?? "pending";
}

function isOpenItem(item: BoardItem): boolean {
  return item.status === "open";
}

function isDelivering(item: BoardItem): boolean {
  return deliveryStatus(item) === "delivering";
}

function isFailedItem(item: BoardItem): boolean {
  return deliveryStatus(item) === "delivery_failed";
}

function isArchivedItem(item: BoardItem): boolean {
  return !isOpenItem(item) && !isDelivering(item) && !isFailedItem(item);
}

function sortItems(list: BoardItem[]): BoardItem[] {
  return list.slice().sort((a, b) => {
    const byTime = String(b.createdAt).localeCompare(String(a.createdAt));
    return byTime || String(a.id).localeCompare(String(b.id));
  });
}

function formatAnswerValue(value: unknown): string {
  if (Array.isArray(value)) return value.length ? value.map(String).join(" / ") : "（未选）";
  if (typeof value === "boolean") return value ? "是（true）" : "否（false）";
  if (value === undefined || value === null || value === "") return "（未填写）";
  return String(value);
}

function relativeTime(iso: string | undefined): string {
  if (!iso) return "";
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  const diff = Date.now() - time;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  return new Date(time).toISOString().slice(0, 10);
}

function parseHashItem(): string | null {
  const match = /(?:^#|&)item=([^&]+)/.exec(window.location.hash || "");
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const init: RequestInit = { method: options.method ?? "GET", credentials: "same-origin", headers: {} };
  if (options.body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(options.body);
  }
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    throw new Error(`请求失败: ${error instanceof Error ? error.message : String(error)}`);
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const record = data as { error?: string } | null;
    throw new Error(record?.error || `HTTP ${response.status}`);
  }
  return data as T;
}

function itemDotClass(item: BoardItem): string {
  if (isOpenItem(item)) return "warn";
  if (isDelivering(item)) return "warn pulse";
  if (isFailedItem(item)) return "danger";
  return "ok";
}

function itemStatusText(item: BoardItem): string {
  if (isOpenItem(item)) return "待回答";
  if (isDelivering(item)) return "投递中";
  if (isFailedItem(item)) return "投递失败";
  return "已送达";
}

function App() {
  const [hostHome, setHostHome] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<string[]>([]);
  const [items, setItems] = useState<BoardItem[]>([]);
  const [terminals, setTerminals] = useState<TerminalView[]>([]);
  const [terminalsAvailable, setTerminalsAvailable] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [lifecycle, setLifecycle] = useState<BoardLifecycle>(DEFAULT_LIFECYCLE);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [selectedWorkspace, setSelectedWorkspace] = useState("all");
  const [scopeAll, setScopeAll] = useState(false);
  const [view, setView] = useState<View>("inbox");
  const [lastInboxView, setLastInboxView] = useState<InboxView>("inbox");
  const [kanbanMode, setKanbanMode] = useState<"tree" | "columns" | "runs">("tree");
  const [collapsedTreeIds, setCollapsedTreeIds] = useState<Set<string>>(() => new Set());
  const [finishedExpanded, setFinishedExpanded] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [splitFile, setSplitFile] = useState<SplitFile | null>(null);
  const [selectedTerminalId, setSelectedTerminalId] = useState<string | null>(null);
  const [forwardTargets, setForwardTargets] = useState<Record<string, string>>({});
  const [, setDraftVersion] = useState(0);
  const [toast, setToast] = useState<{ id: number; message: string; kind: "ok" | "error" } | null>(null);

  const draftsRef = useRef(new Map<string, Record<string, unknown>>());
  const errorsRef = useRef(new Map<string, Record<string, string>>());
  const fileCacheRef = useRef(new Map<string, string>());
  const toastCounter = useRef(0);
  const selectedTerminalRef = useRef<string | null>(null);
  const splitFileRef = useRef<SplitFile | null>(null);
  const jumpRef = useRef<(id: string) => void>(() => undefined);
  const hashAppliedRef = useRef<string | null>(null);
  selectedTerminalRef.current = selectedTerminalId;
  splitFileRef.current = splitFile;

  const showToast = (message: string, kind: "ok" | "error" = "ok") => {
    toastCounter.current += 1;
    setToast({ id: toastCounter.current, message, kind });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const counting = lifecycle.autoShutdown && lifecycle.activeSessions === 0 && Boolean(lifecycle.shutdownAt);
    if (!counting) return;
    setClockNow(Date.now());
    const timer = setInterval(() => setClockNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [lifecycle.autoShutdown, lifecycle.activeSessions, lifecycle.shutdownAt]);

  const reportApiError = (error: unknown) => {
    showToast(error instanceof Error ? error.message : String(error), "error");
  };

  const updateItem = (item: BoardItem) => {
    setItems(prev => {
      const key = itemKey(item);
      const index = prev.findIndex(entry => itemKey(entry) === key);
      if (index >= 0) {
        const next = prev.slice();
        next[index] = item;
        return sortItems(next);
      }
      return sortItems([item, ...prev]);
    });
  };

  const refreshTerminals = async () => {
    try {
      const data = await api<{ available: boolean; terminals: TerminalView[] }>("/api/terminals?scope=all");
      setTerminals(data.terminals ?? []);
      setTerminalsAvailable(Boolean(data.available));
    } catch {
      /* surfaced by SSE reconnect / next poll */
    }
  };

  const openTerminal = (idOrName: string | null) => {
    if (!idOrName) return;
    const terminal = terminals.find(entry => entry.address === idOrName || entry.name === idOrName);
    if (!terminal) {
      showToast(`终端 ${idOrName} 已退出或不在当前列表中`, "error");
      return;
    }
    setSelectedTerminalId(terminal.address);
  };

  useEffect(() => {
    let disposed = false;
    const applyWorkspaces = (data: { home?: string; hostHome?: string; workspaces?: string[] } | null) => {
      if (!data || disposed) return;
      const host = data.hostHome ?? data.home;
      if (typeof host === "string") setHostHome(host);
      if (Array.isArray(data.workspaces)) setWorkspaces(data.workspaces.filter(entry => typeof entry === "string"));
    };
    const applyLifecycle = (data: unknown) => {
      if (!data || disposed || typeof data !== "object") return;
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
    const applyItems = (data: { home?: string; hostHome?: string; workspaces?: string[]; items?: BoardItem[]; lifecycle?: unknown } | null) => {
      if (!data || disposed) return;
      applyWorkspaces(data);
      if (Array.isArray(data.items)) setItems(sortItems(data.items));
      if (data.lifecycle !== undefined) applyLifecycle(data.lifecycle);
    };
    const loadInitial = async () => {
      try {
        const [ws, itemData, termData] = await Promise.all([
          api<{ hostHome: string; workspaces: string[] }>("/api/workspaces"),
          api<{ hostHome: string; workspaces: string[]; items: BoardItem[]; lifecycle?: unknown }>("/api/items"),
          api<{ available: boolean; terminals: TerminalView[] }>("/api/terminals?scope=all"),
        ]);
        if (disposed) return;
        applyWorkspaces(ws);
        applyItems(itemData);
        setTerminals(termData.terminals ?? []);
        setTerminalsAvailable(Boolean(termData.available));
      } catch (error) {
        reportApiError(error);
      }
    };
    void loadInitial();

    if (typeof EventSource === "undefined") {
      setSseConnected(false);
    } else {
      const source = new EventSource("/api/events");
      source.onopen = () => setSseConnected(true);
      source.onerror = () => setSseConnected(false);
      source.addEventListener("ready", event => {
        try {
          const data = JSON.parse((event as MessageEvent).data);
          applyWorkspaces(data);
          applyLifecycle(data);
        } catch { /* ignore malformed frame */ }
      });
      source.addEventListener("lifecycle", event => {
        try {
          applyLifecycle(JSON.parse((event as MessageEvent).data));
        } catch { /* ignore malformed frame */ }
      });
      source.addEventListener("workspaces", event => {
        try {
          applyWorkspaces(JSON.parse((event as MessageEvent).data));
        } catch { /* ignore malformed frame */ }
      });
      source.addEventListener("items", event => {
        try {
          applyItems(JSON.parse((event as MessageEvent).data));
        } catch { /* ignore malformed frame */ }
      });
      source.addEventListener("terminals", event => {
        try {
          const data = JSON.parse((event as MessageEvent).data) as { available?: boolean; terminals?: TerminalView[] };
          if (disposed) return;
          setTerminals(data.terminals ?? []);
          setTerminalsAvailable(Boolean(data.available));
        } catch { /* ignore malformed frame */ }
      });
      const timer = setInterval(() => {
        if (source.readyState !== 1) {
          void api<{ items: BoardItem[] }>("/api/items").then(applyItems).catch(() => undefined);
          void refreshTerminals();
        }
      }, 5000);
      return () => {
        disposed = true;
        clearInterval(timer);
        source.close();
      };
    }
    const timer = setInterval(() => {
      void api<{ items: BoardItem[] }>("/api/items").then(applyItems).catch(() => undefined);
      void refreshTerminals();
    }, 5000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, []);

  const openFile = async (item: BoardItem, path: string) => {
    const key = `${itemKey(item)}|${path}`;
    if (splitFileRef.current?.key === key) {
      setSplitFile(null);
      return;
    }
    const name = baseName(path);
    const cached = fileCacheRef.current.get(key);
    if (cached !== undefined) {
      setSplitFile({ key, path, name, content: cached, loading: false });
      return;
    }
    setSplitFile({ key, path, name, content: "", loading: true });
    try {
      const data = await api<{ content?: string }>(
        `/api/items/file?home=${encodeURIComponent(item.home)}&id=${encodeURIComponent(item.id)}&path=${encodeURIComponent(path)}`,
      );
      const content = data.content ?? "";
      fileCacheRef.current.set(key, content);
      setSplitFile(prev => (prev && prev.key === key ? { ...prev, content, loading: false } : prev));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setSplitFile(prev => (prev && prev.key === key ? { ...prev, loading: false, error: message } : prev));
      showToast(message, "error");
    }
  };

  const writeDraft = (key: string, fieldName: string, value: unknown) => {
    let draft = draftsRef.current.get(key);
    if (!draft) {
      draft = {};
      draftsRef.current.set(key, draft);
    }
    draft[fieldName] = value;
    const errors = errorsRef.current.get(key);
    if (errors && errors[fieldName]) {
      delete errors[fieldName];
      if (!Object.keys(errors).length) errorsRef.current.delete(key);
    }
  };

  const setDraftText = (key: string, fieldName: string, value: string) => {
    const hadError = Boolean(errorsRef.current.get(key)?.[fieldName]);
    writeDraft(key, fieldName, value);
    if (hadError) setDraftVersion(v => v + 1);
  };

  const setDraftValue = (key: string, fieldName: string, value: unknown) => {
    writeDraft(key, fieldName, value);
    setDraftVersion(v => v + 1);
  };

  const toggleMultiValue = (key: string, fieldName: string, option: string, checked: boolean, current: unknown) => {
    const list = Array.isArray(current) ? current.filter((entry): entry is string => typeof entry === "string") : [];
    const next = checked ? [...new Set([...list, option])] : list.filter(entry => entry !== option);
    setDraftValue(key, fieldName, next);
  };

  const submitItem = async (item: BoardItem) => {
    const key = itemKey(item);
    const draft = draftsRef.current.get(key) ?? {};
    const answers: Record<string, unknown> = {};
    const errors: Record<string, string> = {};
    for (const field of item.fields ?? []) {
      const rawValue = Object.prototype.hasOwnProperty.call(draft, field.name) ? draft[field.name] : field.defaultValue;
      if (field.type === "boolean") {
        answers[field.name] = Boolean(rawValue);
      } else if (field.type === "multiselect") {
        const selected = Array.isArray(rawValue)
          ? rawValue.filter((entry): entry is string => typeof entry === "string" && Boolean(field.options?.includes(entry)))
          : [];
        answers[field.name] = selected;
        if (field.required && selected.length === 0) errors[field.name] = "请至少勾选一项";
      } else if (field.type === "select") {
        const value = typeof rawValue === "string" ? rawValue : "";
        if (field.required && !value) errors[field.name] = "此项为必填，请先选择";
        if (value !== "") answers[field.name] = value;
      } else {
        const value = typeof rawValue === "string" ? rawValue : "";
        if (field.required && !value.trim()) errors[field.name] = "此项为必填，请补充后再提交";
        if (field.required || value.trim() !== "") answers[field.name] = value;
      }
    }
    if (Object.keys(errors).length > 0) {
      errorsRef.current.set(key, errors);
      setDraftVersion(v => v + 1);
      showToast("请先补全表单中的必填字段", "error");
      return;
    }
    errorsRef.current.delete(key);
    try {
      const data = await api<{ item?: BoardItem }>("/api/items/submit", {
        method: "POST",
        body: { home: item.home, id: item.id, answers },
      });
      draftsRef.current.delete(key);
      if (data?.item) updateItem(data.item);
      setDraftVersion(v => v + 1);
      showToast("已保存答案并开始投递");
    } catch (error) {
      reportApiError(error);
    }
  };

  const deliverItem = async (item: BoardItem, replyTo: string | null) => {
    try {
      const body: Record<string, unknown> = { home: item.home, id: item.id };
      if (replyTo) body.replyTo = replyTo;
      const data = await api<{ item?: BoardItem }>("/api/items/deliver", { method: "POST", body });
      if (data?.item) updateItem(data.item);
      showToast(replyTo ? `已转发至 ${replyTo}` : "已重新投递");
    } catch (error) {
      reportApiError(error);
    }
  };

  const copyAttach = async (address: string) => {
    const command = `hc attach ${address}`;
    const copied = await copyTextToClipboard(command);
    if (copied) showToast(`已复制: ${command}`);
    else showToast(command);
  };

  const killTerminal = async (address: string) => {
    try {
      await api("/api/terminals/kill", { method: "POST", body: { id: address } });
      showToast(`已发送 kill: ${address}`);
      await refreshTerminals();
    } catch (error) {
      reportApiError(error);
    }
  };

  const rmTerminal = async (address: string) => {
    try {
      await api("/api/terminals/rm", { method: "POST", body: { id: address } });
      showToast(`已清理终端记录 ${address}`);
      setSelectedTerminalId(null);
      await refreshTerminals();
    } catch (error) {
      reportApiError(error);
    }
  };

  const filteredItems = items.filter(item => selectedWorkspace === "all" || item.home === selectedWorkspace);
  const inboxItems = filteredItems.filter(item => isOpenItem(item) || isDelivering(item));
  const failedItems = filteredItems.filter(isFailedItem);
  const archivedItems = filteredItems.filter(isArchivedItem);
  const listItems: BoardItem[] =
    view === "failed" ? failedItems
      : view === "archived" ? archivedItems
        : view === "all" ? filteredItems
          : inboxItems;
  const listHeading =
    view === "failed" ? "投递异常"
      : view === "archived" ? "已归档"
        : view === "all" ? "全部条目"
          : "待决收件箱";
  const selected = view === "kanban" ? null : (listItems.find(item => itemKey(item) === selectedKey) ?? listItems[0] ?? null);
  const selectedKeyActual = selected ? itemKey(selected) : null;
  const activeSplitFile = splitFile;

  const visibleTerminals = terminals.filter(terminal => {
    if (!scopeAll && !terminal.workspaceMatch) return false;
    if (selectedWorkspace !== "all") {
      if (terminal.workspace) return terminal.workspace === selectedWorkspace;
      return scopeAll;
    }
    return true;
  });
  const attentionTerms = visibleTerminals.filter(terminal => terminal.group === "needs_attention");
  const selectedTerminal = selectedTerminalId ? terminals.find(terminal => terminal.address === selectedTerminalId) ?? null : null;

  const linkedAskFor = (terminal: TerminalView): string | null => {
    const match = items.find(item => {
      if (item.status !== "open" && deliveryStatus(item) !== "delivery_failed") return false;
      const target = item.replyTo ?? item.delivery?.target;
      return target === terminal.address || (terminal.name !== null && target === terminal.name);
    });
    return match ? match.id : null;
  };

  const jumpToItem = (itemId: string) => {
    const item = items.find(entry => entry.id === itemId);
    if (!item) {
      showToast(`未找到问题 ${itemId}`, "error");
      return;
    }
    const nextView: InboxView = isFailedItem(item) ? "failed" : (isOpenItem(item) || isDelivering(item)) ? "inbox" : "archived";
    setSelectedWorkspace("all");
    setSplitFile(null);
    setView(nextView);
    setLastInboxView(nextView);
    setSelectedKey(itemKey(item));
    setAnchorId(itemId);
    hashAppliedRef.current = itemId;
    if (parseHashItem() !== itemId) {
      try {
        window.location.hash = `item=${encodeURIComponent(itemId)}`;
      } catch { /* ignore */ }
    }
    showToast(`已直达问题 #item=${itemId}`);
    setTimeout(() => {
      const key = itemKey(item).replace(/["\\]/g, "\\$&");
      const card = document.querySelector(`[data-item-key="${key}"]`);
      if (card && "scrollIntoView" in card) (card as HTMLElement).scrollIntoView({ behavior: "smooth", block: "center" });
    }, 40);
  };
  jumpRef.current = jumpToItem;

  useEffect(() => {
    const handleHash = () => {
      const id = parseHashItem();
      if (!id) {
        hashAppliedRef.current = null;
        return;
      }
      if (hashAppliedRef.current === id) return;
      hashAppliedRef.current = id;
      jumpRef.current(id);
    };
    window.addEventListener("hashchange", handleHash);
    return () => window.removeEventListener("hashchange", handleHash);
  }, []);

  useEffect(() => {
    const id = parseHashItem();
    if (!id || !items.some(item => item.id === id)) return;
    if (hashAppliedRef.current === id) return;
    hashAppliedRef.current = id;
    jumpRef.current(id);
  }, [items]);

  const liveRef = useRef({
    view, listItems, selectedKeyActual,
  });
  liveRef.current = { view, listItems, selectedKeyActual };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (selectedTerminalRef.current) {
          setSelectedTerminalId(null);
          return;
        }
        if (splitFileRef.current) {
          setSplitFile(null);
          return;
        }
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? "";
      const typing = tag === "input" || tag === "textarea" || tag === "select" || Boolean(target?.isContentEditable);
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      const current = liveRef.current;
      if (current.view === "kanban") return;
      if (event.key === "j" || event.key === "k") {
        const list = current.listItems;
        if (!list.length) return;
        let index = list.findIndex(item => itemKey(item) === current.selectedKeyActual);
        if (index < 0) index = 0;
        const nextIndex = event.key === "j" ? Math.min(list.length - 1, index + 1) : Math.max(0, index - 1);
        setSelectedKey(itemKey(list[nextIndex]));
        setSplitFile(null);
        setAnchorId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const activeWorkspaceLabel = selectedWorkspace === "all" ? "全部工作区" : baseName(selectedWorkspace);
  const showKanban = view === "kanban";

  const renderTerminalCard = (terminal: TerminalView) => {
    const linkedAskId = linkedAskFor(terminal);
    const teamRun = terminal.labels.team ? `${terminal.labels.team}${terminal.labels.run ? `/${terminal.labels.run}` : ""}` : null;
    const metaParts = [terminal.agent ?? "-", baseName(terminal.workspace ?? terminal.cwd)];
    if (teamRun) metaParts.push(teamRun);
    if (terminal.labels.owner) metaParts.push(`owner:${terminal.labels.owner}`);
    if (!terminal.workspaceMatch) metaParts.push("外部终端");
    if (terminal.state !== "live") metaParts.push(terminal.exitCode !== null ? `exit ${terminal.exitCode}` : terminal.state);
    return (
      <div
        key={terminal.address}
        class={`tcard c-tcard${terminal.group === "needs_attention" ? " attention" : ""}${selectedTerminalId === terminal.address ? " selected" : ""}`}
        tabIndex={0}
        role="button"
        aria-label={`查看终端 ${terminal.name || terminal.address}`}
        onClick={() => openTerminal(terminal.address)}
        onKeyDown={event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openTerminal(terminal.address);
          }
        }}
      >
        <div class="tcard-top">
          <div class="c-tcard-head-left">
            <span class={`dot ${terminal.group}${terminal.group === "working" ? " pulse" : ""}`} />
            <span class="tcard-name">{terminal.name || terminal.address}</span>
          </div>
          <span class="c-tcard-addr mono">{terminal.address}</span>
        </div>
        <div class="c-tcard-meta">
          <span class="c-tcard-meta-text">{metaParts.join(" · ")}</span>
          <span class="num c-tcard-dur">{terminal.status ?? terminal.state}{terminal.turn !== null ? ` · T${terminal.turn}` : ""}</span>
        </div>
        {linkedAskId ? (
          <button
            type="button"
            class="c-tcard-ask"
            onClick={event => {
              event.stopPropagation();
              jumpToItem(linkedAskId);
            }}
          >
            <Icon name="inbox" size={12} /><span>待决 · {linkedAskId}</span><Icon name="arrowUpRight" size={11} />
          </button>
        ) : null}
      </div>
    );
  };

  const toggleTreeCollapsed = (address: string) => {
    setCollapsedTreeIds(prev => {
      const next = new Set(prev);
      if (next.has(address)) next.delete(address);
      else next.add(address);
      return next;
    });
  };

  const renderTreeRows = (rows: TerminalTreeRow<TerminalView>[], nested = false) => (
    <ul class={`term-tree-list${nested ? " term-tree-children" : ""}`}>
      {rows.map(row => {
        const terminal = row.terminal;
        const hasChildren = row.children.length > 0;
        const collapsed = collapsedTreeIds.has(terminal.address);
        const linkedAskId = linkedAskFor(terminal);
        const label = terminal.name || terminal.address;
        const where = terminal.where ?? baseName(terminal.workspace ?? terminal.cwd);
        const stateLabel = terminal.state === "live"
          ? (GROUP_LABELS[terminal.group] ?? terminal.group)
          : terminal.exitCode !== null ? `exit ${terminal.exitCode}` : terminal.state;
        const metaParts = [
          terminal.agent,
          where,
          terminal.turn !== null ? `turn ${terminal.turn}` : null,
          stateLabel,
        ].filter(Boolean);
        return (
          <li class="term-tree-item" key={terminal.address}>
            <div class={`term-tree-row${selectedTerminalId === terminal.address ? " selected" : ""}${terminal.group === "needs_attention" ? " attention" : ""}`}>
              {hasChildren ? (
                <button
                  type="button"
                  class={`term-tree-chevron${collapsed ? "" : " open"}`}
                  aria-expanded={!collapsed}
                  aria-label={`${collapsed ? "展开" : "折叠"} ${label}`}
                  onClick={event => {
                    event.stopPropagation();
                    toggleTreeCollapsed(terminal.address);
                  }}
                >
                  <Icon name="chevronDown" size={12} />
                </button>
              ) : <span class="term-tree-chevron-spacer" aria-hidden="true" />}
              <div
                class="term-tree-main"
                role="button"
                tabIndex={0}
                aria-label={`查看终端 ${label}`}
                onClick={() => openTerminal(terminal.address)}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openTerminal(terminal.address);
                  }
                }}
              >
                <span class={`dot ${terminal.group}${terminal.group === "working" ? " pulse" : ""}`} />
                <span class="term-tree-title">{label}</span>
                <span class="term-tree-addr mono">{terminal.address}</span>
                <span class="term-tree-meta">{metaParts.join(" · ")}</span>
                {linkedAskId ? (
                  <button
                    type="button"
                    class="term-tree-ask"
                    onClick={event => {
                      event.stopPropagation();
                      jumpToItem(linkedAskId);
                    }}
                  >
                    <Icon name="inbox" size={12} /><span>待决 · {linkedAskId}</span><Icon name="arrowUpRight" size={11} />
                  </button>
                ) : null}
              </div>
            </div>
            {hasChildren && !collapsed ? renderTreeRows(row.children, true) : null}
          </li>
        );
      })}
    </ul>
  );

  const renderKanbanContent = () => {
    if (kanbanMode === "tree") {
      const forest = buildTerminalForest(visibleTerminals);
      const activeCount = forest.active.reduce((sum, root) => sum + countTreeNodes(root.node), 0);
      const finishedCount = forest.finished.reduce((sum, root) => sum + countTreeNodes(root.node), 0);
      if (!activeCount && !finishedCount) {
        return <div class="empty-state">当前筛选条件下暂无运行终端。可尝试开启“全部 hc”。</div>;
      }
      return (
        <div class="term-tree-view">
          {forest.active.length ? (
            <section class="term-tree-panel" aria-label="活跃终端层级">
              <div class="term-tree-panel-head">
                <span class="term-tree-panel-title"><Icon name="branch" size={14} /><span>活跃层级</span></span>
                <span class="chip num">{activeCount} 终端</span>
              </div>
              <div class="term-tree-body">{renderTreeRows(forest.active.map(root => root.node))}</div>
            </section>
          ) : <div class="empty-state">暂无活跃终端。</div>}
          {forest.finished.length ? (
            <section class="term-tree-history" aria-label="已结束历史终端">
              <button
                type="button"
                class="term-tree-history-toggle"
                aria-expanded={finishedExpanded}
                onClick={() => setFinishedExpanded(value => !value)}
              >
                <span class={`term-tree-history-chevron${finishedExpanded ? " open" : ""}`} aria-hidden="true">
                  <Icon name="chevronDown" size={12} />
                </span>
                <span class="term-tree-history-title">已结束历史终端 ({finishedCount})</span>
                <span class="term-tree-history-hint">{finishedExpanded ? "收起" : "展开"}</span>
              </button>
              {finishedExpanded ? (
                <div class="term-tree-body term-tree-history-body">{renderTreeRows(forest.finished.map(root => root.node))}</div>
              ) : null}
            </section>
          ) : null}
        </div>
      );
    }
    if (kanbanMode === "runs") {
      const buckets = new Map<string, TerminalView[]>();
      for (const terminal of visibleTerminals) {
        const key = terminal.labels.team
          ? `${terminal.labels.team}${terminal.labels.run ? ` · ${terminal.labels.run}` : ""}`
          : terminal.workspaceMatch ? `独立会话 · ${baseName(terminal.workspace ?? terminal.cwd)}` : "本机外部 hc 终端";
        const list = buckets.get(key) ?? [];
        list.push(terminal);
        buckets.set(key, list);
      }
      if (!buckets.size) return <div class="empty-state">当前筛选条件下暂无运行终端。可尝试开启“全部 hc”。</div>;
      return (
        <div class="run-groups">
          {[...buckets.entries()].map(([key, list]) => {
            const attention = list.filter(entry => entry.group === "needs_attention").length;
            const working = list.filter(entry => entry.group === "working").length;
            return (
              <section class="run-group" key={key}>
                <div class="run-group-head">
                  <div class="run-group-title"><Icon name="branch" size={14} /><span>{key}</span></div>
                  <div class="c-focus-actions">
                    {attention ? <span class="badge warn">{attention} 需关注</span> : null}
                    {working ? <span class="badge working">{working} 运行中</span> : null}
                    <span class="chip num">{list.length} 终端</span>
                  </div>
                </div>
                <div class="run-group-grid">{list.map(renderTerminalCard)}</div>
              </section>
            );
          })}
        </div>
      );
    }
    return (
      <div class="kanban-4col">
        {GROUPS.map(group => {
          const list = visibleTerminals.filter(terminal => terminal.group === group.key);
          return (
            <section class={`kanban-col${group.key === "needs_attention" && list.length ? " attention" : ""}`} key={group.key}>
              <header class="kanban-col-head">
                <span class="kanban-col-title"><span class={`dot ${group.key}`} />{group.label}</span>
                <span class="kanban-col-count">{list.length}</span>
              </header>
              <div class="kanban-col-cards">
                {list.length
                  ? list.map(renderTerminalCard)
                  : <div class="empty-state kanban-empty">{terminalsAvailable ? `暂无 ${group.zh} 终端` : "hc 不可用或暂无终端"}</div>}
              </div>
            </section>
          );
        })}
      </div>
    );
  };

  const renderItemDetail = (item: BoardItem) => {
    const key = itemKey(item);
    const draft = draftsRef.current.get(key) ?? {};
    const errors = errorsRef.current.get(key) ?? {};
    const answers = item.answers ?? {};
    const delivery = item.delivery ?? { status: "pending", target: null, attempts: 0 };
    const st = deliveryStatus(item);
    const itemFiles = item.files ?? [];
    const fields = item.fields ?? [];
    const itemMetaParts = [
      item.id,
      baseName(item.home),
      `${item.bot ?? "-"}${item.team ? ` · ${item.team}${item.runId ? `/${item.runId.slice(0, 8)}` : ""}` : ""}`,
      relativeTime(item.createdAt),
    ];
    const activeFileKey = activeSplitFile ? activeSplitFile.key : null;

    return (
      <div class="c-focus-inner" data-item-key={key}>
        <header class="c-focus-header">
          <h1 class="c-focus-title">{item.title}</h1>
          <div class="c-focus-meta-row">
            <span class="c-focus-status">
              <span class={`dot ${itemDotClass(item)}`} /><span>{itemStatusText(item)}</span>
            </span>
            <span class="c-meta-dot" aria-hidden="true">·</span>
            <span class="c-focus-meta-text">{itemMetaParts.join(" · ")}</span>
            {item.replyTo ? (
              <button type="button" class="c-term-link mono" title="检视发起终端" onClick={() => openTerminal(item.replyTo)}>
                <Icon name="terminal" size={12} /><span>{item.replyTo}</span>
              </button>
            ) : null}
          </div>
        </header>

        {item.summary ? <p class="ask-summary">{item.summary}</p> : null}

        {itemFiles.length ? (
          <div class="files-strip" aria-label="关联只读文档">
            {itemFiles.map(path => {
              const fileKey = `${key}|${path}`;
              return (
                <button
                  type="button"
                  key={path}
                  class={`file-chip-btn${activeFileKey === fileKey ? " active" : ""}`}
                  title="点击展开只读文档对照"
                  onClick={() => void openFile(item, path)}
                >
                  <Icon name="file" size={13} /><span>{baseName(path)}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {item.status === "open" ? (
          <form
            class="ask-form"
            noValidate
            onSubmit={event => {
              event.preventDefault();
              void submitItem(item);
            }}
          >
            <div class="form-fields-stack">
              {fields.map((field, index) => {
                const fieldId = `f-${item.id}-${index}`;
                const value = Object.prototype.hasOwnProperty.call(draft, field.name) ? draft[field.name] : field.defaultValue;
                const error = errors[field.name];
                const labelRow = field.type === "boolean" ? null : (
                  <div class="field-label-row">
                    <label class="field-label" for={fieldId}>
                      {field.label || field.name}
                      {field.required ? <span class="field-req" aria-label="必填">*</span> : null}
                    </label>
                  </div>
                );
                let control;
                if (field.type === "select") {
                  control = (
                    <div class="select-wrap">
                      <select
                        id={fieldId}
                        class="select-control"
                        value={typeof value === "string" ? value : ""}
                        onChange={event => setDraftValue(key, field.name, event.currentTarget.value)}
                      >
                        <option value="">请选择一项…</option>
                        {(field.options ?? []).map(option => <option value={option} key={option}>{option}</option>)}
                      </select>
                      <span class="select-chevron" aria-hidden="true"><Icon name="chevronDown" size={14} /></span>
                    </div>
                  );
                } else if (field.type === "multiselect") {
                  const values = Array.isArray(value) ? value : [];
                  control = (
                    <div class="multi-grid" role="group" aria-label={field.label || field.name}>
                      {(field.options ?? []).map(option => {
                        const checked = values.includes(option);
                        return (
                          <label class={`multi-option${checked ? " checked" : ""}`} key={option}>
                            <input
                              class="multi-native-cb"
                              type="checkbox"
                              checked={checked}
                              value={option}
                              onChange={event => toggleMultiValue(key, field.name, option, event.currentTarget.checked, value)}
                            />
                            <span class="multi-check-box" aria-hidden="true"><Icon name="check" size={11} /></span>
                            <span class="multi-option-text">{option}</span>
                          </label>
                        );
                      })}
                    </div>
                  );
                } else if (field.type === "boolean") {
                  const checked = Boolean(value);
                  control = (
                    <label class={`bool-row${checked ? " is-on" : ""}`} for={fieldId}>
                      <span class="bool-row-text">
                        {field.label || field.name}
                        {field.required ? <span class="field-req" aria-label="必填">*</span> : null}
                      </span>
                      <span class="toggle-switch">
                        <input
                          id={fieldId}
                          type="checkbox"
                          checked={checked}
                          onChange={event => setDraftValue(key, field.name, event.currentTarget.checked)}
                        />
                        <span class="toggle-track" />
                      </span>
                    </label>
                  );
                } else if (field.type === "textarea") {
                  control = (
                    <textarea
                      id={fieldId}
                      class="textarea-control"
                      value={typeof value === "string" ? value : ""}
                      placeholder="输入补充说明…"
                      onInput={event => setDraftText(key, field.name, event.currentTarget.value)}
                    />
                  );
                } else {
                  control = (
                    <input
                      id={fieldId}
                      type="text"
                      class="input-control"
                      value={typeof value === "string" ? value : ""}
                      onInput={event => setDraftText(key, field.name, event.currentTarget.value)}
                    />
                  );
                }
                return (
                  <div class={`field-group${error ? " has-error" : ""}`} key={field.name}>
                    {labelRow}
                    {control}
                    {error ? (
                      <div class="field-error"><Icon name="alert" size={13} /><span>{error}</span></div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <div class="form-footer-bar">
              <div class="form-footer-meta">
                <span class="dot working" />
                <span>提交后回传至终端</span>
                <code class="form-reply-code">{item.replyTo || "-"}</code>
              </div>
              <div class="form-footer-actions">
                <button type="button" class="btn btn-ghost btn-sm" onClick={() => openTerminal(item.replyTo)}>
                  <Icon name="terminal" size={13} /><span>查看终端</span>
                </button>
                <button type="submit" class="btn btn-primary">
                  <Icon name="send" size={14} /><span>提交回答并回传</span>
                </button>
              </div>
            </div>
          </form>
        ) : (
          <>
            <div class="answers-table">
              {fields.length === 0 ? <div class="answer-row"><span class="answer-v">无回答记录</span></div> : fields.map(field => (
                <div class="answer-row" key={field.name}>
                  <span class="answer-k">{field.label || field.name}</span>
                  <span class="answer-v">{formatAnswerValue(answers[field.name])}</span>
                </div>
              ))}
            </div>
            <div class={`delivery-box${st === "delivery_failed" ? " failed" : st === "delivering" ? " delivering" : ""}`}>
              <div class="delivery-head">
                <div class="delivery-summary">
                  <span class={`badge ${st === "delivery_failed" ? "danger" : st === "delivering" ? "warn" : "ok"}`}>
                    <span class={`dot ${st === "delivery_failed" ? "danger" : st === "delivering" ? "warn pulse" : "ok"}`} />
                    {st === "delivery_failed" ? "投递失败" : st === "delivering" ? "投递中" : "已送达"}
                  </span>
                  <span class="delivery-target">
                    目标终端 <strong class="mono">{delivery.target || item.replyTo || "-"}</strong> · 尝试 {delivery.attempts ?? 1} 次
                  </span>
                </div>
              </div>
              {delivery.error ? (
                <div class="delivery-error-msg"><Icon name="alert" size={14} /><span>{delivery.error}</span></div>
              ) : null}
              <div class="delivery-actions">
                <button type="button" class="btn btn-sm" onClick={() => void deliverItem(item, null)}>
                  <Icon name="refresh" size={13} /><span>重试投递</span>
                </button>
                <select
                  class="forward-select"
                  aria-label="选择转发终端"
                  value={forwardTargets[key] ?? ""}
                  onChange={event => {
                    const value = event.currentTarget.value;
                    setForwardTargets(prev => ({ ...prev, [key]: value }));
                  }}
                >
                  <option value="">选择其他存活终端转发…</option>
                  {visibleTerminals
                    .filter(terminal => terminal.state === "live" && terminal.labels.kind !== "board")
                    .map(terminal => (
                      <option value={terminal.address} key={terminal.address}>
                        {terminal.name || terminal.address} · {terminal.address} ({baseName(terminal.workspace ?? terminal.cwd)})
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  class={`btn btn-sm${st === "delivery_failed" ? " btn-primary" : ""}`}
                  onClick={() => {
                    const target = forwardTargets[key] ?? "";
                    if (!target) {
                      showToast("请先选择一个存活终端作为转发目标", "error");
                      return;
                    }
                    void deliverItem(item, target);
                  }}
                >
                  <Icon name="forward" size={13} /><span>转发到选中终端</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    );
  };

  const renderSidebar = () => {
    const badge = connectionBadgeInfo(lifecycle, clockNow);
    return (
    <aside class="c-sidebar" aria-label="导航与工作区">
      <div class="c-side-brand">
        <svg class="c-brand-mark" width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
          <rect width="22" height="22" rx="6" fill="#1d4ed8" />
          <rect x="5" y="6" width="3" height="10" rx="1" fill="#ffffff" fill-opacity="0.94" />
          <rect x="9.5" y="6" width="3" height="6.5" rx="1" fill="#ffffff" fill-opacity="0.74" />
          <rect x="14" y="6" width="3" height="8.5" rx="1" fill="#ffffff" fill-opacity="0.54" />
        </svg>
        <span class="c-brand-title">herdr-bots</span>
        <span class="c-brand-sub">board</span>
        <span
          class={`c-conn-badge is-${badge.tone}`}
          role="status"
          title={badge.title}
          aria-label={badge.title}
          data-active-sessions={lifecycle.activeSessions}
        >
          {badge.text}
        </span>
      </div>
      <div class="c-side-scroll">
        <nav class="c-nav-list" aria-label="视图切换">
          <button type="button" class={`c-nav-btn${view === "inbox" ? " active" : ""}`} onClick={() => selectView("inbox")}>
            <span class="c-nav-left"><Icon name="inbox" size={14} /><span>待处理</span></span>
            {inboxItems.length ? <span class="c-nav-count">{inboxItems.length}</span> : null}
          </button>
          <button type="button" class={`c-nav-btn${view === "failed" ? " active" : ""}`} onClick={() => selectView("failed")}>
            <span class="c-nav-left"><Icon name="alert" size={14} /><span>投递异常</span></span>
            {failedItems.length ? <span class="c-nav-count is-danger">{failedItems.length}</span> : null}
          </button>
          <button type="button" class={`c-nav-btn${view === "archived" ? " active" : ""}`} onClick={() => selectView("archived")}>
            <span class="c-nav-left"><Icon name="checkCircle" size={14} /><span>已归档</span></span>
            {archivedItems.length ? <span class="c-nav-count">{archivedItems.length}</span> : null}
          </button>
          <button type="button" class={`c-nav-btn${view === "all" ? " active" : ""}`} onClick={() => selectView("all")}>
            <span class="c-nav-left"><Icon name="layers" size={14} /><span>全部</span></span>
            <span class="c-nav-count">{filteredItems.length}</span>
          </button>
        </nav>
        <div class="c-side-section">
          <div class="c-side-group-label">工作区</div>
          <div class="c-nav-list">
            <button
              type="button"
              class={`c-nav-btn c-ws-btn${selectedWorkspace === "all" ? " active" : ""}`}
              onClick={() => setSelectedWorkspace("all")}
            >
              <span class="c-nav-left"><span>全部</span></span>
            </button>
            {workspaces.map(workspace => (
              <button
                type="button"
                key={workspace}
                class={`c-nav-btn c-ws-btn${selectedWorkspace === workspace ? " active" : ""}`}
                title={workspace}
                onClick={() => setSelectedWorkspace(workspace)}
              >
                <span class="c-nav-left"><span>{baseName(workspace)}</span></span>
                {workspace === hostHome ? <span class="c-ws-host">主</span> : null}
              </button>
            ))}
          </div>
        </div>
        {attentionTerms.length ? (
          <div class="c-side-section">
            <div class="c-side-group-label">阻塞终端</div>
            <div class="c-pulse-list">
              {attentionTerms.map(terminal => (
                <button
                  type="button"
                  key={terminal.address}
                  class="c-pulse-btn"
                  title={`点击检视终端 ${terminal.address}`}
                  onClick={() => openTerminal(terminal.address)}
                >
                  <span class="dot warn" />
                  <span class="c-pulse-name">{terminal.name || terminal.address}</span>
                  <span class="c-pulse-addr mono">{terminal.address}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </aside>
    );
  };

  const selectView = (next: InboxView) => {
    setView(next);
    setLastInboxView(next);
    setSplitFile(null);
    setAnchorId(null);
  };

  return (
    <div class="c-shell">
      {renderSidebar()}
      <main class="c-main">
        <header class="c-top-strip">
          <div class="c-top-left">
            <span class="c-top-heading">{activeWorkspaceLabel}</span>
            <span class="c-top-ws">{showKanban ? "运行终端" : listHeading}</span>
          </div>
          <div class="c-top-right">
            <span
              class={`c-sse-inline${sseConnected ? " online" : " offline"}`}
              title={sseConnected ? "SSE 实时连接正常" : "SSE 断线重连中"}
            >
              <span class={`dot ${sseConnected ? "ok pulse" : "danger"}`} />
              <span>{sseConnected ? "实时" : "重连中"}</span>
            </span>
            <label class="c-top-scope" title="切换仅当前工作区或本机全部 hc 终端">
              <input
                type="checkbox"
                checked={scopeAll}
                onChange={event => {
                  const next = event.currentTarget.checked;
                  setScopeAll(next);
                  showToast(next ? "已展开本机全部 hc 终端（含外部工作区）" : "已切回仅显示已注册工作区终端");
                }}
              />
              <span class="c-top-scope-track" aria-hidden="true" />
              <span>全部 hc</span>
            </label>
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => {
                if (view === "kanban") {
                  setView(lastInboxView);
                } else {
                  setLastInboxView(view);
                  setView("kanban");
                }
                setSplitFile(null);
              }}
            >
              {showKanban
                ? <><Icon name="inbox" size={13} /><span>收件箱</span></>
                : <><Icon name="kanban" size={13} /><span>终端看板</span></>}
            </button>
          </div>
        </header>

        {showKanban ? (
          <div class="c-kanban-scroll">
            <div class="c-kanban-bar">
              <div class="c-kanban-title-wrap">
                <h1 class="c-kanban-h1">运行终端</h1>
                <span class="c-kanban-sub num">{visibleTerminals.length} 个终端</span>
              </div>
              <div class="seg-control">
                <button type="button" class={`seg-btn${kanbanMode === "tree" ? " active" : ""}`} onClick={() => setKanbanMode("tree")}>hc tree</button>
                <button type="button" class={`seg-btn${kanbanMode === "columns" ? " active" : ""}`} onClick={() => setKanbanMode("columns")}>状态列</button>
                <button type="button" class={`seg-btn${kanbanMode === "runs" ? " active" : ""}`} onClick={() => setKanbanMode("runs")}>Team / Run</button>
              </div>
            </div>
            {renderKanbanContent()}
          </div>
        ) : (
          <div class="c-inbox-split">
            <section class="c-triage-list" aria-label={listHeading}>
              <div class="c-triage-head">
                <span>{listHeading}</span>
                <span class="c-triage-count num">{listItems.length}</span>
              </div>
              <div class="c-triage-scroll">
                {listItems.length ? listItems.map(item => {
                  const key = itemKey(item);
                  const active = selectedKeyActual === key;
                  const stateNote = isFailedItem(item)
                    ? <span class="c-row-state is-danger">投递失败</span>
                    : isDelivering(item)
                      ? <span class="c-row-state is-warn">投递中</span>
                      : null;
                  return (
                    <button
                      type="button"
                      key={key}
                      class={`c-triage-row${active ? " active" : ""}${anchorId === item.id ? " anchor-highlight" : ""}`}
                      onClick={() => {
                        setSelectedKey(key);
                        setAnchorId(null);
                        setSplitFile(null);
                      }}
                    >
                      <div class="c-triage-line1">
                        <span class={`dot ${itemDotClass(item)}`} />
                        <span class="c-triage-title">{item.title}</span>
                      </div>
                      <div class="c-triage-line2">
                        <span>{baseName(item.home)} · {item.bot ?? "-"}</span>
                        <span class="c-triage-right">{stateNote}<span>{relativeTime(item.createdAt)}</span></span>
                      </div>
                    </button>
                  );
                }) : <div class="empty-state c-triage-empty">暂无条目</div>}
              </div>
            </section>
            <div class={`c-focus-wrap${activeSplitFile ? " with-split-file" : ""}`}>
              <section class="c-focus-pane" aria-label="问题详情与表单">
                {selected
                  ? renderItemDetail(selected)
                  : <div class="empty-state c-focus-empty">选择左侧条目查看详情并填写决策。</div>}
              </section>
              {activeSplitFile ? (
                <aside class="c-inline-file-pane" aria-label="只读文档对照">
                  <div class="c-file-pane-head">
                    <div class="c-file-pane-title">
                      <Icon name="file" size={14} /><span class="mono">{activeSplitFile.name}</span>
                    </div>
                    <button type="button" class="btn btn-ghost btn-sm" aria-label="关闭文档对照" onClick={() => setSplitFile(null)}>
                      <Icon name="close" size={14} />
                    </button>
                  </div>
                  <div class="c-file-pane-body">
                    {activeSplitFile.loading
                      ? <div class="empty-state">加载只读文档…</div>
                      : activeSplitFile.error
                        ? <div class="empty-state">{activeSplitFile.error}</div>
                        : <MarkdownView source={activeSplitFile.content} />}
                  </div>
                </aside>
              ) : null}
            </div>
          </div>
        )}
      </main>

      {selectedTerminal ? (
        <TerminalDrawer
          key={selectedTerminal.address}
          terminal={selectedTerminal}
          linkedAskId={linkedAskFor(selectedTerminal)}
          onClose={() => setSelectedTerminalId(null)}
          onKill={() => void killTerminal(selectedTerminal.address)}
          onRm={() => void rmTerminal(selectedTerminal.address)}
          onJumpItem={id => {
            setSelectedTerminalId(null);
            jumpToItem(id);
          }}
          onToast={message => showToast(message)}
        />
      ) : null}

      {toast ? (
        <div class={`toast${toast.kind === "error" ? " is-error" : ""}`} role="status" aria-live="polite" key={toast.id}>
          <Icon name={toast.kind === "error" ? "alert" : "checkCircle"} size={15} />
          <span>{toast.message}</span>
        </div>
      ) : null}
    </div>
  );
}

const root = document.getElementById("app-root");
if (root) render(<App />, root);
