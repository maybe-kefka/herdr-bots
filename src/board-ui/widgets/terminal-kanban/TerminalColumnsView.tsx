import { TERMINAL_GROUPS, type TerminalView } from "../../entities/terminal/types.js";
import { TerminalCard } from "../../entities/terminal/ui.js";

export function TerminalColumnsView({
  visibleTerminals,
  terminalsAvailable,
  selectedTerminalId,
  linkedAskFor,
  onOpenTerminal,
  onJumpItem,
}: {
  visibleTerminals: TerminalView[];
  terminalsAvailable: boolean;
  selectedTerminalId: string | null;
  linkedAskFor: (terminal: TerminalView) => string | null;
  onOpenTerminal: (address: string) => void;
  onJumpItem: (id: string) => void;
}) {
  return (
    <div class="kanban-4col">
      {TERMINAL_GROUPS.map(group => {
        const list = visibleTerminals.filter(terminal => terminal.group === group.key);
        return (
          <section class={`kanban-col${group.key === "needs_attention" && list.length ? " attention" : ""}`} key={group.key}>
            <header class="kanban-col-head">
              <span class="kanban-col-title"><span class={`dot ${group.key}`} />{group.label}</span>
              <span class="kanban-col-count">{list.length}</span>
            </header>
            <div class="kanban-col-cards">
              {list.length
                ? list.map(terminal => (
                  <TerminalCard
                    key={terminal.address}
                    terminal={terminal}
                    linkedAskId={linkedAskFor(terminal)}
                    selected={selectedTerminalId === terminal.address}
                    onOpen={() => onOpenTerminal(terminal.address)}
                    onJumpAsk={onJumpItem}
                  />
                ))
                : <div class="empty-state kanban-empty">{terminalsAvailable ? `暂无 ${group.zh} 终端` : "hc 不可用或暂无终端"}</div>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
