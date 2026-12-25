// Shared Tailwind v4 utility class literals. Every class stays a complete static string so the
// Tailwind oxide scanner discovers it without runtime prefix assembly.
export const BTN_BASE = "inline-flex items-center justify-center gap-1.5 rounded-sm border px-3 py-[7px] text-[13px] font-medium leading-[1.25] whitespace-nowrap transition-[background-color,border-color,color,box-shadow] duration-[140ms] ease-out enabled:active:translate-y-[0.5px] disabled:cursor-not-allowed disabled:opacity-[0.42]";
export const BTN_SM = "px-2.5 py-[5px] text-[12.5px]";
export const BTN_DEFAULT = "border-control bg-surface text-ink shadow-[0_1px_1.5px_rgba(17,22,31,0.03)] enabled:hover:border-line-strong enabled:hover:bg-hover";
export const BTN_PRIMARY = "border-accent bg-accent text-accent-ink shadow-[0_1px_2px_rgba(29,78,216,0.22)] enabled:hover:border-accent-hover enabled:hover:bg-accent-hover";
export const BTN_GHOST = "border-transparent bg-transparent text-ink-secondary shadow-none enabled:hover:border-transparent enabled:hover:bg-subtle enabled:hover:text-ink";
export const BTN_DANGER_SUBTLE = "border-transparent bg-transparent text-ink-secondary shadow-none enabled:hover:border-danger-border enabled:hover:bg-danger-soft enabled:hover:text-danger";
export const BTN_DANGER = "border-danger-border bg-danger-soft text-danger enabled:hover:border-danger";

export const CHIP_BASE = "inline-flex items-center gap-1 whitespace-nowrap rounded-[5px] border border-hairline bg-subtle px-[7px] py-[2px] text-[11.5px] text-ink-secondary";
export const BADGE_BASE = "inline-flex items-center gap-[5px] whitespace-nowrap rounded-pill border border-transparent px-2 py-[2px] text-[11.5px] font-medium leading-[1.4]";
export const BADGE_TONES: Record<string, string> = {
  neutral: "border-hairline bg-subtle text-ink-secondary",
  working: "bg-working-soft text-working",
  attention: "bg-attention-soft text-attention",
  warn: "bg-attention-soft text-attention",
  ok: "bg-ok-soft text-ok",
  danger: "bg-danger-soft text-danger",
};

export const EMPTY_STATE = "rounded-md border border-dashed border-line-strong px-[18px] py-7 text-center text-[13px] text-muted";
export const EMPTY_STATE_COMPACT = "rounded-md border border-dashed border-line-strong px-2.5 py-4 text-center text-[12px] text-muted";

export const FIELD_CONTROL_BASE = "w-full rounded-lg px-3 py-[9px] text-[13.5px] leading-[1.48] shadow-[0_1px_2px_rgba(17,22,31,0.025)] transition-[border-color,box-shadow,background-color] duration-150 ease-out placeholder:text-muted/75 hover:border-line-strong focus:border-focus focus:shadow-[0_0_0_3px_var(--color-focus-ring)] focus:outline-none";
export const FIELD_CONTROL = "border border-control bg-surface text-ink";
export const FIELD_CONTROL_ERROR = "border border-danger bg-[color-mix(in_srgb,var(--color-danger-soft)_35%,var(--color-surface))] focus:shadow-[0_0_0_3px_rgba(185,28,28,0.14)]";

export const SEG_CONTROL = "inline-flex items-center gap-[2px] rounded-sm border border-hairline bg-subtle p-[2px]";
export const SEG_BTN = "cursor-pointer rounded-[4px] px-[9px] py-1 text-[12px] font-medium whitespace-nowrap transition-[background-color,color] duration-[140ms] ease-out hover:text-ink";
export const SEG_BTN_ACTIVE = "bg-surface text-ink shadow-card";
export const SEG_BTN_IDLE = "bg-transparent text-ink-secondary";

export const TOGGLE_TRACK = "absolute inset-0 rounded-pill bg-line-strong transition-[background-color] duration-[160ms] ease-out after:absolute after:top-[2px] after:left-[2px] after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-[0_1px_2.5px_rgba(15,23,42,0.24)] after:transition-transform after:duration-[160ms] after:ease-out peer-checked:bg-accent peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus";

export const CARD_META = "flex items-center justify-between gap-2 text-[12px] text-muted";
export const TRUNCATE = "overflow-hidden text-ellipsis whitespace-nowrap";
