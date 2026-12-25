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
}: {
  visibleTerminals: TerminalView[];
  selectedTerminalId: string | null;
  linkedAskFor: (terminal: TerminalView) => string | null;
  onOpenTerminal: (address: string) => void;
  onJumpItem: (id: string) => void;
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
  if (!buckets.size) return <div class="empty-state">当前筛选条件下暂无运行终端。可尝试开启“全部 hc”。</div>;
  return (
    <div class="run-groups">
      {[...buckets.entries()].map(([key, list]) => {
        const attention = list.filter(entry => entry.group === "needs_attention").length;
        const working = list.filter(entry => entry.group === "working").length;
        return (
          <section class="run-group" key={key}>
            <div class="run-group-head">
              <div class="run-group-title"><Icon name="branch" size={14} /><span>{key}</span></div>
              <div class="c-focus-actions">
                {attention ? <span class="badge warn">{attention} 需关注</span> : null}
                {working ? <span class="badge neutral">{working} 运行中</span> : null}
                <span class="chip num">{list.length} 终端</span>
              </div>
            </div>
            <div class="run-group-grid">
              {list.map(terminal => (
                <TerminalCard
                  key={terminal.address}
                  terminal={terminal}
                  linkedAskId={linkedAskFor(terminal)}
                  selected={selectedTerminalId === terminal.address}
                  onOpen={() => onOpenTerminal(terminal.address)}
                  onJumpAsk={onJumpItem}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
