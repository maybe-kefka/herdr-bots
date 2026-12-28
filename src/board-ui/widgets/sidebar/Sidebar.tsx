import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../../shared/ui/Icon.js";
import { Dot } from "../../shared/ui/Dot.js";
import { baseName } from "../../shared/lib/path.js";
import { connectionBadgeInfo, type BoardLifecycle, type ConnectionBadgeTone } from "../../shared/lib/lifecycle.js";
import type { BoardView, InboxView } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { BoardWorkspaceEntry, BoardWorkspacesPayload } from "../../../board/shared/catalog.js";
import { WorkspaceRegistryActions } from "../../features/workspace-catalog/WorkspaceRegistryActions.js";
import { SessionPopover } from "./SessionPopover.js";

export interface SidebarCounts {
  inbox: number;
  failed: number;
  archived: number;
  filtered: number;
  artifacts: number;
}

const CONN_BADGE_BASE = "ml-auto inline-flex h-[19px] min-w-[19px] shrink-0 items-center justify-center rounded-pill border px-[5px] font-mono text-[10px] leading-none font-[650] tracking-normal tabular-nums transition-[background-color,color,border-color] duration-[160ms] ease-out";
const CONN_TONES: Record<ConnectionBadgeTone, string> = {
  active: "border-line-strong bg-inset text-ink",
  countdown: "border-line-strong bg-subtle text-ink-secondary",
  muted: "border-hairline bg-inset text-muted",
};
const NAV_BTN_BASE = "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[7px] border-0 px-2.5 py-[7px] text-left text-[13px] transition-colors duration-[120ms] ease-out";
const NAV_BTN_IDLE = "bg-transparent font-medium text-ink-secondary hover:bg-inset hover:text-ink";
const NAV_BTN_ACTIVE = "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(17,22,31,0.05),0_0_0_1px_var(--color-hairline)]";
const NAV_LEFT = "inline-flex min-w-0 items-center gap-[9px]";
const NAV_COUNT = "font-mono text-[11.5px]";
const NAV_COUNT_IDLE = "text-muted";
const NAV_COUNT_DANGER = "font-semibold text-danger";

