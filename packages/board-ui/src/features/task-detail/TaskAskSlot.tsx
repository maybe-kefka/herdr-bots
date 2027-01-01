import { useLayoutEffect, useState } from "preact/hooks";
import type { TaskTimelineEvent, TaskRecord } from "../../entities/task/types.js";
import type { BoardItem } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import { AskDeliveryInfo } from "../../entities/ask-item/ui.js";
import { itemAssetScopeLabel, validateAskAnswers, type DraftMap, type ErrorMap } from "../../entities/ask-item/model.js";
import { BADGE_BASE, BADGE_TONES, BTN_BASE, BTN_DEFAULT, BTN_SM } from "../../shared/ui/classes.js";
import { Dot } from "../../shared/ui/Dot.js";
import { Icon } from "../../shared/ui/Icon.js";
import { formatAnswerValue } from "../../shared/lib/text.js";
import { deliverBoardItem, submitBoardItem } from "../../shared/api/endpoints.js";
import { TaskAskFields } from "./TaskAskFields.js";

const CARD = "flex min-w-0 flex-1 flex-col gap-2.5 rounded-md border px-3 py-2.5";
const CARD_OPEN = "border-attention-border bg-surface";
const CARD_DONE = "border-hairline bg-subtle";
const CARD_FAILED = "border-danger-border bg-danger-soft";
const META = "flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted";
const LINK_BTN = "cursor-pointer border-0 bg-transparent p-0 font-mono text-[11px] text-muted hover:text-ink hover:underline";

function deliveryLabel(item: BoardItem): string {
  if (item.status === "open") return "待回答";
  const status = item.delivery?.status ?? "pending";
  if (status === "delivered") return "已送达";
  if (status === "delivering") return "投递中";
  if (status === "delivery_failed") return "投递失败";
  return "待投递";
}

function deliveryState(item: BoardItem): string {
  if (item.status === "open") return "open";
  return item.delivery?.status ?? "pending";
}

