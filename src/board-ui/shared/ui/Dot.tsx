const DOT_BASE = "inline-block h-[7px] w-[7px] shrink-0 rounded-full";
const DOT_TONES = {
  working: "bg-working",
  attention: "bg-attention",
  warn: "bg-attention",
  needs_attention: "bg-attention",
  idle: "bg-idle",
  finished: "bg-ok",
  ok: "bg-ok",
  "ok pulse": "bg-ok animate-live-pulse",
  danger: "bg-danger",
  "working pulse": "bg-working animate-live-pulse",
  "danger pulse": "bg-danger animate-live-pulse",
} as const;

export type DotTone = keyof typeof DOT_TONES;

export function Dot({ tone, class: extra }: { tone: DotTone; class?: string }) {
  const toneClass = DOT_TONES[tone];
  return <span class={extra ? `${DOT_BASE} ${toneClass} ${extra}` : `${DOT_BASE} ${toneClass}`} aria-hidden="true" />;
}
