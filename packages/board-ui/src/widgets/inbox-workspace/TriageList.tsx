import { AskItemRow } from "../../entities/ask-item/ui.js";
import { itemKey } from "../../entities/ask-item/model.js";
import type { BoardItem } from "../../entities/ask-item/types.js";
import { EMPTY_STATE } from "../../shared/ui/classes.js";

export function TriageList({
  heading,
  items,
  selectedKey,
  anchorId,
  sseConnected,
  onSelect,
}: {
  heading: string;
  items: BoardItem[];
  selectedKey: string | null;
  anchorId: string | null;
  sseConnected: boolean;
  onSelect: (key: string) => void;
}) {
  return (
    <section class="flex min-h-0 flex-col border-r border-hairline bg-canvas-soft max-[820px]:max-h-[260px] max-[820px]:border-r-0 max-[820px]:border-b max-[820px]:border-hairline" aria-label={heading}>
      <div class="flex items-center justify-between border-b border-hairline px-4 py-3 text-[12px] font-[550] text-muted">
        <span>{heading}</span>
        <span class="font-mono text-[11.5px] tabular-nums">{items.length}</span>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto pb-16">
        {items.length ? items.map(item => {
          const key = itemKey(item);
          return (
            <AskItemRow
              key={key}
              item={item}
              active={selectedKey === key}
              anchorHighlight={anchorId === item.id}
              sseConnected={sseConnected}
              onSelect={() => onSelect(key)}
            />
          );
        }) : <div class={`${EMPTY_STATE} m-4`}>暂无条目</div>}
      </div>
    </section>
  );
}
