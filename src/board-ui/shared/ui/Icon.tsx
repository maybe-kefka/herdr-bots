import type { ComponentChildren } from "preact";

const ICONS: Record<string, ComponentChildren> = {
  terminal: <><rect x="1.75" y="2.5" width="12.5" height="11" rx="2" /><path d="M4.75 6.25L7 8.25 4.75 10.25" /><path d="M8.5 10.25h2.75" /></>,
  inbox: <><path d="M2.25 9.5l1.5-6h8.5l1.5 6v3.25a1 1 0 0 1-1 1h-9.5a1 1 0 0 1-1-1V9.5z" /><path d="M2.25 9.5h3.25l1 1.75h3l1-1.75h3.25" /></>,
  kanban: <><rect x="2" y="2.5" width="3.2" height="10.5" rx="0.8" /><rect x="6.4" y="2.5" width="3.2" height="7" rx="0.8" /><rect x="10.8" y="2.5" width="3.2" height="9" rx="0.8" /></>,
  layers: <><path d="M8 2.25L14 5.5 8 8.75 2 5.5 8 2.25z" /><path d="M2 8.25L8 11.5 14 8.25" /><path d="M2 10.75L8 14 14 10.75" /></>,
  artifact: <><path d="M8 2.25l5.25 2.75v6L8 13.75 2.75 11V5L8 2.25z" /><path d="M2.75 5L8 7.75 13.25 5" /><path d="M8 7.75v6" /></>,
  chevronLeft: <path d="M10 4L6 8l4 4" />,
  chevronRight: <path d="M6 4l4 4-4 4" />,
  image: <><rect x="1.5" y="2" width="13" height="12" rx="2" /><circle cx="5.25" cy="5.75" r="1.25" /><path d="M2 12l3.5-3.5L8 11l3.5-4 3 3" /></>,
  paperclip: <path d="M13.5 7l-6.2 6.2a3.6 3.6 0 0 1-5.1-5.1l6-6a2.5 2.5 0 0 1 3.55 3.55L5.7 11.7a1.35 1.35 0 0 1-1.9-1.9L9 4.6" />,
  file: <><path d="M4 2h5.25L12.5 5.25V13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" /><path d="M9 2v3.5h3.5" /><path d="M5.5 8.5h5M5.5 11h3.5" /></>,
  copy: <><rect x="5.5" y="5.5" width="8" height="8" rx="1.4" /><path d="M3.5 10.5H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h6.5a1 1 0 0 1 1 1v.5" /></>,
  refresh: <><path d="M13.25 8a5.25 5.25 0 1 1-1.35-3.5" /><path d="M13.25 2.75v2.75H10.5" /></>,
  stop: <><circle cx="8" cy="8" r="5.75" /><rect x="5.75" y="5.75" width="4.5" height="4.5" rx="0.6" fill="currentColor" stroke="none" /></>,
  pause: <><rect x="4" y="2.75" width="2.75" height="10.5" rx="0.9" /><rect x="9.25" y="2.75" width="2.75" height="10.5" rx="0.9" /></>,
  trash: <><path d="M2.75 4.25h10.5" /><path d="M6 4.25V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.25" /><path d="M4.25 4.25l.6 8.5a1 1 0 0 0 1 .95h4.3a1 1 0 0 0 1-.95l.6-8.5" /></>,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  send: <><path d="M14 2.5L7.5 9" /><path d="M14 2.5l-4.25 11-2.25-4.5L3 6.75 14 2.5z" /></>,
  forward: <><path d="M9.5 3.5L13.5 7.5 9.5 11.5" /><path d="M2.5 12.5v-1a4 4 0 0 1 4-4h7" /></>,
  alert: <><path d="M8 2.25L14 13H2L8 2.25z" /><path d="M8 6.5v3" /><circle cx="8" cy="11.2" r="0.6" fill="currentColor" stroke="none" /></>,
  check: <path d="M3.25 8.5l3 3 6.5-6.75" />,
  checkCircle: <><circle cx="8" cy="8" r="5.75" /><path d="M5.5 8.25l1.75 1.75 3.5-3.75" /></>,
  arrowUpRight: <><path d="M5 11L11 5" /><path d="M6 5h5v5" /></>,
  zoomIn: <><circle cx="7.25" cy="7.25" r="4.5" /><path d="M10.75 10.75L14 14" /><path d="M7.25 5.25v4M5.25 7.25h4" /></>,
  zoomOut: <><circle cx="7.25" cy="7.25" r="4.5" /><path d="M10.75 10.75L14 14" /><path d="M5.25 7.25h4" /></>,
  maximize: <><path d="M2.75 6V2.75H6M10 2.75h3.25V6M13.25 10v3.25H10M6 13.25H2.75V10" /></>,
  chevronDown: <path d="M4 6l4 4 4-4" />,
  branch: <><circle cx="4.5" cy="3.75" r="1.5" /><circle cx="4.5" cy="12.25" r="1.5" /><circle cx="11.5" cy="6" r="1.5" /><path d="M4.5 5.25v5.5" /><path d="M11.5 7.5c0 2.25-2 3.25-7 3.25" /></>,
  folder: <><path d="M2 4.5a1 1 0 0 1 1-1h3l1.4 1.5H13a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4.5z" /></>,
  link: <><path d="M6.5 9.5l3-3" /><path d="M8.5 4.75l1.25-1.25a2.5 2.5 0 0 1 3.5 3.5L12 8.25" /><path d="M7.5 11.25L6.25 12.5a2.5 2.5 0 0 1-3.5-3.5L4 7.75" /></>,
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 14, class: extra }: { name: IconName; size?: number; class?: string }) {
  return (
    <svg
      class={`inline-block shrink-0 align-[-2px]${extra ? ` ${extra}` : ""}`}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}
