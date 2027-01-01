import { useEffect, useRef, useState } from "preact/hooks";
import { Toast, type ToastMessage } from "../shared/ui/Toast.js";
import { itemKey, selectInboxBuckets } from "../entities/ask-item/model.js";
import { isInboxView } from "../entities/ask-item/types.js";
import type { BoardView, InboxView, WorkspaceTab } from "../entities/ask-item/types.js";
import type { TaskFilter, TaskRecord } from "../entities/task/types.js";
import { filterVisibleTerminals } from "../entities/terminal/model.js";
import type { TerminalView as TerminalViewType } from "../entities/terminal/types.js";
import type { CatalogTarget } from "../entities/workspace-catalog/types.js";
import { canOpenSessionDrawer, findSessionTerminal, planSessionJump } from "../shared/lib/sessions.js";
import { useBoardStream, useWorkspaceBoundary } from "./providers/useBoardStream.js";
import { useBoardDrafts } from "./providers/drafts.js";
import { useFilePreview } from "./providers/useFilePreview.js";
import { useQuickLaunch } from "./providers/useQuickLaunch.js";
import { useBoardDeepLinks } from "./providers/useBoardDeepLinks.js";
import { useBoardActions } from "./providers/useBoardActions.js";
import { useInboxKeyboard } from "./providers/useInboxKeyboard.js";
import { QuickLaunchModal } from "../features/quick-launch/QuickLaunchModal.js";
import { Sidebar } from "../widgets/sidebar/Sidebar.js";
import { TerminalDrawer } from "../widgets/terminal-drawer/TerminalDrawer.js";
import { BoardHeader } from "./ui/BoardHeader.js";
import { BoardContent } from "./ui/BoardContent.js";
import { ProtocolGate } from "./ui/ProtocolGate.js";

function historicalTerminal(task: TaskRecord | undefined, address: string): TerminalViewType | null {
  const node = task?.roles.flatMap(role => role.trace ?? []).find(entry => entry.terminalId === address);
  if (!node) return null;
  const labels: Record<string, string> = { kind: node.kind };
  if (node.team) labels.team = node.team;
  if (node.scope) labels.scope = node.scope;
  if (node.role) labels.role = node.role;
  if (node.runId) labels.run = node.runId;
  return {
    address, name: node.name, kind: node.kind, agent: node.cli, cwd: node.cwd, parent: node.parent, labels,
    workspace: node.home, workspaceMatch: true, where: null, state: "finished", status: node.status,
    group: "finished", exitCode: null, turn: null,
  };
}

