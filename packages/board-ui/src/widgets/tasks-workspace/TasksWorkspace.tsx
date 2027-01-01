import { useLayoutEffect, useRef, useState } from "preact/hooks";
import {
  BTN_BASE, BTN_PRIMARY, EMPTY_STATE, SEG_BTN, SEG_BTN_ACTIVE, SEG_BTN_IDLE, SEG_CONTROL,
} from "../../shared/ui/classes.js";
import { BoardImage } from "../../entities/board-resource/Image.js";
import { Icon } from "../../shared/ui/Icon.js";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import { taskStatusToAvatarState } from "../../shared/ui/bot-avatar.js";
import {
  filterTasks, layoutTaskFeed, TASK_FILTERS, taskLaunchFailure, taskOwner, taskOwnerLabel,
  taskPrimaryImage, taskStatusMeta, taskTimelineEventCount,
} from "../../entities/task/model.js";
import { TaskActivityLabel } from "../../entities/task/TaskActivityLabel.js";
import type { TaskActivity, TaskFilter, TaskRecord } from "../../entities/task/types.js";
import { PublishTaskModal } from "../../features/publish-task/PublishTaskModal.js";

const PAGE_WIDTH = "mx-auto flex min-h-0 w-full max-w-[1240px] flex-1 flex-col";
const PAGE_VIEWPORT = "flex min-h-0 flex-1 flex-col overflow-y-auto bg-canvas px-[22px] pt-4 pb-20 max-[820px]:px-[14px]";
const CARD_BASE = "flex cursor-pointer flex-col overflow-hidden rounded-[16px] border border-hairline bg-surface text-left shadow-card transition-[border-color,box-shadow,transform] duration-[160ms] ease-out hover:-translate-y-0.5 hover:border-line-strong hover:shadow-float";
const CARD_OWNER = "inline-flex min-w-0 items-center gap-1.5 overflow-hidden text-ellipsis whitespace-nowrap text-[12px] text-ink-secondary";

function currentViewportWidth(): number {
  return typeof window !== "undefined" && Number.isFinite(window.innerWidth) ? window.innerWidth : 1240;
}

function TaskCard({ task, activity, onOpen }: { task: TaskRecord; activity?: TaskActivity; onOpen: () => void }) {
  const image = taskPrimaryImage(task);
  const owner = taskOwner(task);
  const status = taskStatusMeta(task.status);
  const failure = taskLaunchFailure(task);
  const snippet = task.summary || task.prompt;
  return (
    <div
      data-task-card={task.id}
      data-task-revision={String(task.revision ?? 1)}
      role="button"
      tabIndex={0}
      class={CARD_BASE}
      onClick={onOpen}
      onKeyDown={event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen();
      }}
    >
      {image ? (
        <div class="aspect-[4/3] overflow-hidden bg-subtle">
          <BoardImage src={image.url} alt={image.name} data-task-card-image="true" class="block h-full w-full object-cover" />
        </div>
      ) : null}
      <div class="flex flex-col gap-2 px-4 pt-3.5 pb-3">
        <h3 class="m-0 line-clamp-2 text-[14.5px] leading-[1.42] font-semibold text-ink" data-task-card-title="true">
          {task.title}
        </h3>
        {!image && snippet ? (
          <p class="m-0 line-clamp-3 text-[13px] leading-[1.55] text-ink-secondary">{snippet}</p>
        ) : null}
        <div class="flex items-center justify-between gap-2 pt-1 text-[12px] text-muted">
          <span class={CARD_OWNER}>
            {owner ? (
              <BotAvatar
                name={owner.name}
                state={taskStatusToAvatarState(task.status, Boolean(failure), activity)}
                size={18}
              />
            ) : (
              <span class={`inline-block h-[7px] w-[7px] shrink-0 rounded-full ${failure ? "bg-danger" : status.dot}`} />
            )}
            {owner ? taskOwnerLabel(owner) : "未分配 Owner"}
          </span>
          {failure ? (
            <span
              data-task-card-failure="true"
              class="shrink-0 rounded-pill border border-danger-border bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger"
            >
              启动失败
            </span>
          ) : task.status === "waiting" && activity !== "ask" ? (
            <span class="shrink-0 rounded-pill border border-transparent bg-attention-soft px-2 py-0.5 text-[11px] font-semibold text-attention">
              待审批
            </span>
          ) : (
            <span class="shrink-0">{taskTimelineEventCount(task)} 事件</span>
          )}
        </div>
        {!failure && <TaskActivityLabel task={task} activity={activity} />}
      </div>
    </div>
  );
}