export function Sidebar({
  lifecycle,
  clockNow,
  view,
  counts,
  selectedWorkspace,
  workspaces,
  hostHome,
  defaultWorkspace,
  defaultWorkspaceError,
  workspaceEntries,
  attentionTerms,
  terminals,
  onSelectView,
  onSelectWorkspace,
  onWorkspaceSnapshot,
  onToast,
  onOpenTerminal,
  onOpenSessionTerminal,
}: {
  lifecycle: BoardLifecycle;
  clockNow: number;
  view: BoardView;
  counts: SidebarCounts;
  selectedWorkspace: string;
  workspaces: string[];
  hostHome: string | null;
  defaultWorkspace: string | null;
  defaultWorkspaceError?: string | null;
  workspaceEntries: readonly BoardWorkspaceEntry[];
  attentionTerms: TerminalView[];
  terminals: TerminalView[];
  onSelectView: (view: BoardView) => void;
  onSelectWorkspace: (workspace: string) => void;
  onWorkspaceSnapshot: (payload: BoardWorkspacesPayload) => void;
  onToast?: (message: string, kind?: "ok" | "error") => void;
  onOpenTerminal: (address: string) => void;
  onOpenSessionTerminal: (hcTerminal: string) => void;
}) {
  const badge = connectionBadgeInfo(lifecycle, clockNow);
  const navClass = (active: boolean) => `${NAV_BTN_BASE} ${active ? NAV_BTN_ACTIVE : NAV_BTN_IDLE}`;
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverOpenRef = useRef(false);
  const popoverWrapRef = useRef<HTMLDivElement | null>(null);
  const setPopoverVisibility = (next: boolean) => {
    popoverOpenRef.current = next;
    setPopoverOpen(next);
  };

  // Register global dismissal listeners once on mount and track state synchronously via a ref so
  // an immediate Esc/outside click right after opening never races effect attachment.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!popoverOpenRef.current) return;
      const target = event.target as Node | null;
      if (target && popoverWrapRef.current?.contains(target)) return;
      popoverOpenRef.current = false;
      setPopoverOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!popoverOpenRef.current || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      popoverOpenRef.current = false;
      setPopoverOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);
  return (
    <aside class="flex min-h-0 flex-col border-r border-hairline bg-subtle max-[820px]:min-w-0 max-[820px]:border-r-0 max-[820px]:border-b max-[820px]:border-hairline" aria-label="导航与工作区">
      <div class="flex h-[52px] shrink-0 items-center gap-[7px] border-b border-hairline pr-4 pl-5 max-[1180px]:gap-[5px] max-[1180px]:pr-2.5 max-[1180px]:pl-[14px]">
        <svg class="block shrink-0" width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
          <rect width="22" height="22" rx="6" fill="#1e293b" />
          <rect x="5" y="6" width="3" height="10" rx="1" fill="#ffffff" fill-opacity="0.94" />
          <rect x="9.5" y="6" width="3" height="6.5" rx="1" fill="#ffffff" fill-opacity="0.74" />
          <rect x="14" y="6" width="3" height="8.5" rx="1" fill="#ffffff" fill-opacity="0.54" />
        </svg>
        <span class="text-[14px] leading-none font-bold tracking-[-0.02em] whitespace-nowrap text-ink">herdr-bots</span>
        <span class="rounded-[5px] border border-hairline bg-surface px-1.5 py-[3px] font-mono text-[10.5px] leading-none whitespace-nowrap text-muted">board</span>
        <div class="relative ml-auto" ref={popoverWrapRef}>
          <span class="sr-only" role="status" aria-live="polite">{badge.text}</span>
          <button
            type="button"
            class={`${CONN_BADGE_BASE} ${CONN_TONES[badge.tone]} cursor-pointer`}
            data-tone={badge.tone}
            title={badge.title}
            aria-label={badge.title}
            aria-haspopup="dialog"
            aria-expanded={popoverOpen}
            aria-controls="board-sessions-popover"
            data-active-sessions={lifecycle.activeSessions}
            onClick={() => setPopoverVisibility(!popoverOpenRef.current)}
          >
            {badge.text}
          </button>
          {popoverOpen ? (
            <SessionPopover
              id="board-sessions-popover"
              lifecycle={lifecycle}
              clockNow={clockNow}
              terminals={terminals}
              onClose={() => setPopoverVisibility(false)}
              onOpenSessionTerminal={onOpenSessionTerminal}
            />
          ) : null}
        </div>
      </div>
      <div class="flex min-h-0 flex-1 flex-col gap-[22px] overflow-y-auto px-2.5 pt-[14px] pb-16 max-[820px]:gap-3 max-[820px]:px-3 max-[820px]:pt-2.5 max-[820px]:pb-[14px]">
        <nav class="flex flex-col gap-[2px]" aria-label="视图切换">
          <button type="button" class={navClass(view === "inbox")} onClick={() => onSelectView("inbox")}>
            <span class={NAV_LEFT}><Icon name="inbox" size={14} /><span>待处理</span></span>
            {counts.inbox ? <span class={`${NAV_COUNT} ${NAV_COUNT_IDLE}`}>{counts.inbox}</span> : null}
          </button>
          <button type="button" class={navClass(view === "failed")} onClick={() => onSelectView("failed")}>
            <span class={NAV_LEFT}><Icon name="alert" size={14} /><span>投递异常</span></span>
            {counts.failed ? <span class={`${NAV_COUNT} ${NAV_COUNT_DANGER}`}>{counts.failed}</span> : null}
          </button>
          <button type="button" class={navClass(view === "archived")} onClick={() => onSelectView("archived")}>
            <span class={NAV_LEFT}><Icon name="checkCircle" size={14} /><span>已归档</span></span>
            {counts.archived ? <span class={`${NAV_COUNT} ${NAV_COUNT_IDLE}`}>{counts.archived}</span> : null}
          </button>
          <button type="button" class={navClass(view === "all")} onClick={() => onSelectView("all")}>
            <span class={NAV_LEFT}><Icon name="layers" size={14} /><span>全部</span></span>
            <span class={`${NAV_COUNT} ${NAV_COUNT_IDLE}`}>{counts.filtered}</span>
          </button>
          <button type="button" class={navClass(view === "artifacts")} onClick={() => onSelectView("artifacts")}>
            <span class={NAV_LEFT}><Icon name="artifact" size={14} /><span>制品</span></span>
            {counts.artifacts ? <span class={`${NAV_COUNT} ${NAV_COUNT_IDLE}`}>{counts.artifacts}</span> : null}
          </button>
          <button type="button" class={navClass(view === "files")} onClick={() => onSelectView("files")}>
            <span class={NAV_LEFT}><Icon name="folder" size={14} /><span>文件</span></span>
          </button>
        </nav>
        <div class="flex flex-col gap-1">
          <div class="px-2.5 pb-1 text-[11.5px] font-[550] text-muted">工作区</div>
          <div class="flex flex-col gap-[2px]">
            <button
              type="button"
              class={navClass(selectedWorkspace === "all")}
              onClick={() => onSelectWorkspace("all")}
            >
              <span class={NAV_LEFT}><span>全部</span></span>
            </button>
            {workspaces.map(workspace => {
              const entry = workspaceEntries.find(item => item.path === workspace);
              const invalid = entry ? !entry.valid : false;
              return (
                <button
                  type="button"
                  key={workspace}
                  class={navClass(selectedWorkspace === workspace)}
                  title={invalid ? `${workspace}（目录不存在或不可用）` : workspace}
                  onClick={() => onSelectWorkspace(workspace)}
                >
                  <span class={NAV_LEFT}>
                    <span class={invalid ? "line-through decoration-danger/70" : undefined}>{baseName(workspace)}</span>
                  </span>
                  {workspace === defaultWorkspace
                    ? <span class="text-[10.5px] font-[550] text-ink-secondary">默认</span>
                    : invalid
                      ? <span class="text-[10.5px] text-danger">失效</span>
                      : workspace === hostHome ? <span class="text-[11px] text-muted">主</span> : null}
                </button>
              );
            })}
          </div>
          {defaultWorkspaceError ? (
            <p role="status" class="px-2.5 pt-1 text-[10.5px] leading-snug text-danger">{defaultWorkspaceError}</p>
          ) : null}
          <WorkspaceRegistryActions
            selectedWorkspace={selectedWorkspace}
            hostHome={hostHome}
            defaultWorkspace={defaultWorkspace}
            workspaces={workspaces}
            entries={workspaceEntries}
            onSnapshot={onWorkspaceSnapshot}
            onToast={onToast}
          />
        </div>
        {attentionTerms.length ? (
          <div class="flex flex-col gap-1">
            <div class="px-2.5 pb-1 text-[11.5px] font-[550] text-muted">阻塞终端</div>
            <div class="flex flex-col gap-[2px]">
              {attentionTerms.map(terminal => (
                <button
                  type="button"
                  key={terminal.address}
                  class="group flex w-full cursor-pointer items-center gap-2 rounded-[7px] border-0 bg-transparent px-2.5 py-1.5 text-left transition-colors duration-[120ms] ease-out hover:bg-inset"
                  title={`点击检视终端 ${terminal.address}`}
                  onClick={() => onOpenTerminal(terminal.address)}
                >
                  <Dot tone="attention" />
                  <span class="flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[12.5px] text-ink-secondary group-hover:text-ink">{terminal.name || terminal.address}</span>
                  <span class="shrink-0 font-mono text-[11px] tabular-nums text-muted">{terminal.address}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