export function App() {
  const [selectedWorkspace, setSelectedWorkspace] = useState("all");
  const [view, setView] = useState<BoardView>("inbox");
  const [lastInboxView, setLastInboxView] = useState<InboxView>("inbox");
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>("assets");
  const [scopeAll, setScopeAll] = useState(false);
  const [kanbanMode, setKanbanMode] = useState<"tree" | "columns" | "runs">("tree");
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("all");
  const [taskPublishOpen, setTaskPublishOpen] = useState(false);
  const [terminalBatchMode, setTerminalBatchMode] = useState(false);
  const [collapsedTreeIds, setCollapsedTreeIds] = useState<Set<string>>(() => new Set());
  const [finishedExpanded, setFinishedExpanded] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedArtifactKey, setSelectedArtifactKey] = useState<string | null>(null);
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [selectedTerminalId, setSelectedTerminalId] = useState<string | null>(null);
  const [forwardTargets, setForwardTargets] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastCounter = useRef(0);
  const selectedTerminalRef = useRef<string | null>(null);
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
    terminalsAvailable, artifacts, tasks, sseConnected, lifecycle, protocolReady, protocolError,
    beginLocalMutation, updateItemLocal,
    applyTaskLocal, refreshTerminals, refreshArtifacts, applyWorkspaceSnapshot,
  } = stream;
  const drafts = useBoardDrafts();
  const filePreview = useFilePreview({ onError: reportApiError });
  const { splitFile, splitFileRef, openFile, closeFile } = filePreview;
  const quickLaunch = useQuickLaunch({ refreshTerminals, openDrawer: setSelectedTerminalId, showToast });
  const defaultWorkspaceValue = defaultWorkspace ?? hostHome;

  const { jumpToItem, selectArtifact, taskId, selectTask, leaveTasks } = useBoardDeepLinks({
    items, artifacts, hostHome, closeFile, showToast, view,
    setSelectedWorkspace, setView, setLastInboxView, setSelectedKey, setAnchorId, setSelectedArtifactKey,
  });
  const actions = useBoardActions({
    drafts, beginLocalMutation, updateItemLocal, applyTaskLocal, refreshArtifacts, refreshTerminals,
    applyWorkspaceSnapshot, showToast, reportApiError, setSelectedArtifactKey, setSelectedTerminalId,
  });
  useWorkspaceBoundary({ selectedWorkspace, workspaces, defaultWorkspace, onSelect: setSelectedWorkspace });

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const openTerminal = (idOrName: string | null) => {
    if (!idOrName) return;
    const terminal = historicalTerminal(selectedTask, idOrName) ?? findSessionTerminal(idOrName, terminals);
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
    leaveTasks("terminals");
    const jump = planSessionJump(terminal, { selectedWorkspace, scopeAll, finishedExpanded });
    setSelectedWorkspace(jump.selectedWorkspace);
    setScopeAll(jump.scopeAll);
    setFinishedExpanded(jump.finishedExpanded);
    if (jump.clearCollapsed) setCollapsedTreeIds(new Set());
    setView("terminals");
    setKanbanMode("tree");
    closeFile();
    setAnchorId(null);
    if (!canOpenSessionDrawer(terminal)) {
      showToast(`终端 ${terminal.address} 已退出或不在当前列表中`, "error");
      return;
    }
    setSelectedTerminalId(terminal.address);
  };

  const selectView = (next: BoardView) => {
    if (next === "tasks") return selectTask(null);
    leaveTasks(next);
    setView(next);
    if (isInboxView(next)) setLastInboxView(next);
    closeFile();
    setAnchorId(null);
  };
  const selectWorkspace = (workspace: string) => {
    leaveTasks("workspace");
    setSelectedWorkspace(workspace);
    setView("workspace");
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
  const launchTarget = (home: string, target: CatalogTarget) => {
    quickLaunch.openQuickLaunch({ entry: "target", home, target });
  };
  const launchWorkspace = (home: string) => {
    quickLaunch.openQuickLaunch({ entry: "target", home, initialKind: "bot" });
  };

  const selectedTask = view === "tasks" && taskId ? tasks.find(task => task.id === taskId) : undefined;
  const inboxView: InboxView = isInboxView(view) ? view : lastInboxView;
  const buckets = selectInboxBuckets(items, "all", inboxView);
  const inInbox = isInboxView(view);
  const listItems = buckets.list;
  const selected = inInbox ? (listItems.find(item => itemKey(item) === selectedKey) ?? listItems[0] ?? null) : null;
  const selectedKeyActual = selected ? itemKey(selected) : null;
  const visibleTerminals = filterVisibleTerminals(terminals, "all", view === "terminals" ? scopeAll : false);
  const currentTerminal = terminals.find(terminal => terminal.address === selectedTerminalId);
  const selectedTerminal = currentTerminal ?? (selectedTerminalId && historicalTerminal(selectedTask, selectedTerminalId));
  const activeWorkspace = selectedWorkspace === "all" ? hostHome : selectedWorkspace;

  const linkedAskFor = (terminal: TerminalViewType): string | null => {
    const match = items.find(item => {
      if (item.status !== "open" && item.delivery?.status !== "delivery_failed") return false;
      const target = item.replyTo ?? item.delivery?.target;
      return target === terminal.address || (terminal.name !== null && target === terminal.name);
    });
    return match ? match.id : null;
  };

  useInboxKeyboard({
    view, listItems, selectedKeyActual, selectedTerminalRef, splitFileRef, closeFile,
    setSelectedTerminalId, setSelectedKey, setAnchorId,
  });
  const listHeading = view === "artifacts" ? "制品" : buckets.heading;

  if (!protocolReady) return <ProtocolGate error={protocolError} />;

  return (
    <div class={`grid h-screen grid-cols-[214px_minmax(0,1fr)] overflow-hidden max-[1180px]:grid-cols-[196px_minmax(0,1fr)] max-[820px]:grid-cols-[minmax(0,1fr)] ${selectedTask
      ? "max-[820px]:h-dvh max-[820px]:grid-rows-[auto_minmax(0,1fr)]"
      : "max-[820px]:h-auto max-[820px]:min-h-screen max-[820px]:overflow-visible"}`}>
      <Sidebar
        compact={Boolean(selectedTask)}
        lifecycle={lifecycle}
        view={view}
        sseConnected={sseConnected}
        counts={{
          inbox: buckets.inbox.length,
          failed: buckets.failed.length,
          archived: buckets.archived.length,
          filtered: buckets.filtered.length,
          artifacts: artifacts.length,
          terminals: terminals.filter(terminal => terminal.state === "live").length,
        }}
        selectedWorkspace={selectedWorkspace} workspaces={workspaces} hostHome={hostHome}
        defaultWorkspace={defaultWorkspaceValue} defaultWorkspaceError={defaultWorkspaceError} workspaceEntries={workspaceEntries}
        terminals={terminals} onSelectView={selectView} onSelectWorkspace={selectWorkspace}
        onSetDefaultWorkspace={workspace => void actions.setDefaultWorkspace(workspace)}
        onAddWorkspace={actions.addWorkspace}
        onRemoveWorkspace={workspace => void actions.removeWorkspace(workspace)}
        onOpenSessionTerminal={openSessionTerminal}
      />
      <main class="flex min-h-0 min-w-0 flex-col bg-canvas">
        {!selectedTask && <BoardHeader
          view={view}
          heading={buckets.heading}
          staleBuild={lifecycle.staleBuild}
          workspace={activeWorkspace}
          defaultWorkspace={defaultWorkspaceValue}
          workspaceTab={workspaceTab}
          terminalCount={activeWorkspace ? terminals.filter(terminal => terminal.workspace === activeWorkspace).length : 0}
          visibleTerminalCount={visibleTerminals.length}
          taskFilter={taskFilter}
          kanbanMode={kanbanMode}
          terminalBatchMode={terminalBatchMode}
          scopeAll={scopeAll}
          onScopeAllChange={next => {
            setScopeAll(next);
            showToast(next ? "已展开本机全部 hc 终端（含外部工作区）" : "已切回仅显示已注册工作区终端");
          }}
          onSetDefault={() => { if (activeWorkspace) void actions.setDefaultWorkspace(activeWorkspace); }}
          onLaunch={() => { if (activeWorkspace) launchWorkspace(activeWorkspace); }}
          onWorkspaceTabChange={setWorkspaceTab}
          onTaskFilterChange={setTaskFilter}
          onOpenTaskPublish={() => setTaskPublishOpen(true)}
          onKanbanModeChange={setKanbanMode}
          onToggleTerminalBatch={() => setTerminalBatchMode(open => !open)}
        />}
        <BoardContent
          view={view} listHeading={listHeading} artifacts={artifacts} tasks={tasks} items={items}
          selectedTask={selectedTask} staleBuild={lifecycle.staleBuild} onItemUpdated={updateItemLocal}
          listItems={listItems} selected={selected} selectedKey={selectedKeyActual}
          selectedArtifactKey={selectedArtifactKey} anchorId={anchorId} splitFile={splitFile}
          drafts={drafts.getDraft} errors={drafts.getErrors} forwardTargets={forwardTargets}
          visibleTerminals={visibleTerminals} sseConnected={sseConnected} terminals={terminals}
          terminalsAvailable={terminalsAvailable} selectedTerminalId={selectedTerminalId}
          linkedAskFor={linkedAskFor} kanbanMode={kanbanMode} onKanbanModeChange={setKanbanMode}
          taskFilter={taskFilter} onTaskFilterChange={setTaskFilter} onSelectTask={selectTask}
          taskPublishOpen={taskPublishOpen} onTaskPublishOpenChange={setTaskPublishOpen}
          terminalBatchMode={terminalBatchMode} onTerminalBatchModeChange={setTerminalBatchMode}
          collapsedTreeIds={collapsedTreeIds} onToggleTree={toggleTreeCollapsed}
          finishedExpanded={finishedExpanded} onToggleFinished={() => setFinishedExpanded(value => !value)}
          selectedWorkspace={selectedWorkspace} workspaces={workspaces} hostHome={hostHome}
          defaultWorkspace={defaultWorkspaceValue} workspaceTab={workspaceTab} onSelectWorkspace={selectWorkspace}
          onFilterArtifactWorkspace={setSelectedWorkspace} onLaunchTarget={launchTarget}
          onOpenQuickLaunch={quickLaunch.openQuickLaunch} onSelectArtifact={selectArtifact}
          onRemoveArtifact={artifact => void actions.removeArtifact(artifact)}
          onSelectItem={key => { setSelectedKey(key); setAnchorId(null); closeFile(); }}
          onCloseFile={closeFile} onOpenFile={openFile} onDraftText={drafts.setDraftText}
          onDraftValue={drafts.setDraftValue} onSubmit={item => void actions.submitItem(item)}
          onDeliver={(item, replyTo) => void actions.deliverItem(item, replyTo)}
          onForwardTargetChange={(key, target) => setForwardTargets(prev => ({ ...prev, [key]: target }))}
          onOpenTerminal={openTerminal} onJumpItem={jumpToItem} onToast={showToast}
          onTaskUpdated={applyTaskLocal}
          onRefreshTerminals={async () => { beginLocalMutation(); await refreshTerminals(); }}
          onTerminalsCleaned={ids => { setSelectedTerminalId(current => (current && ids.includes(current) ? null : current)); }}
        />
      </main>
      {selectedTerminal ? (
        <TerminalDrawer
          key={`${selectedTerminal.address}:${Boolean(currentTerminal)}`}
          historical={!currentTerminal}
          terminal={selectedTerminal}
          linkedAskId={linkedAskFor(selectedTerminal)}
          onClose={() => setSelectedTerminalId(null)}
          onKill={() => void actions.killTerminal(selectedTerminal.address)}
          onRm={() => void actions.rmTerminal(selectedTerminal.address)}
          onJumpItem={id => { setSelectedTerminalId(null); jumpToItem(id); }}
          onToast={message => showToast(message)}
          docked={view === "workspace" && workspaceTab === "files"}
        />
      ) : null}
      <QuickLaunchModal
        session={quickLaunch.session}
        workspaces={workspaces}
        defaultWorkspace={defaultWorkspaceValue}
        onClose={quickLaunch.closeQuickLaunch}
        onLaunched={quickLaunch.handleLaunched}
      />
      <Toast toast={toast} />
    </div>
  );
}