export function TaskAskSlot({
  event,
  item,
  terminals,
  sseConnected,
  onItemUpdated,
  onTaskUpdated,
  onOpenTerminal,
  onToast,
}: {
  event: Extract<TaskTimelineEvent, { kind: "ask" }>;
  item: BoardItem | null;
  terminals: TerminalView[];
  sseConnected: boolean;
  onItemUpdated: (item: BoardItem) => void;
  onTaskUpdated: (task: TaskRecord) => void;
  onOpenTerminal: (idOrName: string | null) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const [draft, setDraft] = useState<DraftMap>({});
  const [errors, setErrors] = useState<ErrorMap>({});
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Reset before the new form can accept input.
  useLayoutEffect(() => {
    setDraft({});
    setErrors({});
    setLocalError(null);
  }, [item?.id]);

  if (!item) {
    return (
      <div
        class="relative flex items-center gap-2.5 text-[12.5px] text-ink-secondary"
        data-task-event="ask"
        data-task-ask-slot={event.itemId}
      >
        <span class="flex w-[18px] shrink-0 justify-center">
          <span class="inline-block h-2 w-2 rounded-full border-2 border-accent bg-surface" />
        </span>
        <span class="font-mono text-[11px] text-muted">征询 {event.itemId} · 等待同步</span>
      </div>
    );
  }

  const delivery = item.delivery ?? { status: "pending", target: null, attempts: 0 };
  const state = deliveryState(item);
  const failed = state === "delivery_failed";
  const badgeTone = failed ? "danger" : "neutral";
  const dotTone: "danger" | "working pulse" | "idle" = failed
    ? "danger" : state === "delivering" ? "working pulse" : "idle";
  const canRetry = item.status === "answered" && (state === "delivery_failed" || state === "pending");

  const submit = async () => {
    if (busy || item.status !== "open") return;
    const validated = validateAskAnswers(item.fields ?? [], draft);
    if (Object.keys(validated.errors).length > 0) {
      setErrors(validated.errors);
      onToast("请先补全表单中的必填字段", "error");
      return;
    }
    setErrors({});
    setBusy(true);
    setLocalError(null);
    try {
      const data = await submitBoardItem<BoardItem>(item.home, item.id, validated.answers);
      if (data.item) onItemUpdated(data.item);
      if (data.task) onTaskUpdated(data.task);
      setDraft({});
      onToast("已保存答案并开始投递");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setLocalError(message);
      onToast(message, "error");
    } finally {
      setBusy(false);
    }
  };

  const retry = async () => {
    if (busy) return;
    setBusy(true);
    setLocalError(null);
    try {
      const data = await deliverBoardItem<BoardItem>(item.home, item.id, null);
      if (data.item) onItemUpdated(data.item);
      onToast("已重试投递");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setLocalError(message);
      onToast(message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      class="relative flex gap-2.5 text-[13px]"
      data-task-event="ask"
      data-task-ask-slot={event.itemId}
    >
      <span class="flex w-[18px] shrink-0 justify-center pt-2">
        <span class={`inline-block h-2 w-2 rounded-full border-2 bg-surface ${failed ? "border-danger" : "border-accent"}`} />
      </span>
      <div
        class={`${CARD} ${failed ? CARD_FAILED : item.status === "open" ? CARD_OPEN : CARD_DONE}`}
        data-task-ask-card={item.id}
        data-task-ask-status={item.status}
        data-task-ask-delivery={state}
      >
        <div class={META}>
          <span class="font-semibold text-ink">{item.title}</span>
          <span class="inline-flex items-center gap-1.5">
            <span class={`${BADGE_BASE} ${BADGE_TONES[badgeTone]}`}>
              <Dot tone={dotTone} /><span>{deliveryLabel(item)}</span>
            </span>
            <span class="font-mono text-[10.5px] text-muted">{item.id}</span>
            <span class="font-mono text-[10.5px] text-muted" data-task-ask-asset-scope={itemAssetScopeLabel(item)} data-task-ask-scope-kind={item.assetScope.kind}>
              {itemAssetScopeLabel(item)}
            </span>
            {item.scope ? <span class="text-[10.5px] text-muted" data-task-ask-scope-label={item.scope}>{item.scope}</span> : null}
          </span>
        </div>
        {item.summary ? <p class="m-0 text-[12.5px] leading-[1.55] text-ink-secondary">{item.summary}</p> : null}
        {item.replyTo ? (
          <button
            type="button"
            class={LINK_BTN}
            title={`打开终端 ${item.replyTo}`}
            onClick={() => onOpenTerminal(item.replyTo)}
          >
            回传终端 · {item.replyTo}
          </button>
        ) : null}

        {item.status === "open" ? (
          <>
            <TaskAskFields
              fields={item.fields ?? []}
              draft={draft}
              errors={errors}
              onChange={(name, value) => {
                setDraft(prev => ({ ...prev, [name]: value }));
                if (errors[name]) {
                  setErrors(prev => {
                    const next = { ...prev };
                    delete next[name];
                    return next;
                  });
                }
              }}
            />
            <div class="flex items-center justify-end gap-2">
              <button
                type="button"
                data-task-ask-submit="true"
                class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
                disabled={busy}
                onClick={() => { void submit(); }}
              >
                <Icon name="send" size={13} /><span>{busy ? "提交中…" : "提交回答并回传"}</span>
              </button>
            </div>
          </>
        ) : (
          <div class="flex flex-col gap-2" data-task-ask-answered="true">
            <div class="flex flex-col gap-1 rounded-[6px] border border-hairline bg-surface px-2.5 py-2 text-[12.5px]">
              {(item.fields ?? []).map(field => (
                <div key={field.name} class="flex gap-2">
                  <span class="shrink-0 font-medium text-muted">{field.label || field.name}</span>
                  <span class="min-w-0 break-words text-ink">{formatAnswerValue(item.answers?.[field.name])}</span>
                </div>
              ))}
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-secondary">
              <span>
                <AskDeliveryInfo item={item} terminals={sseConnected ? terminals : []} />
              </span>
              {canRetry ? (
                <button
                  type="button"
                  data-task-ask-retry="true"
                  class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
                  disabled={busy}
                  onClick={() => { void retry(); }}
                >
                  <Icon name="refresh" size={13} /><span>重试投递</span>
                </button>
              ) : null}
            </div>
            {delivery.error ? (
              <div class="flex items-start gap-1.5 text-[12px] leading-[1.5] text-danger">
                <Icon name="alert" size={13} /><span>{delivery.error}</span>
              </div>
            ) : null}
            {state === "delivering" && !sseConnected ? (
              <div data-delivery-offline="true" role="status" class="flex items-start gap-1.5 text-[12px] leading-[1.5] text-attention">
                <Icon name="alert" size={13} /><span>看板离线，重连中：投递状态可能延迟，恢复连接后自动刷新。</span>
              </div>
            ) : null}
          </div>
        )}
        {localError ? (
          <p class="m-0 text-[12px] text-danger" role="alert" data-task-ask-error="true">{localError}</p>
        ) : null}
      </div>
    </div>
  );
}
