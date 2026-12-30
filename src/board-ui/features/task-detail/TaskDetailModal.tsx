import { useEffect, useState } from "preact/hooks";
import {
  BADGE_BASE, BADGE_TONES, BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM, EMPTY_STATE_COMPACT,
} from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import { taskStatusToAvatarState } from "../../shared/ui/bot-avatar.js";
import { requestTaskDone, requestTaskFollowup, requestTaskRetry } from "../../shared/api/endpoints.js";
import {
  TASK_DELIVERY_LABELS, taskAttachments, taskLaunchFailure, taskOwner, taskOwnerLabel, taskPrimaryImage, taskStatusMeta,
} from "../../entities/task/model.js";
import type { TaskRecord } from "../../entities/task/types.js";
import type { BoardItem } from "../../entities/ask-item/types.js";
import { buildTimelineItems } from "./floors.js";
import { HandoffPanel } from "./HandoffPanel.js";
import { TaskAskSlot } from "./TaskAskSlot.js";
import { TaskFloorRow } from "./TaskFloorRow.js";
import { TimelineRow } from "./TimelineRow.js";

const BACKDROP = "fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,23,42,0.45)] p-4";
const CARD_BASE = "relative z-[61] overflow-hidden rounded-[16px] border border-hairline bg-surface shadow-float";
const SPLIT_CARD = "grid h-[min(680px,84vh)] w-[min(1040px,92vw)] grid-cols-[1.08fr_1fr] grid-rows-[minmax(0,1fr)] max-[900px]:flex max-[900px]:h-auto max-[900px]:max-h-[88vh] max-[900px]:flex-col";
const TEXT_CARD = "flex max-h-[84vh] w-full max-w-[680px] flex-col";
const FOLLOWUP_INPUT = "min-w-0 flex-1 rounded-pill border border-hairline bg-subtle px-3.5 py-2 text-[13px] text-ink placeholder:text-muted focus:border-focus focus:outline-none";

