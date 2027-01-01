import { useLayoutEffect, useRef, useState } from "preact/hooks";
import {
  BADGE_BASE, BADGE_TONES, BTN_BASE, BTN_DEFAULT, BTN_PRIMARY, BTN_SM, EMPTY_STATE_COMPACT,
} from "../../shared/ui/classes.js";
import { baseName } from "../../shared/lib/path.js";
import { relativeTime } from "../../shared/lib/text.js";
import { CollapsibleMarkdown } from "../../shared/ui/CollapsibleMarkdown.js";
import { BoardImage, ImageLightbox } from "../../entities/board-resource/Image.js";
import { RichTaskComposer, useTaskComposer } from "../../shared/ui/RichTaskComposer.js";
import { TopStrip } from "./TopStrip.js";
import { Icon } from "../../shared/ui/Icon.js";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import { taskStatusToAvatarState } from "../../shared/ui/bot-avatar.js";
import { requestTaskDone, requestTaskFollowup, requestTaskRetry } from "../../shared/api/endpoints.js";
import {
  TASK_DELIVERY_LABELS, taskAttachments, taskLaunchFailure, taskOwner, taskOwnerLabel, taskStatusMeta,
} from "../../entities/task/model.js";
import { TaskActivityLabel } from "../../entities/task/TaskActivityLabel.js";
import type { TaskActivity, TaskRecord } from "../../entities/task/types.js";
import type { BoardItem } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import { buildTimelineItems } from "../../features/task-detail/floors.js";
import { HandoffPanel } from "../../features/task-detail/HandoffPanel.js";
import { TaskAskSlot } from "../../features/task-detail/TaskAskSlot.js";
import { TaskFloorRow } from "../../features/task-detail/TaskFloorRow.js";
import { TaskFileLink } from "../../features/task-detail/TaskAttachments.js";
import { TimelineRow } from "../../features/task-detail/TimelineRow.js";

const READING_COLUMN = "mx-auto w-full max-w-[864px] shrink-0";
const RETURN_TO_BOTTOM_THRESHOLD = 80;

function useTimelineScroll() {
  const viewport = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);
  const composer = useRef<HTMLDivElement>(null);
  const [showReturn, setShowReturn] = useState(false);

  useLayoutEffect(() => {
    const scroll = viewport.current;
    if (!scroll || !article.current || !composer.current) return;
    let atBottom = false;
    const update = () => {
      const remaining = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop;
      atBottom = remaining <= 1; // scrollTop can be fractional while the heights are rounded.
      setShowReturn(remaining > RETURN_TO_BOTTOM_THRESHOLD);
    };
    // Pin the last event while typing or resizing, but keep the reading position when content expands.
    const layoutObserver = new ResizeObserver(() => {
      if (atBottom) scroll.scrollTop = scroll.scrollHeight;
      update();
    });
    layoutObserver.observe(scroll);
    layoutObserver.observe(composer.current);
    const contentObserver = new ResizeObserver(update);
    contentObserver.observe(article.current);
    scroll.addEventListener("scroll", update);
    update();
    return () => {
      layoutObserver.disconnect();
      contentObserver.disconnect();
      scroll.removeEventListener("scroll", update);
    };
  }, []);

  function returnToBottom() {
    const scroll = viewport.current;
    if (!scroll) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroll.scrollTo({ top: scroll.scrollHeight, behavior: reducedMotion ? "instant" : "smooth" });
  }

  return { viewport, article, composer, showReturn, returnToBottom };
}

