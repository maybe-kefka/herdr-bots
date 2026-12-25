import { Icon } from "../../shared/ui/Icon.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { useTerminalSession } from "./useTerminalSession.js";

type Session = ReturnType<typeof useTerminalSession>;

export function TerminalViewport({
  terminal,
  session,
  hidden,
}: {
  terminal: TerminalView;
  session: Session;
  hidden: boolean;
}) {
  const { refs, phase, interactiveActive, lineCount, statusLabel, handleWrapScroll } = session;
  const stateTone = interactiveActive
    ? "font-semibold text-term-bright"
    : phase === "live"
      ? "text-term-title"
      : phase === "connecting" || phase === "reconnecting"
        ? "text-term-state"
        : "text-term-dim";
  return (
    <div class={hidden ? "hidden" : "flex min-h-0 flex-1 flex-col bg-term-bg"} aria-hidden={hidden}>
      <div class="flex items-center justify-between gap-2.5 border-b border-term-line bg-term-bar px-4 py-2 text-[11.5px] text-term-muted">
        <span class="inline-flex items-center gap-[7px] font-mono tabular-nums text-term-title">
          <Icon name="terminal" size={12} />
          {phase === "snapshot"
            ? `hc read ${terminal.address} · ${lineCount} lines`
            : interactiveActive
              ? `hc attach ${terminal.address}`
              : `hc attach --observe ${terminal.address}`}
        </span>
        <div class="inline-flex items-center gap-2.5 font-mono text-[11px] tabular-nums">
          <span class={stateTone} data-state={interactiveActive ? "interactive" : phase}>{statusLabel}</span>
        </div>
      </div>
      <div
        class="terminal-surface-wrap flex min-h-0 flex-1 px-3 pt-3 pb-4 pl-[14px]"
        ref={refs.wrapRef}
        onScroll={handleWrapScroll}
        onKeyDown={event => {
          if (event.key === "Escape" && refs.interactiveActiveRef.current) {
            const target = event.target as Node | null;
            if (target && refs.hostRef.current?.contains(target)) {
              event.stopPropagation();
            }
          }
        }}
      >
        <div
          class="terminal-surface"
          ref={refs.hostRef}
          role="log"
          aria-label="终端输出日志"
          onClick={() => {
            if (refs.interactiveActiveRef.current) refs.termRef.current?.focus();
          }}
        />
      </div>
    </div>
  );
}
