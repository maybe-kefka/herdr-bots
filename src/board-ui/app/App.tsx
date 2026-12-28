import { useEffect, useRef, useState } from "preact/hooks";
import { artifactHash, parseHashArtifact, parseHashItem } from "../shared/lib/hash.js";
import { baseName } from "../shared/lib/path.js";
import { Toast, type ToastMessage } from "../shared/ui/Toast.js";
import { itemKey, selectInboxBuckets, viewForItem } from "../entities/ask-item/model.js";
import type { BoardItem, BoardView, InboxView } from "../entities/ask-item/types.js";
import { artifactKey } from "../entities/artifact/model.js";
import type { ArtifactView } from "../entities/artifact/types.js";
import { filterVisibleTerminals } from "../entities/terminal/model.js";
import { canOpenSessionDrawer, findSessionTerminal, planSessionJump } from "../shared/lib/sessions.js";
import type { TerminalView as TerminalViewType } from "../entities/terminal/types.js";
import { validateAskAnswers } from "../features/ask-form/model.js";
import {
  deliverBoardItem, requestKillTerminal, requestRemoveArtifact, requestRmTerminal, submitBoardItem,
} from "../shared/api/endpoints.js";
import { useBoardStream, useWorkspaceBoundary } from "./providers/useBoardStream.js";
import { useBoardDrafts } from "./providers/drafts.js";
import { useFilePreview } from "./providers/useFilePreview.js";
import { useQuickLaunch } from "./providers/useQuickLaunch.js";
import { QuickLaunchModal } from "../features/quick-launch/QuickLaunchModal.js";
import { Sidebar } from "../widgets/sidebar/Sidebar.js";
import { InboxWorkspace } from "../widgets/inbox-workspace/InboxWorkspace.js";
import { ArtifactsWorkspace } from "../widgets/artifacts-workspace/ArtifactsWorkspace.js";
import { FilesWorkspace } from "../widgets/files-workspace/FilesWorkspace.js";
import { TerminalKanban } from "../widgets/terminal-kanban/TerminalKanban.js";
import { TerminalDrawer } from "../widgets/terminal-drawer/TerminalDrawer.js";
import { TopStrip } from "./ui/TopStrip.js";

