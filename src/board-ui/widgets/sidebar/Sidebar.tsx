import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../../shared/ui/Icon.js";
import { Dot } from "../../shared/ui/Dot.js";
import { baseName } from "../../shared/lib/path.js";
import { connectionBadgeInfo, type BoardLifecycle, type ConnectionBadgeTone } from "../../shared/lib/lifecycle.js";
import type { BoardView } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { BoardWorkspaceEntry } from "../../../board/shared/catalog.js";
import { WorkspaceRegistryActions } from "../../features/workspace-catalog/WorkspaceRegistryActions.js";
import { SessionPopover } from "./SessionPopover.js";

export interface SidebarCounts {
  inbox: number;
  failed: number;
  archived: number;
  filtered: number;
  artifacts: number;
  terminals: number;
}

const CONN_BADGE_BASE = "ml-auto inline-flex h-[22px] min-w-[22px] shrink-0 items-center justify-center gap-1.5 rounded-pill border px-2 font-mono text-[11px] leading-none font-[650] tracking-normal tabular-nums transition-[background-color,color,border-color] duration-[160ms] ease-out";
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
const ACC_HEAD = "flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-[7px] border-0 bg-transparent px-1.5 py-[5px] text-left text-[12.5px] font-medium text-ink-secondary transition-colors duration-[120ms] ease-out hover:bg-inset hover:text-ink";
const ACC_SUB = "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[7px] border-0 bg-transparent px-2.5 py-1.5 text-left text-[12.5px] transition-colors duration-[120ms] ease-out";
const ACC_BODY = "ml-3.5 mt-0.5 flex flex-col gap-px border-l border-hairline pl-1.5";

const INBOX_ITEMS: Array<{ key: "inbox" | "failed" | "archived" | "all"; label: string; count: keyof SidebarCounts; danger?: boolean }> = [
  { key: "inbox", label: "待处理", count: "inbox" },
  { key: "failed", label: "投递异常", count: "failed", danger: true },
  { key: "archived", label: "已归档", count: "archived" },
  { key: "all", label: "全部", count: "filtered" },
];

