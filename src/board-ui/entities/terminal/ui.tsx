import { Icon } from "../../shared/ui/Icon.js";
import { Dot } from "../../shared/ui/Dot.js";
import { terminalCardMeta } from "./model.js";
import type { TerminalView } from "./types.js";

const CARD_BASE = "relative flex w-full cursor-pointer flex-col gap-1.5 rounded-md border bg-surface px-[14px] py-3 text-left shadow-card transition-[border-color,background-color,box-shadow] duration-[140ms] ease-out";
const CARD_SELECTED = "border-ink-secondary shadow-[0_0_0_2.5px_var(--color-focus-ring)]";
const CARD_ATTENTION = "border-attention-border hover:shadow-[0_2px_8px_rgba(17,22,31,0.05)]";
const CARD_IDLE = "border-hairline hover:border-line-strong hover:shadow-[0_2px_8px_rgba(17,22,31,0.05)]";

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
  const cardTone = selected ? CARD_SELECTED : terminal.group === "needs_attention" ? CARD_ATTENTION : CARD_IDLE;
  return (
    <div
      class={`${CARD_BASE} ${cardTone}`}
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
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <Dot tone={`${terminal.group}${terminal.group === "working" ? " pulse" : ""}`} />
          <span class="overflow-hidden text-ellipsis whitespace-nowrap text-[13px] leading-[1.35] font-semibold text-ink">{terminal.name || terminal.address}</span>
        </div>
        <span class="shrink-0 font-mono text-[11.5px] tabular-nums text-muted">{terminal.address}</span>
      </div>
      <div class="flex items-center justify-between gap-2 text-[12px] text-muted">
        <span class="overflow-hidden text-ellipsis whitespace-nowrap">{metaParts.join(" · ")}</span>
        <span class="shrink-0 text-[11.5px] tabular-nums text-muted">{terminal.status ?? terminal.state}{terminal.turn !== null ? ` · T${terminal.turn}` : ""}</span>
      </div>
      {linkedAskId ? (
        <button
          type="button"
          class="mt-[2px] inline-flex w-fit cursor-pointer items-center gap-[5px] rounded-[5px] border-0 bg-attention-soft px-2 py-[3px] text-[11.5px] font-[550] text-attention transition-colors duration-[140ms] ease-out hover:bg-[color-mix(in_srgb,var(--color-attention-soft)_75%,var(--color-attention-border))]"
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