export function App() {
  const [selectedWorkspace, setSelectedWorkspace] = useState("all");
  const [scopeAll, setScopeAll] = useState(false);
  const [view, setView] = useState<BoardView>("inbox");
  const [lastInboxView, setLastInboxView] = useState<InboxView>("inbox");
  const [kanbanMode, setKanbanMode] = useState<"tree" | "columns" | "runs">("tree");
  const [collapsedTreeIds, setCollapsedTreeIds] = useState<Set<string>>(() => new Set());
  const [finishedExpanded, setFinishedExpanded] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedArtifactKey, setSelectedArtifactKey] = useState<string | null>(null);
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [selectedTerminalId, setSelectedTerminalId] = useState<string | null>(null);
  const [forwardTargets, setForwardTargets] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const toastCounter = useRef(0);
  const selectedTerminalRef = useRef<string | null>(null);
  const jumpRef = useRef<(id: string) => void>(() => undefined);
  const jumpArtifactRef = useRef<(id: string) => boolean>(() => false);
  const hashAppliedRef = useRef<string | null>(null);
  const artifactHashAppliedRef = useRef<string | null>(null);
  const artifactsRef = useRef<ArtifactView[]>([]);
  selectedTerminalRef.current = selectedTerminalId;

  const showToast = (message: string, kind: "ok" | "error" = "ok") => {
    toastCounter.current += 1;
    setToast({ id: toastCounter.current, message, kind });
  };
  const reportApiError = (error: unknown) => {
    showToast(error instanceof Error ? error.message : String(error), "error");
  };
  const stream = useBoardStream({ onError: reportApiError, onReset: () => setAnchorId(null) });
  const {
    hostHome, workspaces, defaultWorkspace, defaultWorkspaceError, workspaceEntries, items, terminals,
    terminalsAvailable, artifacts, sseConnected, lifecycle, beginLocalMutation, updateItemLocal, refreshTerminals, refreshArtifacts, applyWorkspaceSnapshot,
  } = stream;
  artifactsRef.current = artifacts;
  const drafts = useBoardDrafts();
  const filePreview = useFilePreview({ onError: reportApiError });
  const { splitFile, splitFileRef, openFile, closeFile } = filePreview;
  const quickLaunch = useQuickLaunch({ refreshTerminals, openDrawer: setSelectedTerminalId, showToast });

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  useWorkspaceBoundary({ selectedWorkspace, workspaces, defaultWorkspace, onSelect: setSelectedWorkspace });
  useEffect(() => {
    const counting = lifecycle.autoShutdown && lifecycle.activeSessions === 0 && Boolean(lifecycle.shutdownAt);
    if (!counting) return;
    setClockNow(Date.now());
    const timer = setInterval(() => setClockNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [lifecycle.autoShutdown, lifecycle.activeSessions, lifecycle.shutdownAt]);

  const openTerminal = (idOrName: string | null) => {
    if (!idOrName) return;
    const terminal = findSessionTerminal(idOrName, terminals);
    if (!terminal) {
      showToast(`终端 ${idOrName} 已退出或不在当前列表中`, "error");
      return;
    }
    setSelectedTerminalId(terminal.address);
  };

  const openSessionTerminal = (hcTerminal: string) => {
    const terminal = findSessionTerminal(hcTerminal, terminals);
    if (!terminal) {
      showToast(`终端 ${hcTerminal} 已退出或不在当前列表中`, "error");
      return;
    }
    const jump = planSessionJump(terminal, { selectedWorkspace, scopeAll, finishedExpanded });
    setSelectedWorkspace(jump.selectedWorkspace);
    setScopeAll(jump.scopeAll);
    setFinishedExpanded(jump.finishedExpanded);
    if (jump.clearCollapsed) setCollapsedTreeIds(new Set());
    if (view !== "kanban" && view !== "artifacts" && view !== "files") setLastInboxView(view);
    setView("kanban");
    setKanbanMode("tree");
    closeFile();
    setAnchorId(null);
    if (!canOpenSessionDrawer(terminal)) {
      showToast(`终端 ${terminal.address} 已退出或不在当前列表中`, "error");
      return;
    }
    setSelectedTerminalId(terminal.address);
  };

  const submitItem = async (item: BoardItem) => {
    const key = itemKey(item);
    const { answers, errors } = validateAskAnswers(item.fields ?? [], drafts.getDraft(key));
    if (Object.keys(errors).length > 0) {
      drafts.setErrors(key, errors);
      showToast("请先补全表单中的必填字段", "error");
      return;
    }
    drafts.setErrors(key, null);
    beginLocalMutation();
    try {
      const data = await submitBoardItem<BoardItem>(item.home, item.id, answers);
      drafts.clearDraft(key);
      if (data?.item) updateItemLocal(data.item);
      showToast("已保存答案并开始投递");
    } catch (error) {
      reportApiError(error);
    }
  };

  const deliverItem = async (item: BoardItem, replyTo: string | null) => {
    beginLocalMutation();
    try {
      const data = await deliverBoardItem<BoardItem>(item.home, item.id, replyTo);
      if (data?.item) updateItemLocal(data.item);
      showToast(replyTo ? `已转发至 ${replyTo}` : "已重新投递");
    } catch (error) {
      reportApiError(error);
    }
  };

  const removeArtifact = async (artifact: ArtifactView) => {
    beginLocalMutation();
    try {
      await requestRemoveArtifact(artifact.home, artifact.id);
      await refreshArtifacts();
      setSelectedArtifactKey(current => current === artifactKey(artifact) ? null : current);
      showToast(`已移除制品登记（源文件保留）: ${artifact.title}`);
    } catch (error) {
      reportApiError(error);
    }
  };

  const killTerminal = async (address: string) => {
    beginLocalMutation();
    try {
      await requestKillTerminal(address);
      showToast(`已发送 kill: ${address}`);
      await refreshTerminals();
    } catch (error) {
      reportApiError(error);
    }
  };

  const rmTerminal = async (address: string) => {
    beginLocalMutation();
    try {
      await requestRmTerminal(address);
      showToast(`已清理终端记录 ${address}`);
      setSelectedTerminalId(null);
      await refreshTerminals();
    } catch (error) {
      reportApiError(error);
    }
  };

  const buckets = selectInboxBuckets(items, selectedWorkspace, view);
  const listItems = buckets.list;
  const selected = view === "kanban" ? null : (listItems.find(item => itemKey(item) === selectedKey) ?? listItems[0] ?? null);
  const selectedKeyActual = selected ? itemKey(selected) : null;
  const visibleTerminals = filterVisibleTerminals(terminals, selectedWorkspace, scopeAll);
  const attentionTerms = visibleTerminals.filter(terminal => terminal.group === "needs_attention");
  const selectedTerminal = selectedTerminalId ? terminals.find(terminal => terminal.address === selectedTerminalId) ?? null : null;

  const linkedAskFor = (terminal: TerminalViewType): string | null => {
    const match = items.find(item => {
      if (item.status !== "open" && item.delivery?.status !== "delivery_failed") return false;
      const target = item.replyTo ?? item.delivery?.target;
      return target === terminal.address || (terminal.name !== null && target === terminal.name);
    });
    return match ? match.id : null;
  };

  const selectView = (next: InboxView | "files") => {
    setView(next);
    if (next !== "files") setLastInboxView(next);
    closeFile();
    setAnchorId(null);
  };

  const jumpToItem = (itemId: string) => {
    const item = items.find(entry => entry.id === itemId);
    if (!item) {
      showToast(`未找到问题 ${itemId}`, "error");
      return;
    }
    const nextView = viewForItem(item);
    setSelectedWorkspace("all");
    closeFile();
    setView(nextView);
    setLastInboxView(nextView);
    setSelectedKey(itemKey(item));
    setAnchorId(itemId);
    hashAppliedRef.current = itemId;
    if (parseHashItem() !== itemId) {
      try { window.location.hash = `item=${encodeURIComponent(itemId)}`; } catch { /* ignore */ }
    }
    showToast(`已直达问题 #item=${itemId}`);
    setTimeout(() => {
      const key = itemKey(item).replace(/["\\]/g, "\\$&");
      const card = document.querySelector(`[data-item-key="${key}"]`);
      if (card && "scrollIntoView" in card) (card as HTMLElement).scrollIntoView({ behavior: "smooth", block: "center" });
    }, 40);
  };
  jumpRef.current = jumpToItem;

  const jumpToArtifact = (artifactId: string): boolean => {
    const artifact = artifactsRef.current.find(entry => entry.id === artifactId && entry.home === hostHome)
      ?? artifactsRef.current.find(entry => entry.id === artifactId);
    if (!artifact) return false;
    setSelectedWorkspace("all");
    closeFile();
    setAnchorId(null);
    setView("artifacts");
    setSelectedArtifactKey(artifactKey(artifact));
    artifactHashAppliedRef.current = artifactId;
    if (parseHashArtifact() !== artifactId) {
      try { window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${artifactHash(artifactId)}`); }
      catch { try { window.location.hash = `artifact=${encodeURIComponent(artifactId)}`; } catch { /* ignore */ } }
    }
    return true;
  };
  jumpArtifactRef.current = jumpToArtifact;

  const selectArtifact = (artifact: ArtifactView) => {
    closeFile();
    setAnchorId(null);
    setView("artifacts");
    setSelectedArtifactKey(artifactKey(artifact));
    artifactHashAppliedRef.current = artifact.id;
    if (parseHashArtifact() !== artifact.id) {
      try { window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${artifactHash(artifact.id)}`); }
      catch { try { window.location.hash = `artifact=${encodeURIComponent(artifact.id)}`; } catch { /* ignore */ } }
    }
  };

  useEffect(() => {
    const handleHash = () => {
      const artifactId = parseHashArtifact();
      if (artifactId) {
        if (artifactHashAppliedRef.current !== artifactId && jumpArtifactRef.current(artifactId)) return;
      }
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
    const artifactId = parseHashArtifact();
    if (!artifactId || artifactHashAppliedRef.current === artifactId) return;
    if (!artifacts.some(entry => entry.id === artifactId)) return;
    jumpArtifactRef.current(artifactId);
  }, [artifacts]);

  useEffect(() => {
    const id = parseHashItem();
    if (!id || !items.some(item => item.id === id)) return;
    if (hashAppliedRef.current === id) return;
    hashAppliedRef.current = id;
    jumpRef.current(id);
  }, [items]);

  const liveRef = useRef({ view, listItems, selectedKeyActual });
  liveRef.current = { view, listItems, selectedKeyActual };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (selectedTerminalRef.current) {
          setSelectedTerminalId(null);
          return;
        }
        if (splitFileRef.current) {
          closeFile();
          return;
        }
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? "";
      const typing = tag === "input" || tag === "textarea" || tag === "select" || Boolean(target?.isContentEditable);
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      const current = liveRef.current;
      if (current.view === "kanban" || current.view === "artifacts" || current.view === "files") return;
      if (event.key === "j" || event.key === "k") {
        const list = current.listItems;
        if (!list.length) return;
        let index = list.findIndex(item => itemKey(item) === current.selectedKeyActual);
        if (index < 0) index = 0;
        const nextIndex = event.key === "j" ? Math.min(list.length - 1, index + 1) : Math.max(0, index - 1);
        setSelectedKey(itemKey(list[nextIndex]));
        closeFile();
        setAnchorId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const activeWorkspaceLabel = selectedWorkspace === "all" ? "全部工作区" : baseName(selectedWorkspace);
  const showKanban = view === "kanban";
  const listHeading = view === "artifacts" ? "制品" : view === "files" ? "工作区文件" : buckets.heading;
  const selectSidebarView = (next: BoardView) => {
    if (next === "kanban") return;
    if (next === "artifacts") {
      setView("artifacts");
      closeFile();
      setAnchorId(null);
      return;
    }
    selectView(next);
  };
  const toggleKanban = () => {
    if (view === "kanban") {
      setView(lastInboxView);
    } else {
      if (view !== "artifacts" && view !== "files") setLastInboxView(view);
      setView("kanban");
    }
    closeFile();
    setAnchorId(null);
  };
  const toggleTreeCollapsed = (address: string) => {
    setCollapsedTreeIds(prev => {
      const next = new Set(prev);
      if (next.has(address)) next.delete(address);
      else next.add(address);
      return next;
    });
  };

  return (
    <div class="grid h-screen grid-cols-[214px_minmax(0,1fr)] overflow-hidden max-[1180px]:grid-cols-[196px_minmax(0,1fr)] max-[820px]:h-auto max-[820px]:min-h-screen max-[820px]:grid-cols-[minmax(0,1fr)] max-[820px]:overflow-visible">
      <Sidebar
        lifecycle={lifecycle}
        clockNow={clockNow}
        view={view}
        counts={{
          inbox: buckets.inbox.length,
          failed: buckets.failed.length,
          archived: buckets.archived.length,
          filtered: buckets.filtered.length,
          artifacts: artifacts.length,
        }}
        selectedWorkspace={selectedWorkspace} defaultWorkspace={defaultWorkspace} defaultWorkspaceError={defaultWorkspaceError}
        workspaces={workspaces} workspaceEntries={workspaceEntries} onWorkspaceSnapshot={applyWorkspaceSnapshot}
        hostHome={hostHome} onToast={showToast}
        attentionTerms={attentionTerms}
        terminals={terminals}
        onSelectView={selectSidebarView}
        onSelectWorkspace={setSelectedWorkspace}
        onOpenTerminal={openTerminal}
        onOpenSessionTerminal={openSessionTerminal}
      />
      <main class="flex min-h-0 min-w-0 flex-col bg-canvas">
        <TopStrip
          activeWorkspaceLabel={activeWorkspaceLabel}
          catalogHome={selectedWorkspace === "all" ? hostHome : selectedWorkspace}
          onOpenCatalogTarget={quickLaunch.openQuickLaunch}
          listHeading={listHeading}
          showKanban={showKanban}
          sseConnected={sseConnected}
          staleBuild={lifecycle.staleBuild}
          scopeAll={scopeAll}
          onScopeAllChange={next => {
            setScopeAll(next);
            showToast(next ? "已展开本机全部 hc 终端（含外部工作区）" : "已切回仅显示已注册工作区终端");
          }}
          onToggleKanban={toggleKanban}
        />
        {showKanban ? (
          <TerminalKanban
            visibleTerminals={visibleTerminals}
            terminalsAvailable={terminalsAvailable}
            kanbanMode={kanbanMode}
            onKanbanModeChange={setKanbanMode}
            selectedTerminalId={selectedTerminalId}
            linkedAskFor={linkedAskFor}
            collapsedTreeIds={collapsedTreeIds}
            onToggleTree={toggleTreeCollapsed}
            finishedExpanded={finishedExpanded}
            onToggleFinished={() => setFinishedExpanded(value => !value)}
            onOpenTerminal={openTerminal}
            onJumpItem={jumpToItem}
            onToast={showToast}
            onRefreshTerminals={async () => {
              beginLocalMutation();
              await refreshTerminals();
            }}
            onTerminalsCleaned={ids => {
              setSelectedTerminalId(current => (current && ids.includes(current) ? null : current));
            }}
          />
        ) : view === "artifacts" ? (
          <ArtifactsWorkspace
            artifacts={artifacts}
            selectedWorkspace={selectedWorkspace}
            workspaces={workspaces}
            selectedArtifactKey={selectedArtifactKey}
            onSelectArtifact={selectArtifact}
            onSelectWorkspace={setSelectedWorkspace}
            onRemoveArtifact={removeArtifact}
            onToast={showToast}
          />
        ) : view === "files" ? (
          <FilesWorkspace
            selectedWorkspace={selectedWorkspace}
            hostHome={hostHome}
            workspaces={workspaces}
            onSelectWorkspace={setSelectedWorkspace}
            onOpenQuickLaunch={quickLaunch.openQuickLaunch} onToast={showToast}
          />
        ) : (
          <InboxWorkspace
            listHeading={listHeading}
            artifacts={artifacts}
            listItems={listItems}
            selected={selected}
            selectedKey={selectedKeyActual}
            anchorId={anchorId}
            splitFile={splitFile}
            drafts={drafts.getDraft}
            errors={drafts.getErrors}
            forwardTargets={forwardTargets}
            visibleTerminals={visibleTerminals}
            onSelectItem={key => {
              setSelectedKey(key);
              setAnchorId(null);
              closeFile();
            }}
            onCloseFile={closeFile}
            onOpenFile={openFile}
            onDraftText={drafts.setDraftText}
            onDraftValue={drafts.setDraftValue}
            onSubmit={submitItem}
            onDeliver={deliverItem}
            onForwardTargetChange={(key, target) => setForwardTargets(prev => ({ ...prev, [key]: target }))}
            onOpenTerminal={openTerminal}
            onToast={showToast}
          />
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
          docked={view === "files"}
        />
      ) : null}
      <QuickLaunchModal session={quickLaunch.session} onClose={quickLaunch.closeQuickLaunch} onLaunched={quickLaunch.handleLaunched} />
      <Toast toast={toast} />
    </div>
  );
}
