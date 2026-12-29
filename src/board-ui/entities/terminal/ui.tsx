import { Icon } from "../../shared/ui/Icon.js";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import { terminalGroupToAvatarState } from "../../shared/ui/bot-avatar.js";
import { isManageableTerminal, terminalCardMeta } from "./model.js";
import type { TerminalView } from "./types.js";

const CARD_BASE = "relative flex w-full cursor-pointer flex-col gap-1.5 rounded-md border bg-surface px-[14px] py-3 text-left shadow-card transition-[border-color,background-color,box-shadow] duration-[140ms] ease-out";
const CARD_SELECTED = "border-ink-secondary shadow-[0_0_0_2.5px_var(--color-focus-ring)]";
const CARD_ATTENTION = "border-attention-border hover:shadow-[0_2px_8px_rgba(17,22,31,0.05)]";
const CARD_IDLE = "border-hairline hover:border-line-strong hover:shadow-[0_2px_8px_rgba(17,22,31,0.05)]";

export function TerminalSelectCheckbox({
  checked,
  disabled = false,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onToggle?: () => void;
}) {
  const tone = disabled
    ? "cursor-not-allowed border-hairline bg-subtle text-transparent opacity-60"
    : checked
      ? "cursor-pointer border-ink bg-ink text-surface"
      : "cursor-pointer border-line-strong bg-surface text-transparent hover:border-ink";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled}
      disabled={disabled}
      title={disabled ? "不可由本看板管理" : label}
      class={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-[background-color,border-color,color] duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus ${tone}`}
      onClick={event => {
        event.stopPropagation();
        if (!disabled) onToggle?.();
      }}
      onKeyDown={event => event.stopPropagation()}
    >
      <Icon name="check" size={11} />
    </button>
  );
}

export function TerminalCard({
  terminal,
  linkedAskId,
  selected,
  onOpen,
  onJumpAsk,
  batchMode = false,
  batchSelected = false,
  onToggleBatch,
}: {
  terminal: TerminalView;
  linkedAskId: string | null;
  selected: boolean;
  onOpen: () => void;
  onJumpAsk: (id: string) => void;
  batchMode?: boolean;
  batchSelected?: boolean;
  onToggleBatch?: () => void;
}) {
  const metaParts = terminalCardMeta(terminal);
  const manageable = isManageableTerminal(terminal);
  const cardTone = selected ? CARD_SELECTED : terminal.group === "needs_attention" ? CARD_ATTENTION : CARD_IDLE;
  const label = terminal.name || terminal.address;
  const activate = () => {
    if (batchMode) {
      if (manageable) onToggleBatch?.();
      return;
    }
    onOpen();
  };
  return (
    <div
      class={`${CARD_BASE} ${cardTone}`}
      tabIndex={0}
      role="button"
      aria-label={batchMode ? (manageable ? `选择终端 ${label}` : `不可管理终端 ${label}`) : `查看终端 ${label}`}
      onClick={activate}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate();
        }
      }}
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          {batchMode ? (
            <TerminalSelectCheckbox
              checked={batchSelected}
              disabled={!manageable}
              label={manageable ? `选择终端 ${label}` : `不可管理终端 ${label}`}
              onToggle={() => onToggleBatch?.()}
            />
          ) : null}
          <BotAvatar
            name={terminal.labels.bot || terminal.labels.role || terminal.agent || label}
            state={terminalGroupToAvatarState(terminal.group, terminal.state)}
            size={20}
          />
          <span class="overflow-hidden text-ellipsis whitespace-nowrap text-[13px] leading-[1.35] font-semibold text-ink">{label}</span>
          {batchMode && !manageable ? <span class="shrink-0 rounded-[4px] border border-hairline bg-subtle px-1.5 py-px text-[10.5px] text-muted">不可管理</span> : null}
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
