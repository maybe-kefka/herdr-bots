import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { formatAnswerValue } from "../../shared/lib/text.js";
import { deliveryStatus } from "../../entities/ask-item/model.js";
import type { BoardItem } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";

export function AnsweredDetail({
  item,
  forwardTarget,
  onForwardTargetChange,
  onDeliver,
  visibleTerminals,
  onToast,
}: {
  item: BoardItem;
  forwardTarget: string;
  onForwardTargetChange: (target: string) => void;
  onDeliver: (item: BoardItem, replyTo: string | null) => void;
  visibleTerminals: TerminalView[];
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const fields = item.fields ?? [];
  const answers = item.answers ?? {};
  const delivery = item.delivery ?? { status: "pending", target: null, attempts: 0 };
  const st = deliveryStatus(item);
  const badgeTone = st === "delivery_failed" ? "danger" : "neutral";
  const dotClass = st === "delivery_failed" ? "danger" : st === "delivering" ? "working pulse" : "idle";
  return (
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
            <span class={`badge ${badgeTone}`}>
              <span class={`dot ${dotClass}`} />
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
          <button type="button" class="btn btn-sm" onClick={() => onDeliver(item, null)}>
            <Icon name="refresh" size={13} /><span>重试投递</span>
          </button>
          <select
            class="forward-select"
            aria-label="选择转发终端"
            value={forwardTarget}
            onChange={event => onForwardTargetChange(event.currentTarget.value)}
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
