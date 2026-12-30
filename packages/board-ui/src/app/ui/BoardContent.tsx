import { useRef } from "preact/hooks";
import type { ArtifactView as Artifact } from "../../entities/artifact/types.js";
import type { TaskFilter, TaskRecord } from "../../entities/task/types.js";
import type { BoardItem, BoardView, SplitFile, WorkspaceTab } from "../../entities/ask-item/types.js";
import { isInboxView } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { CatalogTarget } from "../../entities/workspace-catalog/types.js";
import type { DraftMap, ErrorMap } from "../../features/ask-form/model.js";
import type { QuickLaunchPrompt } from "../../features/quick-launch/model.js";
import { ArtifactsWorkspace } from "../../widgets/artifacts-workspace/ArtifactsWorkspace.js";
import { InboxWorkspace } from "../../widgets/inbox-workspace/InboxWorkspace.js";
import { TasksWorkspace } from "../../widgets/tasks-workspace/TasksWorkspace.js";
import { TerminalKanban } from "../../widgets/terminal-kanban/TerminalKanban.js";
import { useTaskActivity } from "../providers/useTaskActivity.js";
import { TaskDetailPage } from "./TaskDetailPage.js";
import { WorkspacePage } from "./WorkspacePage.js";

export interface BoardContentProps {
  view: BoardView;
  listHeading: string;
  artifacts: Artifact[];
  tasks: TaskRecord[];
  selectedTask: TaskRecord | undefined;
  staleBuild: boolean;
  items: BoardItem[];
  onItemUpdated: (item: BoardItem) => void;
  listItems: BoardItem[];
  selected: BoardItem | null;
  selectedKey: string | null;
  selectedArtifactKey: string | null;
  anchorId: string | null;
  splitFile: SplitFile | null;
  drafts: (key: string) => DraftMap;
  errors: (key: string) => ErrorMap;
  forwardTargets: Record<string, string>;
  visibleTerminals: TerminalView[];
  sseConnected: boolean;
  terminals: TerminalView[];
  terminalsAvailable: boolean;
  selectedTerminalId: string | null;
  linkedAskFor: (terminal: TerminalView) => string | null;
  kanbanMode: "tree" | "columns" | "runs";
  onKanbanModeChange: (mode: "tree" | "columns" | "runs") => void;
  taskFilter: TaskFilter;
  onSelectTask: (id: string | null) => void;
  onTaskFilterChange: (next: TaskFilter) => void;
  taskPublishOpen: boolean;
  onTaskPublishOpenChange: (open: boolean) => void;
  terminalBatchMode: boolean;
  onTerminalBatchModeChange: (open: boolean) => void;
  collapsedTreeIds: Set<string>;
  onToggleTree: (address: string) => void;
  finishedExpanded: boolean;
  onToggleFinished: () => void;
  selectedWorkspace: string;
  workspaces: string[];
  hostHome: string | null;
  defaultWorkspace?: string | null;
  workspaceTab: WorkspaceTab;
  onSelectWorkspace: (workspace: string) => void;
  onFilterArtifactWorkspace: (workspace: string) => void;
  onLaunchTarget: (home: string, target: CatalogTarget) => void;
  onOpenQuickLaunch: (prompt: QuickLaunchPrompt) => void;
  onSelectArtifact: (artifact: Artifact) => void;
  onRemoveArtifact: (artifact: Artifact) => void;
  onSelectItem: (key: string) => void;
  onCloseFile: () => void;
  onOpenFile: (item: BoardItem, path: string) => void;
  onDraftText: (key: string, fieldName: string, value: string) => void;
  onDraftValue: (key: string, fieldName: string, value: unknown) => void;
  onSubmit: (item: BoardItem) => void;
  onDeliver: (item: BoardItem, replyTo: string | null) => void;
  onForwardTargetChange: (key: string, target: string) => void;
  onOpenTerminal: (idOrName: string | null) => void;
  onJumpItem: (id: string) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
  onTaskUpdated: (task: TaskRecord) => TaskRecord;
  onRefreshTerminals: () => Promise<void>;
  onTerminalsCleaned: (ids: string[]) => void;
}

