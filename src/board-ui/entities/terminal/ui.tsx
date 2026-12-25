import { Icon } from "../../shared/ui/Icon.js";
import { terminalCardMeta } from "./model.js";
import type { TerminalView } from "./types.js";

export function TerminalCard({
  terminal,
  linkedAskId,
  selected,
  onOpen,
  onJumpAsk,
}: {
  terminal: TerminalView;
  linkedAskId: string | null;
  selected: boolean;
  onOpen: () => void;
  onJumpAsk: (id: string) => void;
}) {
  const metaParts = terminalCardMeta(terminal);
  return (
    <div
      class={`tcard c-tcard${terminal.group === "needs_attention" ? " attention" : ""}${selected ? " selected" : ""}`}
      tabIndex={0}
      role="button"
      aria-label={`查看终端 ${terminal.name || terminal.address}`}
      onClick={onOpen}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <div class="tcard-top">
        <div class="c-tcard-head-left">
          <span class={`dot ${terminal.group}${terminal.group === "working" ? " pulse" : ""}`} />
          <span class="tcard-name">{terminal.name || terminal.address}</span>
        </div>
        <span class="c-tcard-addr mono">{terminal.address}</span>
      </div>
      <div class="c-tcard-meta">
        <span class="c-tcard-meta-text">{metaParts.join(" · ")}</span>
        <span class="num c-tcard-dur">{terminal.status ?? terminal.state}{terminal.turn !== null ? ` · T${terminal.turn}` : ""}</span>
      </div>
      {linkedAskId ? (
        <button
          type="button"
          class="c-tcard-ask"
          onClick={event => {
            event.stopPropagation();
            onJumpAsk(linkedAskId);
          }}
        >
          <Icon name="inbox" size={12} /><span>待决 · {linkedAskId}</span><Icon name="arrowUpRight" size={11} />
        </button>
      ) : null}
    </div>
  );
}