export function Sidebar({
  compact = false,
  lifecycle,
  clockNow,
  view,
  sseConnected,
  counts,
  selectedWorkspace,
  workspaces,
  hostHome,
  defaultWorkspace,
  defaultWorkspaceError = null,
  workspaceEntries = [],
  terminals,
  onSelectView,
  onSelectWorkspace,
  onSetDefaultWorkspace,
  onAddWorkspace,
  onRemoveWorkspace,
  onOpenSessionTerminal,
}: {
  compact?: boolean;
  lifecycle: BoardLifecycle;
  clockNow: number;
  view: BoardView;
  sseConnected: boolean;
  counts: SidebarCounts;
  selectedWorkspace: string;
  workspaces: string[];
  hostHome: string | null;
  defaultWorkspace: string | null;
  defaultWorkspaceError?: string | null;
  workspaceEntries?: readonly BoardWorkspaceEntry[];
  terminals: TerminalView[];
  onSelectView: (view: BoardView) => void;
  onSelectWorkspace: (workspace: string) => void;
  onSetDefaultWorkspace: (workspace: string) => void;
  onAddWorkspace: (home: string, options?: { setDefault?: boolean }) => Promise<void>;
  onRemoveWorkspace: (workspace: string) => void;
  onOpenSessionTerminal: (hcTerminal: string) => void;
}) {
  const badge = connectionBadgeInfo(lifecycle, clockNow);
  const navClass = (active: boolean) => `${NAV_BTN_BASE} ${active ? NAV_BTN_ACTIVE : NAV_BTN_IDLE}`;
  const subClass = (active: boolean) => `${ACC_SUB} ${active ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(17,22,31,0.05),0_0_0_1px_var(--color-hairline)]" : NAV_BTN_IDLE}`;
  const [menuOpen, setMenuOpen] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const [inboxOpen, setInboxOpen] = useState(true);
  const [workspacesOpen, setWorkspacesOpen] = useState(true);
  const [addingWorkspace, setAddingWorkspace] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverOpenRef = useRef(false);
  const popoverWrapRef = useRef<HTMLDivElement | null>(null);
  const setPopoverVisibility = (next: boolean) => {
    popoverOpenRef.current = next;
    setPopoverOpen(next);
  };

  useEffect(() => {
    if (!compact) setMenuOpen(false);
    if (!compact || !menuOpen) return;
    const dismissOutside = (event: PointerEvent) => {
      if (!sidebarRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const dismissEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", dismissOutside);
    window.addEventListener("keydown", dismissEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      window.removeEventListener("keydown", dismissEscape);
    };
  }, [compact, menuOpen]);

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
    <aside ref={sidebarRef} class="relative flex min-h-0 flex-col border-r border-hairline bg-subtle max-[820px]:min-w-0 max-[820px]:border-r-0 max-[820px]:border-b max-[820px]:border-hairline" aria-label="导航与工作区">
      <div class="flex h-[52px] shrink-0 items-center gap-[7px] border-b border-hairline pr-4 pl-5 max-[1180px]:gap-[5px] max-[1180px]:pr-2.5 max-[1180px]:pl-[14px]">
        {compact ? (
          <button
            type="button"
            class="hidden h-8 w-8 cursor-pointer items-center justify-center rounded-sm border-0 bg-transparent text-ink hover:bg-inset max-[820px]:inline-flex"
            aria-label="切换导航"
            aria-expanded={menuOpen}
            aria-controls="board-navigation"
            onClick={() => setMenuOpen(open => !open)}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M1 3h14M1 8h14M1 13h14" />
            </svg>
          </button>
        ) : null}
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
            class={`${CONN_BADGE_BASE} ${CONN_TONES[badge.tone]} ${!sseConnected ? "border-attention-border bg-attention-soft text-attention" : ""} cursor-pointer`}
            data-tone={badge.tone}
            title={badge.title}
            aria-label={badge.title}
            aria-haspopup="dialog"
            aria-expanded={popoverOpen}
            aria-controls="board-sessions-popover"
            data-active-sessions={lifecycle.activeSessions}
            onClick={() => setPopoverVisibility(!popoverOpenRef.current)}
          >
            <span
              class="inline-flex items-center gap-1"
              data-sse-status={sseConnected ? "connected" : "disconnected"}
              role="status"
              aria-label={sseConnected ? "SSE 实时连接正常" : "SSE 断线，正在重连"}
              title={sseConnected ? "SSE 实时连接正常" : "SSE 断线，正在重连"}
            >
              <Dot tone={sseConnected ? "ok pulse" : "attention"} />
              {!sseConnected ? <span class="font-sans text-[10.5px] font-medium">重连中</span> : null}
            </span>
            {sseConnected ? <span>{badge.text}</span> : null}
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
      <div
        id="board-navigation"
        class={`flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2.5 pt-3 pb-16 max-[820px]:gap-2 max-[820px]:px-3 max-[820px]:pt-2.5 max-[820px]:pb-[14px] ${compact
          ? menuOpen
            ? "max-[820px]:absolute max-[820px]:top-full max-[820px]:z-30 max-[820px]:max-h-[calc(100dvh-54px)] max-[820px]:w-[220px] max-[820px]:rounded-br-xl max-[820px]:bg-subtle max-[820px]:shadow-float"
            : "max-[820px]:hidden"
          : ""}`}
      >
        <nav class="flex flex-col gap-0.5" aria-label="视图切换">
          <button type="button" data-nav-label="任务" class={navClass(view === "tasks")} onClick={() => onSelectView("tasks")}>
            <span class={NAV_LEFT}><Icon name="layers" size={14} /><span>任务</span></span>
          </button>

          <div class="flex items-center">
            <button
              type="button"
              class={ACC_HEAD}
              data-accordion="inbox"
              aria-expanded={inboxOpen}
              onClick={() => setInboxOpen(open => !open)}
            >
              <span class={NAV_LEFT}>
                <Icon name="chevronDown" size={12} class={`text-muted transition-transform duration-[140ms] ease-out ${inboxOpen ? "rotate-0" : "-rotate-90"}`} />
                <span>收件箱</span>
              </span>
              {counts.inbox ? <span class={`${NAV_COUNT} font-semibold text-attention`}>{counts.inbox}</span> : null}
            </button>
          </div>
          {inboxOpen ? (
            <div class={ACC_BODY}>
              {INBOX_ITEMS.map(item => (
                <button
                  key={item.key}
                  type="button"
                  data-nav-label={item.label}
                  class={subClass(view === item.key)}
                  onClick={() => onSelectView(item.key)}
                >
                  <span>{item.label}</span>
                  {counts[item.count] ? (
                    <span class={`${NAV_COUNT} ${item.danger ? NAV_COUNT_DANGER : NAV_COUNT_IDLE}`}>{counts[item.count]}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}

          <div class="my-1 h-px bg-hairline" />

          <button type="button" data-nav-label="制品" class={navClass(view === "artifacts")} onClick={() => onSelectView("artifacts")}>
            <span class={NAV_LEFT}><Icon name="artifact" size={14} /><span>制品</span></span>
            {counts.artifacts ? <span class={`${NAV_COUNT} ${NAV_COUNT_IDLE}`}>{counts.artifacts}</span> : null}
          </button>
          <button type="button" data-nav-label="终端" class={navClass(view === "terminals")} onClick={() => onSelectView("terminals")}>
            <span class={NAV_LEFT}><Icon name="terminal" size={14} /><span>终端</span></span>
            {counts.terminals ? <span class={`${NAV_COUNT} ${NAV_COUNT_IDLE}`}>{counts.terminals}</span> : null}
          </button>

          <div class="my-1 h-px bg-hairline" />

          <div class="flex items-center gap-1">
            <button
              type="button"
              class={ACC_HEAD}
              data-accordion="workspaces"
              aria-expanded={workspacesOpen}
              onClick={() => setWorkspacesOpen(open => !open)}
            >
              <span class={NAV_LEFT}>
                <Icon name="chevronDown" size={12} class={`text-muted transition-transform duration-[140ms] ease-out ${workspacesOpen ? "rotate-0" : "-rotate-90"}`} />
                <span>工作区</span>
              </span>
            </button>
            <button
              type="button"
              class="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border-0 bg-transparent text-[13px] text-muted hover:bg-inset hover:text-ink"
              data-workspace-add="true"
              aria-expanded={addingWorkspace}
              aria-label="添加工作区"
              title="添加工作区"
              onClick={() => setAddingWorkspace(open => !open)}
            >
              ＋
            </button>
          </div>
          {workspacesOpen ? (
            <div class={ACC_BODY}>
              {workspaces.map(workspace => {
                const isDefault = workspace === defaultWorkspace;
                const active = view === "workspace" && selectedWorkspace === workspace;
                const entry = workspaceEntries.find(item => item.path === workspace);
                const invalid = entry ? !entry.valid : false;
                return (
                  <div key={workspace} class="group relative flex items-center">
                    <button
                      type="button"
                      data-workspace-nav={workspace}
                      title={invalid ? `${workspace}（目录不存在或不可用）` : workspace}
                      class={`${subClass(active)} pr-[68px]`}
                      onClick={() => onSelectWorkspace(workspace)}
                    >
                      <span class="flex min-w-0 items-center gap-1.5">
                        <span class={`overflow-hidden text-ellipsis whitespace-nowrap ${invalid ? "line-through decoration-danger/70" : ""}`}>{baseName(workspace)}</span>
                        {isDefault ? <span class="shrink-0 rounded-[4px] border border-hairline bg-canvas px-[5px] text-[10px] leading-[1.5] text-muted">默认</span> : null}
                        {invalid ? <span class="shrink-0 text-[10px] text-danger">失效</span> : null}
                      </span>
                    </button>
                    <div class="absolute right-1.5 flex items-center gap-1 opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100 group-focus-within:opacity-100">
                      {!isDefault ? (
                        <button
                          type="button"
                          data-workspace-action="default"
                          class="cursor-pointer rounded-[5px] border border-hairline bg-surface px-1.5 py-px text-[10.5px] text-ink-secondary hover:border-line-strong hover:text-ink"
                          title={`设为默认工作区 ${baseName(workspace)}`}
                          onClick={event => { event.stopPropagation(); onSetDefaultWorkspace(workspace); }}
                        >
                          设默认
                        </button>
                      ) : null}
                      {workspace !== hostHome ? (
                        <button
                          type="button"
                          data-workspace-action="remove"
                          class="cursor-pointer rounded-[5px] border border-hairline bg-surface px-1.5 py-px text-[10.5px] text-ink-secondary hover:border-danger-border hover:bg-danger-soft hover:text-danger"
                          title={`移除工作区 ${baseName(workspace)}`}
                          onClick={event => { event.stopPropagation(); onRemoveWorkspace(workspace); }}
                        >
                          移除
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
          {defaultWorkspaceError ? (
            <p role="status" class="px-2.5 pt-1 text-[10.5px] leading-snug text-danger">{defaultWorkspaceError}</p>
          ) : null}
        </nav>
      </div>
      {addingWorkspace ? (
        <WorkspaceRegistryActions
          onAdd={async (home, setDefault) => {
            await onAddWorkspace(home, { setDefault });
            setAddingWorkspace(false);
          }}
          onCancel={() => setAddingWorkspace(false)}
        />
      ) : null}
    </aside>
  );
}