export function TasksWorkspace({
  tasks,
  activity,
  onSelectTask,
  scrollPosition,
  filter: controlledFilter,
  onFilterChange,
  publishOpen: controlledPublishOpen,
  onPublishOpenChange,
  hideHeader = false,
  onTaskUpdated,
  onToast,
}: {
  tasks: TaskRecord[];
  activity: Record<string, TaskActivity>;
  onSelectTask: (id: string) => void;
  scrollPosition: { feed: number; window: number };
  filter?: TaskFilter;
  onFilterChange?: (next: TaskFilter) => void;
  publishOpen?: boolean;
  onPublishOpenChange?: (open: boolean) => void;
  hideHeader?: boolean;
  onTaskUpdated: (task: TaskRecord) => TaskRecord;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const [localFilter, setLocalFilter] = useState<TaskFilter>("all");
  const [localPublishOpen, setLocalPublishOpen] = useState(false);
  const filter = controlledFilter ?? localFilter;
  const setFilter = onFilterChange ?? setLocalFilter;
  const publishOpen = controlledPublishOpen ?? localPublishOpen;
  const setPublishOpen = onPublishOpenChange ?? setLocalPublishOpen;
  const [viewportWidth, setViewportWidth] = useState(currentViewportWidth);
  const viewport = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const feed = viewport.current;
    if (!feed) return;
    feed.scrollTop = scrollPosition.feed;
    if (scrollPosition.window) window.scrollTo(0, scrollPosition.window);
  }, [scrollPosition]);

  const openTask = (id: string) => {
    // Switching to the fixed-height page clamps scrollY before the feed unmounts.
    scrollPosition.feed = viewport.current?.scrollTop ?? 0;
    scrollPosition.window = window.scrollY;
    onSelectTask(id);
  };

  useLayoutEffect(() => {
    const onResize = () => setViewportWidth(currentViewportWidth());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const filtered = filterTasks(tasks, filter);
  const layout = layoutTaskFeed(filtered, viewportWidth);

  return (
    <div ref={viewport} class={PAGE_VIEWPORT} data-tasks-viewport="true">
      <div class={PAGE_WIDTH} data-page-content="true" data-tasks-workspace="true">
        {!hideHeader ? (
          <div class="flex flex-wrap items-center justify-between gap-3 pb-4">
            <div class={SEG_CONTROL} role="tablist" aria-label="任务状态筛选">
              {TASK_FILTERS.map(tab => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    data-task-filter={tab.key}
                    aria-pressed={active}
                    class={`${SEG_BTN} ${active ? SEG_BTN_ACTIVE : SEG_BTN_IDLE}`}
                    onClick={() => setFilter(tab.key)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_PRIMARY} px-3.5 py-1.5 text-[13px]`}
              data-task-publish-open="true"
              onClick={() => setPublishOpen(true)}
            >
              <Icon name="layers" size={14} /><span>＋ 发布任务</span>
            </button>
          </div>
        ) : null}
        <div class="flex items-start gap-4" data-task-feed="true">
          {filtered.length === 0 ? (
            <div class={`${EMPTY_STATE} w-full`} data-task-empty="true">
              {tasks.length === 0
                ? "还没有任务。点击「发布任务」选择 Handler。"
                : "当前状态下没有任务。"}
            </div>
          ) : layout.columns.map((column, index) => (
            <div key={index} class="flex min-w-0 flex-1 flex-col gap-4" data-task-column={String(index)}>
              {column.map(task => (
                <TaskCard key={task.id} task={task} activity={activity[task.id]} onOpen={() => openTask(task.id)} />
              ))}
            </div>
          ))}
        </div>
      </div>
      {publishOpen ? (
        <PublishTaskModal
          onClose={() => setPublishOpen(false)}
          onCreated={task => {
            setFilter("all");
            onTaskUpdated(task);
          }}
          onToast={onToast}
        />
      ) : null}
    </div>
  );
}