export function TaskDetailModal({
  task,
  items,
  sseConnected,
  onClose,
  onTaskUpdated,
  onItemUpdated,
  onOpenTerminal,
  onToast,
}: {
  task: TaskRecord;
  items: BoardItem[];
  sseConnected: boolean;
  onClose: () => void;
  onTaskUpdated: (task: TaskRecord) => TaskRecord;
  onItemUpdated: (item: BoardItem) => void;
  onOpenTerminal: (idOrName: string | null) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const [followup, setFollowup] = useState("");
  const [sending, setSending] = useState(false);
  const [doneBusy, setDoneBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [imageZoomed, setImageZoomed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (imageZoomed) {
        setImageZoomed(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose, imageZoomed]);

  const owner = taskOwner(task);
  const ownerLabel = owner ? taskOwnerLabel(owner) : "未分配 Owner";
  const status = taskStatusMeta(task.status);
  const launchFailure = taskLaunchFailure(task);
  const attachments = taskAttachments(task);
  const image = taskPrimaryImage(task);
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
    const message = followup.trim();
    if (!message || sending) return;
    const wasDone = isDone;
    setSending(true);
    setError(null);
    try {
      const response = await requestTaskFollowup(task.id, message);
      const updated = onTaskUpdated(response);
      setFollowup("");
      const followupEvent = updated.timeline.slice(task.timeline.length).find(event =>
        event.kind === "message" && event.channel === "user" && event.text === message);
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
    <div class={BACKDROP} data-task-detail-modal="true">
      <div class="fixed inset-0" aria-hidden="true" onClick={onClose} />
      <div
        class={`${CARD_BASE} ${image ? SPLIT_CARD : TEXT_CARD}`}
        role="dialog"
        aria-modal="true"
        aria-label={`任务详情 ${task.title}`}
        data-task-detail-layout={image ? "split" : "text-only"}
      >
        {image ? (
          <div class="flex min-h-0 min-w-0 items-center justify-center overflow-hidden bg-slate-950 p-5 max-[900px]:max-h-[42vh]" data-task-detail-media="true">
            <img
              src={image.url}
              alt={image.name}
              title="点击放大查看原图"
              data-task-detail-image="true"
              class="block max-h-full max-w-full cursor-zoom-in rounded-[8px] object-contain"
              onClick={() => setImageZoomed(true)}
            />
          </div>
        ) : null}
        <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <header class="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-3">
            <div class="flex min-w-0 flex-wrap items-center gap-2 text-[12.5px]">
              <span class={`${BADGE_BASE} ${launchFailure ? BADGE_TONES.danger : BADGE_TONES.neutral}`}>
                <span class={`inline-block h-[7px] w-[7px] rounded-full ${launchFailure ? "bg-danger" : status.dot}`} />
                <span>{launchFailure ? "启动失败" : status.label}</span>
              </span>
              {owner ? (
                <BotAvatar
                  name={owner.name}
                  state={taskStatusToAvatarState(task.status, Boolean(launchFailure))}
                  size={20}
                />
              ) : null}
              <span class="text-muted">Owner</span>
              {owner ? (
                <button
                  type="button"
                  data-task-owner-terminal={owner.terminalId ?? ""}
                  class="cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-ink hover:text-accent hover:underline disabled:cursor-default"
                  title={owner.terminalId ? `打开终端 ${owner.terminalId}` : "Owner 终端尚未就绪"}
                  disabled={!owner.terminalId}
                  onClick={() => onOpenTerminal(owner.terminalId)}
                >
                  {ownerLabel}
                </button>
              ) : <span class="font-semibold text-ink">{ownerLabel}</span>}
              {owner?.terminalId ? <span class="font-mono text-[11px] text-muted">{owner.terminalId}</span> : null}
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              {!isDone ? (
                <button
                  type="button"
                  class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
                  data-task-handoff-open="true"
                  aria-pressed={handoffOpen}
                  onClick={() => setHandoffOpen(open => !open)}
                >
                  移交
                </button>
              ) : null}
              {!isDone ? (
                <button
                  type="button"
                  class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
                  data-task-done-button="true"
                  disabled={doneBusy}
                  onClick={() => { void closeTask(); }}
                >
                  {doneBusy ? "结单中…" : "结束任务"}
                </button>
              ) : null}
              <button
                type="button"
                class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
                data-task-detail-close="true"
                aria-label="关闭任务详情"
                onClick={onClose}
              >
                <Icon name="close" size={15} />
              </button>
            </div>
          </header>
          <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4" data-task-detail-scroll="true">
            <div class="flex flex-col gap-2">
              <h2 class="m-0 text-[17px] leading-snug font-semibold text-ink" data-task-detail-title="true">{task.title}</h2>
              {task.prompt ? <p class="m-0 whitespace-pre-wrap text-[13.5px] text-ink-secondary">{task.prompt}</p> : null}
              {attachments.length > 0 ? (
                <div class="flex flex-wrap gap-1.5" data-task-detail-attachments="true">
                  {attachments.map(attachment => (
                    <span
                      key={attachment.name}
                      data-task-attachment={attachment.name}
                      class="inline-flex items-center gap-1 rounded-[5px] border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary"
                    >
                      <Icon name="file" size={11} /><span>{attachment.name}</span>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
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
            <div class="flex flex-col gap-3" data-task-timeline="true">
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
          </div>
          <footer class="flex shrink-0 items-center gap-2 border-t border-hairline px-4 py-3">
            <input
              type="text"
              data-task-followup-input="true"
              class={FOLLOWUP_INPUT}
              value={followup}
              disabled={sending}
              placeholder={isDone ? "任务已结单，发送新消息将重新打开…" : `发给当前 Owner (${ownerLabel})…`}
              onInput={event => setFollowup(event.currentTarget.value)}
              onKeyDown={event => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                void submitFollowup();
              }}
            />
            <button
              type="button"
              data-task-followup-submit="true"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`}
              disabled={sending || !followup.trim()}
              onClick={() => { void submitFollowup(); }}
            >
              {sending ? "发送中…" : isDone ? "重新打开" : "发送"}
            </button>
          </footer>
        </div>
      </div>
      {image && imageZoomed ? (
        <div
          class="fixed inset-0 z-[70] flex items-center justify-center bg-black/82 p-6"
          data-task-image-lightbox="true"
          role="dialog"
          aria-modal="true"
          aria-label={`放大查看 ${image.name}`}
          onClick={() => setImageZoomed(false)}
        >
          <img
            src={image.url}
            alt={image.name}
            class="max-h-[92vh] max-w-[94vw] cursor-zoom-out rounded-[10px] object-contain shadow-float"
          />
        </div>
      ) : null}
    </div>
  );
}
