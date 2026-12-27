import { BADGE_BASE, BADGE_TONES, CHIP_BASE, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { TerminalCard } from "../../entities/terminal/ui.js";
import type { TerminalView } from "../../entities/terminal/types.js";

export function TerminalRunsView({
  visibleTerminals,
  selectedTerminalId,
  linkedAskFor,
  onOpenTerminal,
  onJumpItem,
  batchMode,
  batchSelectedIds,
  onToggleBatchSelect,
}: {
  visibleTerminals: TerminalView[];
  selectedTerminalId: string | null;
  linkedAskFor: (terminal: TerminalView) => string | null;
  onOpenTerminal: (address: string) => void;
  onJumpItem: (id: string) => void;
  batchMode: boolean;
  batchSelectedIds: Set<string>;
  onToggleBatchSelect: (terminal: TerminalView) => void;
}) {
  const buckets = new Map<string, TerminalView[]>();
  for (const terminal of visibleTerminals) {
    const key = terminal.labels.team
      ? `${terminal.labels.team}${terminal.labels.run ? ` · ${terminal.labels.run}` : ""}`
      : terminal.workspaceMatch ? `独立会话 · ${baseName(terminal.workspace ?? terminal.cwd)}` : "本机外部 hc 终端";
    const list = buckets.get(key) ?? [];
    list.push(terminal);
    buckets.set(key, list);
  }
  if (!buckets.size) return <div class={EMPTY_STATE}>当前筛选条件下暂无运行终端。可尝试开启“全部 hc”。</div>;
  return (
    <div class="flex flex-col gap-[14px]">
      {[...buckets.entries()].map(([key, list]) => {
        const attention = list.filter(entry => entry.group === "needs_attention").length;
        const working = list.filter(entry => entry.group === "working").length;
        return (
          <section class="overflow-hidden rounded-lg border border-hairline bg-surface" key={key}>
            <div class="flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-subtle px-[14px] py-2.5">
              <div class="flex items-center gap-2 text-[13px] font-semibold"><Icon name="branch" size={14} /><span>{key}</span></div>
              <div class="flex flex-wrap items-center gap-2">
                {attention ? <span class={`${BADGE_BASE} ${BADGE_TONES.attention}`}>{attention} 需关注</span> : null}
                {working ? <span class={`${BADGE_BASE} ${BADGE_TONES.neutral}`}>{working} 运行中</span> : null}
                <span class={`${CHIP_BASE} tabular-nums`}>{list.length} 终端</span>
              </div>
            </div>
            <div class="grid grid-cols-[repeat(auto-fill,minmax(268px,1fr))] gap-2.5 p-3">
              {list.map(terminal => (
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
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
