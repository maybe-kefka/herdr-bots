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
  return (
    <div class={`terminal-viewport${hidden ? " is-hidden" : ""}`} aria-hidden={hidden}>
      <div class="terminal-viewport-bar">
        <span class="terminal-vp-title mono">
          <Icon name="terminal" size={12} />
          {phase === "snapshot"
            ? `hc read ${terminal.address} · ${lineCount} lines`
            : interactiveActive
              ? `hc attach ${terminal.address}`
              : `hc attach --observe ${terminal.address}`}
        </span>
        <div class="terminal-vp-meta mono">
          <span class={`terminal-vp-state ${phase}${interactiveActive ? " interactive" : ""}`}>{statusLabel}</span>
        </div>
      </div>
      <div
        class="terminal-surface-wrap"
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
