import { AskItemRow } from "../../entities/ask-item/ui.js";
import { itemKey } from "../../entities/ask-item/model.js";
import type { BoardItem } from "../../entities/ask-item/types.js";

export function TriageList({
  heading,
  items,
  selectedKey,
  anchorId,
  onSelect,
}: {
  heading: string;
  items: BoardItem[];
  selectedKey: string | null;
  anchorId: string | null;
  onSelect: (key: string) => void;
}) {
  return (
    <section class="c-triage-list" aria-label={heading}>
      <div class="c-triage-head">
        <span>{heading}</span>
        <span class="c-triage-count num">{items.length}</span>
      </div>
      <div class="c-triage-scroll">
        {items.length ? items.map(item => {
          const key = itemKey(item);
          return (
            <AskItemRow
              key={key}
              item={item}
              active={selectedKey === key}
              anchorHighlight={anchorId === item.id}
              onSelect={() => onSelect(key)}
            />
          );
        }) : <div class="empty-state c-triage-empty">暂无条目</div>}
      </div>
    </section>
  );
}
