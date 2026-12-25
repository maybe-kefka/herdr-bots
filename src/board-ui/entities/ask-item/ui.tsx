import { baseName } from "../../shared/lib/path.js";
import { relativeTime } from "../../shared/lib/text.js";
import { isDelivering, isFailedItem, itemDotClass, itemKey } from "./model.js";
import type { BoardItem } from "./types.js";

export function AskItemRow({
  item,
  active,
  anchorHighlight,
  onSelect,
}: {
  item: BoardItem;
  active: boolean;
  anchorHighlight: boolean;
  onSelect: () => void;
}) {
  const key = itemKey(item);
  const stateNote = isFailedItem(item)
    ? <span class="c-row-state is-danger">投递失败</span>
    : isDelivering(item)
      ? <span class="c-row-state is-muted">投递中</span>
      : null;
  return (
    <button
      type="button"
      class={`c-triage-row${active ? " active" : ""}${anchorHighlight ? " anchor-highlight" : ""}`}
      data-item-key={key}
      onClick={onSelect}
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
}
