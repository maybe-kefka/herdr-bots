import { TERMINAL_GROUPS, type TerminalView } from "../../entities/terminal/types.js";
import { TerminalCard } from "../../entities/terminal/ui.js";
import { EMPTY_STATE_COMPACT } from "../../shared/ui/classes.js";
import { Dot } from "../../shared/ui/Dot.js";

export function TerminalColumnsView({
  visibleTerminals,
  terminalsAvailable,
  selectedTerminalId,
  linkedAskFor,
  onOpenTerminal,
  onJumpItem,
  batchMode,
  batchSelectedIds,
  onToggleBatchSelect,
}: {
  visibleTerminals: TerminalView[];
  terminalsAvailable: boolean;
  selectedTerminalId: string | null;
  linkedAskFor: (terminal: TerminalView) => string | null;
  onOpenTerminal: (address: string) => void;
  onJumpItem: (id: string) => void;
  batchMode: boolean;
  batchSelectedIds: Set<string>;
  onToggleBatchSelect: (terminal: TerminalView) => void;
}) {
  return (
    <div class="grid grid-cols-4 items-start gap-[14px] max-[1180px]:grid-cols-2 max-[820px]:grid-cols-1">
      {TERMINAL_GROUPS.map(group => {
        const list = visibleTerminals.filter(terminal => terminal.group === group.key);
        const colTone = group.key === "needs_attention" && list.length
          ? "border-attention-border bg-[color-mix(in_srgb,var(--color-attention-soft)_45%,var(--color-subtle))]"
          : "border-hairline bg-subtle";
        return (
          <section class={`flex min-h-[160px] flex-col gap-2.5 rounded-lg border p-3 ${colTone}`} key={group.key}>
            <header class="flex items-center justify-between gap-2 px-[3px] pt-[2px] pb-1">
              <span class="inline-flex items-center gap-[7px] text-[12.5px] font-semibold text-ink-secondary"><Dot tone={group.key} />{group.label}</span>
              <span class="font-mono text-[11.5px] tabular-nums text-muted">{list.length}</span>
            </header>
            <div class="flex flex-col gap-[9px]">
              {list.length
                ? list.map(terminal => (
                  <TerminalCard
                    key={terminal.address}
                    terminal={terminal}
                    linkedAskId={linkedAskFor(terminal)}
                    selected={batchMode ? batchSelectedIds.has(terminal.address) : selectedTerminalId === terminal.address}
                    onOpen={() => onOpenTerminal(terminal.address)}
                    onJumpAsk={onJumpItem}
                    batchMode={batchMode}
                    batchSelected={batchSelectedIds.has(terminal.address)}
                    onToggleBatch={() => onToggleBatchSelect(terminal)}
                  />
                ))
                : <div class={EMPTY_STATE_COMPACT}>{terminalsAvailable ? `暂无 ${group.zh} 终端` : "hc 不可用或暂无终端"}</div>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