export function BoardContent(props: BoardContentProps) {
  const { view } = props;
  const terminals = props.terminalsAvailable ? props.terminals : [];
  const activity = useTaskActivity(view === "tasks" ? props.tasks : null, props.terminals);
  const taskScroll = useRef({ feed: 0, window: 0 });
  if (view === "tasks" && props.selectedTask) {
    return (
      <TaskDetailPage
        key={props.selectedTask.id}
        task={props.selectedTask}
        activity={activity[props.selectedTask.id]}
        items={props.items}
        terminals={terminals}
        staleBuild={props.staleBuild}
        sseConnected={props.sseConnected}
        onBack={() => props.onSelectTask(null)}
        onTaskUpdated={props.onTaskUpdated}
        onItemUpdated={props.onItemUpdated}
        onOpenTerminal={props.onOpenTerminal}
        onToast={props.onToast}
      />
    );
  }
  if (view === "tasks") {
    return (
      <TasksWorkspace
        tasks={props.tasks}
        activity={activity}
        scrollPosition={taskScroll.current}
        onSelectTask={props.onSelectTask}
        filter={props.taskFilter}
        onFilterChange={props.onTaskFilterChange}
        publishOpen={props.taskPublishOpen}
        onPublishOpenChange={props.onTaskPublishOpenChange}
        hideHeader={true}
        onTaskUpdated={props.onTaskUpdated}
        onToast={props.onToast}
      />
    );
  }
  if (isInboxView(view)) {
    const taskId = props.selected?.taskId;
    // The task feed belongs to the Board host, even when the task originated elsewhere.
    const task = taskId && props.selected?.home === props.hostHome
      ? props.tasks.find(entry => entry.id === taskId)
      : undefined;
    return (
      <InboxWorkspace
        listHeading={props.listHeading}
        artifacts={props.artifacts}
        listItems={props.listItems}
        selected={props.selected}
        taskLink={taskId ? {
          title: task?.title || taskId,
          open: () => task ? props.onSelectTask(task.id) : props.onToast(`未找到任务 ${taskId}`, "error"),
        } : null}
        selectedKey={props.selectedKey}
        anchorId={props.anchorId}
        splitFile={props.splitFile}
        drafts={props.drafts}
        errors={props.errors}
        forwardTargets={props.forwardTargets}
        terminals={terminals}
        sseConnected={props.sseConnected}
        onSelectItem={props.onSelectItem}
        onCloseFile={props.onCloseFile}
        onOpenFile={props.onOpenFile}
        onDraftText={props.onDraftText}
        onDraftValue={props.onDraftValue}
        onSubmit={props.onSubmit}
        onDeliver={props.onDeliver}
        onForwardTargetChange={props.onForwardTargetChange}
        onOpenTerminal={props.onOpenTerminal}
        onToast={props.onToast}
      />
    );
  }
  if (view === "artifacts") {
    return (
      <ArtifactsWorkspace
        artifacts={props.artifacts}
        selectedWorkspace={props.selectedWorkspace}
        workspaces={props.workspaces}
        selectedArtifactKey={props.selectedArtifactKey}
        onSelectArtifact={props.onSelectArtifact}
        onSelectWorkspace={props.onFilterArtifactWorkspace}
        onRemoveArtifact={props.onRemoveArtifact}
        onToast={props.onToast}
      />
    );
  }
  if (view === "terminals") {
    return (
      <TerminalKanban
        visibleTerminals={props.visibleTerminals}
        terminalsAvailable={props.terminalsAvailable}
        kanbanMode={props.kanbanMode}
        showModes={true}
        hideHeader={true}
        batchMode={props.terminalBatchMode}
        onBatchModeChange={props.onTerminalBatchModeChange}
        modes={["columns", "tree"]}
        onKanbanModeChange={props.onKanbanModeChange}
        selectedTerminalId={props.selectedTerminalId}
        linkedAskFor={props.linkedAskFor}
        collapsedTreeIds={props.collapsedTreeIds}
        onToggleTree={props.onToggleTree}
        finishedExpanded={props.finishedExpanded}
        onToggleFinished={props.onToggleFinished}
        onOpenTerminal={props.onOpenTerminal}
        onJumpItem={props.onJumpItem}
        onToast={props.onToast}
        onRefreshTerminals={props.onRefreshTerminals}
        onTerminalsCleaned={props.onTerminalsCleaned}
      />
    );
  }
  return (
    <WorkspacePage
      tab={props.workspaceTab}
      workspace={props.selectedWorkspace === "all" ? props.hostHome : props.selectedWorkspace}
      hostHome={props.hostHome}
      defaultWorkspace={props.defaultWorkspace ?? null}
      workspaces={props.workspaces}
      selectedWorkspace={props.selectedWorkspace}
      terminals={props.terminals}
      onSelectWorkspace={props.onSelectWorkspace}
      onLaunchTarget={props.onLaunchTarget}
      onOpenQuickLaunch={props.onOpenQuickLaunch}
      onOpenTerminal={address => props.onOpenTerminal(address)}
      onToast={props.onToast}
    />
  );
}