export function TaskDetailPage({
  task,
  activity,
  items,
  terminals,
  sseConnected,
  onBack,
  staleBuild,
  onTaskUpdated,
  onItemUpdated,
  onOpenTerminal,
  onToast,
}: {
  task: TaskRecord;
  activity?: TaskActivity;
  items: BoardItem[];
  terminals: TerminalView[];
  sseConnected: boolean;
  onBack: () => void;
  staleBuild: boolean;
  onTaskUpdated: (task: TaskRecord) => TaskRecord;
  onItemUpdated: (item: BoardItem) => void;
  onOpenTerminal: (idOrName: string | null) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const draft = useTaskComposer();
  const timeline = useTimelineScroll();
  const [sending, setSending] = useState(false);
  const [doneBusy, setDoneBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [imageIndex, setImageIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (imageIndex !== null || !handoffOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setHandoffOpen(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [handoffOpen, imageIndex]);

  const owner = taskOwner(task);
  const terminalTitle = owner?.terminalId ? `点击查看终端 ${owner.terminalId}` : "Owner 终端尚未就绪";
  const ownerLabel = owner ? taskOwnerLabel(owner) : "未分配 Owner";
  const status = taskStatusMeta(task.status);
  const launchFailure = taskLaunchFailure(task);
  const attachments = taskAttachments(task);
  const images = attachments.filter(file => file.isImage).map(file => ({ src: file.url, label: file.name }));
  const documents = attachments.filter(file => !file.isImage);
  const isDone = task.status === "done";
  const timelineItems = buildTimelineItems(task);

  const retryOwner = async () => {
    if (retrying || isDone) return;
    setRetrying(true);
    setError(null);
    try {
      const updated = await requestTaskRetry(task.id);
      onTaskUpdated(updated);
      const stillFailed = taskLaunchFailure(updated);
      if (stillFailed) {
        onToast(`重试启动仍失败：${stillFailed.message}`, "error");
      } else {
        onToast(`已重新启动 ${ownerLabel}`);
      }
    } catch (reason) {
      const messageText = reason instanceof Error ? reason.message : String(reason);
      setError(messageText);
      onToast(messageText, "error");
    } finally {
      setRetrying(false);
    }
  };

  const submitFollowup = async () => {
    const message = draft.text.trim();
    if (sending || draft.reading || (!message && !draft.attachments.length)) return;
    const wasDone = isDone;
    setSending(true);
    setError(null);
    try {
      const { followupEventId, ...response } = await requestTaskFollowup(task.id, message, draft.attachments);
      const updated = onTaskUpdated(response);
      draft.reset();
      const followupEvent = updated.timeline.slice(task.timeline.length).find(event =>
        event.kind === "message" && event.channel === "user"
        && (followupEventId ? event.id === followupEventId : event.text === message));
      const delivery = (followupEvent?.kind === "message" && followupEvent.delivery) || "unknown";
      const prefix = wasDone ? "已重新打开任务，" : "";
      const hint = delivery === "unknown" ? "，请先核实是否送达再重试" : "";
      onToast(`${prefix}跟进消息${TASK_DELIVERY_LABELS[delivery]}${hint}`,
        delivery === "failed" || delivery === "unknown" ? "error" : "ok");
    } catch (reason) {
      const messageText = reason instanceof Error ? reason.message : String(reason);
      setError(messageText);
      onToast(messageText, "error");
    } finally {
      setSending(false);
    }
  };

  const closeTask = async () => {
    if (doneBusy || isDone) return;
    setDoneBusy(true);
    setError(null);
    try {
      const updated = await requestTaskDone(task.id);
      onTaskUpdated(updated);
      onToast("任务已结单");
    } catch (reason) {
      const messageText = reason instanceof Error ? reason.message : String(reason);
      setError(messageText);
      onToast(messageText, "error");
    } finally {
      setDoneBusy(false);
    }
  };

  return (
    <div class="flex min-h-0 min-w-0 flex-1 flex-col bg-surface" data-task-detail-page="true" data-task-revision={String(task.revision ?? 1)}>
      <TopStrip
        staleBuild={staleBuild}
        tabs={
          <div class="flex min-w-0 items-center gap-3 max-[820px]:flex-wrap max-[820px]:gap-y-1 max-[640px]:gap-x-1.5">
            <button
              type="button"
              class="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-[14px] font-semibold text-ink hover:text-accent"
              data-task-back="true"
              onClick={onBack}
            >
              ← 任务
            </button>
            <span class="h-4 w-px bg-hairline max-[640px]:hidden" />
            <span class={`${BADGE_BASE} shrink-0 max-[360px]:px-1 ${launchFailure ? BADGE_TONES.danger : status.pill}`}>
              <span class={`h-[7px] w-[7px] rounded-full max-[360px]:hidden ${launchFailure ? "bg-danger" : status.dot}`} />
              {launchFailure ? "启动失败" : status.label}
            </span>
            {owner ? (
              <button
                type="button"
                data-task-owner-terminal={owner.terminalId ?? ""}
                class="group inline-flex min-w-0 cursor-pointer items-center gap-1.5 max-[820px]:flex-1 border-0 bg-transparent p-0 text-[12.5px] font-semibold text-ink enabled:hover:text-accent disabled:cursor-default"
                title={terminalTitle}
                disabled={!owner.terminalId}
                onClick={() => onOpenTerminal(owner.terminalId)}
              >
                <BotAvatar
                  name={owner.name}
                  label={terminalTitle}
                  class="rounded-full group-enabled:group-hover:ring-2 group-enabled:group-hover:ring-control"
                  state={taskStatusToAvatarState(task.status, Boolean(launchFailure), activity)}
                  size={20}
                />
                <span class="font-normal text-muted max-[640px]:hidden">Owner</span>
                <span class="flex min-w-0 items-center gap-1.5 max-[640px]:flex-col max-[640px]:items-start max-[640px]:gap-0 max-[640px]:leading-[15px]">
                  <span class="max-w-full truncate">{owner.name}</span>
                  {owner.terminalId ? <code class="max-w-full truncate text-[11px] font-normal text-muted">{owner.terminalId}</code> : null}
                </span>
              </button>
            ) : <span class="truncate text-[12px] text-muted">{ownerLabel}</span>}
            {!launchFailure && <TaskActivityLabel task={task} activity={activity} />}
          </div>
        }
        right={!isDone && (
          <div class="flex gap-1.5">
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} max-[640px]:px-1.5`}
              data-task-handoff-open="true"
              aria-expanded={handoffOpen}
              onClick={() => setHandoffOpen(open => !open)}
            >
              移交
            </button>
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} max-[640px]:px-1.5`}
              data-task-done-button="true"
              disabled={doneBusy}
              onClick={() => { void closeTask(); }}
            >
              {doneBusy ? "结单中…" : "结束任务"}
            </button>
          </div>
        )}
      />
      <div ref={timeline.viewport} class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain scroll-pt-4 px-[22px] pb-3 max-[820px]:px-[14px]" data-task-detail-scroll="true">
        <article ref={timeline.article} class={`${READING_COLUMN} flex flex-col gap-4 pt-[26px] pb-5 [overflow-wrap:anywhere] max-[820px]:pt-5`}>
          <section>
            <h1 class="m-0 text-[22px] leading-snug font-semibold tracking-[-0.02em] text-ink max-[820px]:text-[20px]" data-task-detail-title="true">{task.title}</h1>
            <div class="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-muted">
              <Icon name="folder" size={14} />
              <span title={task.cwd}>{baseName(task.cwd)}</span>
              <span>·</span>
              <time dateTime={task.createdAt} title={task.createdAt}>{relativeTime(task.createdAt)} 创建</time>
              <span data-task-revision-label="true">· rev {task.revision ?? 1}</span>
              {attachments.length ? <span>· {attachments.length} 个附件</span> : null}
            </div>
            {task.prompt ? <div class="mt-4 max-w-[52em] text-[14px] text-ink-secondary"><CollapsibleMarkdown source={task.prompt} /></div> : null}
            {images.length > 0 ? (
              <div class="mt-3.5 grid grid-cols-3 gap-2.5 max-[640px]:gap-1.5" data-task-detail-media="true">
                {images.map((image, index) => (
                  <button
                    key={image.src}
                    type="button"
                    class="cursor-zoom-in overflow-hidden rounded-[9px] border border-control bg-subtle p-0 hover:border-line-strong"
                    title={`放大查看 ${image.label}`}
                    onClick={() => setImageIndex(index)}
                  >
                    <BoardImage src={image.src} alt={image.label} class="block aspect-[1.94] w-full object-cover max-[640px]:aspect-[1.4]" data-task-detail-image="true" />
                  </button>
                ))}
              </div>
            ) : null}
            {documents.length > 0 ? (
              <div class="mt-2.5 flex flex-wrap gap-1.5" data-task-detail-attachments="true">
                {documents.map(file => <TaskFileLink key={file.url} file={file} />)}
              </div>
            ) : null}
          </section>
          {launchFailure ? (
            <div
              data-task-launch-failure="true"
              class="flex flex-col gap-2.5 rounded-[10px] border border-danger-border bg-danger-soft px-3.5 py-3 text-[12.5px]"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold text-danger">
                  {launchFailure.targetName ? `Owner ${launchFailure.targetName} 启动失败` : "Owner 启动失败"}
                </span>
                {launchFailure.terminalId || owner?.terminalId ? (
                  <span class="font-mono text-[11px] text-danger/80">
                    {launchFailure.terminalId ?? owner?.terminalId}
                  </span>
                ) : null}
              </div>
              <p class="m-0 whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-ink">
                {launchFailure.message}
              </p>
              <div class="flex flex-wrap items-center gap-2">
                {launchFailure.terminalId || owner?.terminalId ? (
                  <button
                    type="button"
                    class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
                    onClick={() => onOpenTerminal(launchFailure.terminalId ?? owner?.terminalId ?? null)}
                  >
                    查看终端
                  </button>
                ) : null}
                {!isDone ? (
                  <button
                    type="button"
                    data-task-retry-button="true"
                    class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`}
                    disabled={retrying}
                    onClick={() => { void retryOwner(); }}
                  >
                    {retrying ? "重试中…" : "重试启动 Owner"}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
          {handoffOpen && !isDone ? (
            <HandoffPanel
              task={task}
              onUpdated={onTaskUpdated}
              onClose={() => setHandoffOpen(false)}
              onToast={onToast}
            />
          ) : null}
          <div class="flex items-center gap-2.5 text-[11px] font-semibold tracking-[0.05em] text-muted uppercase">
            <span>Timeline</span>
            <span class="h-px flex-1 bg-hairline" />
          </div>
          <div class="flex flex-col gap-3" data-task-timeline="true" aria-live="polite" aria-relevant="additions">
            {timelineItems.map(item => {
              if (item.kind === "floor") {
                return (
                  <TaskFloorRow
                    key={`floor-${item.floor.key}`}
                    floor={item.floor}
                    onOpenTerminal={onOpenTerminal}
                  />
                );
              }
              if (item.kind === "ask") {
                const askItem = items.find(entry => entry.id === item.event.itemId
                  && (!item.event.home || entry.home === item.event.home))
                  ?? items.find(entry => entry.id === item.event.itemId)
                  ?? null;
                return (
                  <TaskAskSlot
                    key={item.event.id}
                    event={item.event}
                    item={askItem}
                    terminals={terminals}
                    sseConnected={sseConnected}
                    onItemUpdated={onItemUpdated}
                    onTaskUpdated={onTaskUpdated}
                    onOpenTerminal={onOpenTerminal}
                    onToast={onToast}
                  />
                );
              }
              return (
                <TimelineRow
                  key={item.event.id}
                  event={item.event}
                  task={task}
                  onOpenTerminal={onOpenTerminal}
                />
              );
            })}
            {timelineItems.length === 0 ? (
              <div class={EMPTY_STATE_COMPACT}>暂无时间线事件</div>
            ) : null}
          </div>
          {error ? (
            <p class="m-0 rounded-sm border border-danger-border bg-danger-soft px-3 py-2 text-[12px] text-danger" role="alert" data-task-detail-error="true">
              {error}
            </p>
          ) : null}
        </article>
        <div ref={timeline.composer} class={`${READING_COLUMN} sticky bottom-0 z-10 mt-auto rounded-[10px] bg-surface shadow-[0_3px_16px_rgba(17,22,31,0.10)]`}>
          {timeline.showReturn && (
            <button type="button" title="回到底部" aria-label="回到底部" onClick={timeline.returnToBottom}
              class="absolute right-0 bottom-full mb-2 inline-flex size-9 items-center justify-center rounded-full border border-control bg-surface text-ink-secondary shadow-md hover:bg-hover hover:text-ink">
              <Icon name="chevronDown" size={19} />
            </button>
          )}
          <RichTaskComposer draft={draft} disabled={sending} followup={{ ownerLabel, isDone, onSend: submitFollowup }} />
        </div>
      </div>
      {imageIndex !== null ? (
        <ImageLightbox images={images} index={imageIndex} onIndexChange={setImageIndex} onClose={() => setImageIndex(null)} />
      ) : null}
    </div>
  );
}
