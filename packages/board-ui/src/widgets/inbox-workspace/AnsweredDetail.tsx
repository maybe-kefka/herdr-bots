import { BADGE_BASE, BADGE_TONES, BTN_BASE, BTN_DEFAULT, BTN_PRIMARY, BTN_SM } from "../../shared/ui/classes.js";
import { Dot } from "../../shared/ui/Dot.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { formatAnswerValue } from "../../shared/lib/text.js";
import { AskDeliveryInfo } from "../../entities/ask-item/ui.js";
import { filterVisibleTerminals } from "../../entities/terminal/model.js";
import { deliveryStatus } from "../../entities/ask-item/model.js";
import type { BoardItem } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";

export function AnsweredDetail({
  item,
  forwardTarget,
  sseConnected,
  onForwardTargetChange,
  onDeliver,
  terminals,
  onToast,
}: {
  item: BoardItem;
  forwardTarget: string;
  sseConnected: boolean;
  onForwardTargetChange: (target: string) => void;
  onDeliver: (item: BoardItem, replyTo: string | null) => void;
  terminals: TerminalView[];
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const fields = item.fields ?? [];
  const answers = item.answers ?? {};
  const delivery = item.delivery ?? { status: "pending", target: null, attempts: 0 };
  const st = deliveryStatus(item);
  const badgeTone = st === "delivery_failed" ? "danger" : "neutral";
  const dotClass: "danger" | "working pulse" | "idle" = st === "delivery_failed" ? "danger" : st === "delivering" ? "working pulse" : "idle";
  const deliveryBox = st === "delivery_failed"
    ? "border-danger-border bg-danger-soft"
    : st === "delivering"
      ? "border-hairline bg-subtle"
      : "border-hairline bg-surface";
  return (
    <>
      <div class="grid gap-2.5 rounded-md border border-hairline bg-subtle px-4 py-[14px]">
        {fields.length === 0 ? <div class="grid grid-cols-[minmax(120px,185px)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px] max-[820px]:grid-cols-1 max-[820px]:gap-y-[2px]"><span class="break-words text-ink">无回答记录</span></div> : fields.map(field => (
          <div class="grid grid-cols-[minmax(120px,185px)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px] max-[820px]:grid-cols-1 max-[820px]:gap-y-[2px]" key={field.name}>
            <span class="font-medium text-muted">{field.label || field.name}</span>
            <span class="break-words text-ink">{formatAnswerValue(answers[field.name])}</span>
          </div>
        ))}
      </div>
      <div class={`flex flex-col gap-3 rounded-md border px-4 py-[14px] ${deliveryBox}`}>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class={`${BADGE_BASE} ${BADGE_TONES[badgeTone]}`}>
              <Dot tone={dotClass} />
              {st === "delivery_failed" ? "投递失败" : st === "delivering" ? "投递中" : "已送达"}
            </span>
            <span class="text-[12px] text-ink-secondary">
              <AskDeliveryInfo item={item} terminals={sseConnected ? terminals : []} />
            </span>
          </div>
        </div>
        {st === "delivering" && !sseConnected ? (
          <div data-delivery-offline="true" role="status" class="flex items-start gap-[7px] text-[12.5px] leading-[1.5] text-attention">
            <Icon name="alert" size={14} /><span>看板离线，重连中：投递状态可能延迟，恢复连接后自动刷新。</span>
          </div>
        ) : null}
        {delivery.error ? (
          <div class="flex items-start gap-[7px] text-[13px] leading-[1.5] text-danger"><Icon name="alert" size={14} /><span>{delivery.error}</span></div>
        ) : null}
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={() => onDeliver(item, null)}>
            <Icon name="refresh" size={13} /><span>重试投递</span>
          </button>
          <select
            class="min-w-[196px] rounded-sm border border-control bg-surface px-[9px] py-[6px] text-[12.5px] text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus max-[820px]:w-full max-[820px]:min-w-0"
            aria-label="选择转发终端"
            value={forwardTarget}
            onChange={event => onForwardTargetChange(event.currentTarget.value)}
          >
            <option value="">选择其他存活终端转发…</option>
            {filterVisibleTerminals(terminals, "all", false)
              .filter(terminal => terminal.state === "live" && terminal.labels.kind !== "board")
              .map(terminal => (
                <option value={terminal.address} key={terminal.address}>
                  {terminal.name || terminal.address} · {terminal.address} ({baseName(terminal.workspace ?? terminal.cwd)})
                </option>
              ))}
          </select>
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${st === "delivery_failed" ? BTN_PRIMARY : BTN_DEFAULT}`}
            onClick={() => {
              if (!forwardTarget) {
                onToast("请先选择一个存活终端作为转发目标", "error");
                return;
              }
              onDeliver(item, forwardTarget);
            }}
          >
            <Icon name="forward" size={13} /><span>转发到选中终端</span>
          </button>
        </div>
      </div>
    </>
  );
}
