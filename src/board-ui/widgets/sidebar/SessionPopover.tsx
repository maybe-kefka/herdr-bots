import { Icon } from "../../shared/ui/Icon.js";
import { shutdownEmptyState, type BoardLifecycle } from "../../shared/lib/lifecycle.js";
import { describeSession, type SessionTerminalLike } from "../../shared/lib/sessions.js";

const ROW_BASE = "flex w-full flex-col gap-1 rounded-[6px] border border-transparent px-2 py-2 text-left";
const ROW_CLICKABLE = "cursor-pointer transition-colors duration-[120ms] ease-out hover:border-hairline hover:bg-inset";
const ROW_STATIC = "bg-transparent";
const META = "inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-muted";
const STATIC_BADGE = "inline-flex items-center rounded-[4px] border border-hairline bg-inset px-1.5 py-px text-[10.5px] text-muted";

export function SessionPopover({
  id,
  lifecycle,
  clockNow,
  terminals,
  onClose,
  onOpenSessionTerminal,
}: {
  id: string;
  lifecycle: BoardLifecycle;
  clockNow: number;
  terminals: SessionTerminalLike[];
  onClose: () => void;
  onOpenSessionTerminal: (hcTerminal: string) => void;
}) {
  const sessions = lifecycle.sessions;
  const empty = shutdownEmptyState(lifecycle, clockNow);
  return (
    <div
      id={id}
      role="dialog"
      aria-label="活跃连接"
      class="absolute top-full left-0 z-[60] mt-2 flex max-h-[min(420px,70vh)] w-[320px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-lg border border-hairline bg-surface shadow-float"
    >
      <div class="flex shrink-0 items-center justify-between gap-2 border-b border-hairline bg-subtle px-3 py-2">
        <span class="text-[12px] font-semibold text-ink-secondary">活跃连接</span>
        <span class="inline-flex items-center gap-2">
          <span class="font-mono text-[11px] tabular-nums text-muted">{sessions.length}</span>
          <button
            type="button"
            class="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent p-0 text-muted hover:bg-hover hover:text-ink"
            aria-label="关闭活跃连接"
            onClick={onClose}
          >
            <Icon name="close" size={12} />
          </button>
        </span>
      </div>
      {sessions.length === 0 ? (
        <div class="px-3 py-4 text-[12.5px] leading-[1.55] text-muted" role="status">{empty.text}</div>
      ) : (
        <ul class="m-0 flex min-h-0 flex-col gap-0.5 overflow-y-auto p-1.5" aria-label="会话租约列表">
          {sessions.map(session => {
            const display = describeSession(session, terminals);
            const content = (
              <>
                <span class="flex min-w-0 items-center justify-between gap-2">
                  <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[12.5px] font-semibold text-ink">
                    {display.bot}
                  </span>
                  <span class={display.jumpable ? "shrink-0 rounded-[4px] border border-hairline bg-subtle px-1.5 py-px text-[10.5px] text-ink-secondary" : STATIC_BADGE}>
                    {display.statusLabel}
                  </span>
                </span>
                <span class="flex min-w-0 items-center justify-between gap-2">
                  <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[11.5px] text-ink-secondary" title={session.home}>
                    {display.workspace}
                  </span>
                  {display.terminal ? (
                    <span class={META} title={`终端 ${display.terminal}`}>{display.terminal}</span>
                  ) : (
                    <span class="text-[11px] text-muted">不可跳转</span>
                  )}
                </span>
              </>
            );
            return (
              <li key={session.sessionId} class="m-0">
                {display.jumpable && display.terminal ? (
                  <button
                    type="button"
                    class={`${ROW_BASE} ${ROW_CLICKABLE}`}
                    aria-label={`跳转到终端 ${display.terminal}（${display.bot} · ${display.workspace} · ${display.statusLabel}）`}
                    title={`点击跳转到终端 ${display.terminal}`}
                    onClick={() => {
                      onClose();
                      onOpenSessionTerminal(display.terminal!);
                    }}
                  >
                    {content}
                  </button>
                ) : (
                  <div
                    class={`${ROW_BASE} ${ROW_STATIC}`}
                    title="本机进程租约不可跳转到终端"
                  >
                    {content}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
