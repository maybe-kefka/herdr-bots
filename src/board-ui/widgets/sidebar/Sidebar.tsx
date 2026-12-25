import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { connectionBadgeInfo, type BoardLifecycle } from "../../shared/lib/lifecycle.js";
import type { InboxView } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";

export interface SidebarCounts {
  inbox: number;
  failed: number;
  archived: number;
  filtered: number;
}

export function Sidebar({
  lifecycle,
  clockNow,
  view,
  counts,
  selectedWorkspace,
  workspaces,
  hostHome,
  attentionTerms,
  onSelectView,
  onSelectWorkspace,
  onOpenTerminal,
}: {
  lifecycle: BoardLifecycle;
  clockNow: number;
  view: InboxView | "kanban";
  counts: SidebarCounts;
  selectedWorkspace: string;
  workspaces: string[];
  hostHome: string | null;
  attentionTerms: TerminalView[];
  onSelectView: (view: InboxView) => void;
  onSelectWorkspace: (workspace: string) => void;
  onOpenTerminal: (address: string) => void;
}) {
  const badge = connectionBadgeInfo(lifecycle, clockNow);
  return (
    <aside class="c-sidebar" aria-label="导航与工作区">
      <div class="c-side-brand">
        <svg class="c-brand-mark" width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
          <rect width="22" height="22" rx="6" fill="#1e293b" />
          <rect x="5" y="6" width="3" height="10" rx="1" fill="#ffffff" fill-opacity="0.94" />
          <rect x="9.5" y="6" width="3" height="6.5" rx="1" fill="#ffffff" fill-opacity="0.74" />
          <rect x="14" y="6" width="3" height="8.5" rx="1" fill="#ffffff" fill-opacity="0.54" />
        </svg>
        <span class="c-brand-title">herdr-bots</span>
        <span class="c-brand-sub">board</span>
        <span
          class={`c-conn-badge is-${badge.tone}`}
          role="status"
          title={badge.title}
          aria-label={badge.title}
          data-active-sessions={lifecycle.activeSessions}
        >
          {badge.text}
        </span>
      </div>
      <div class="c-side-scroll">
        <nav class="c-nav-list" aria-label="视图切换">
          <button type="button" class={`c-nav-btn${view === "inbox" ? " active" : ""}`} onClick={() => onSelectView("inbox")}>
            <span class="c-nav-left"><Icon name="inbox" size={14} /><span>待处理</span></span>
            {counts.inbox ? <span class="c-nav-count">{counts.inbox}</span> : null}
          </button>
          <button type="button" class={`c-nav-btn${view === "failed" ? " active" : ""}`} onClick={() => onSelectView("failed")}>
            <span class="c-nav-left"><Icon name="alert" size={14} /><span>投递异常</span></span>
            {counts.failed ? <span class="c-nav-count is-danger">{counts.failed}</span> : null}
          </button>
          <button type="button" class={`c-nav-btn${view === "archived" ? " active" : ""}`} onClick={() => onSelectView("archived")}>
            <span class="c-nav-left"><Icon name="checkCircle" size={14} /><span>已归档</span></span>
            {counts.archived ? <span class="c-nav-count">{counts.archived}</span> : null}
          </button>
          <button type="button" class={`c-nav-btn${view === "all" ? " active" : ""}`} onClick={() => onSelectView("all")}>
            <span class="c-nav-left"><Icon name="layers" size={14} /><span>全部</span></span>
            <span class="c-nav-count">{counts.filtered}</span>
          </button>
        </nav>
        <div class="c-side-section">
          <div class="c-side-group-label">工作区</div>
          <div class="c-nav-list">
            <button
              type="button"
              class={`c-nav-btn c-ws-btn${selectedWorkspace === "all" ? " active" : ""}`}
              onClick={() => onSelectWorkspace("all")}
            >
              <span class="c-nav-left"><span>全部</span></span>
            </button>
            {workspaces.map(workspace => (
              <button
                type="button"
                key={workspace}
                class={`c-nav-btn c-ws-btn${selectedWorkspace === workspace ? " active" : ""}`}
                title={workspace}
                onClick={() => onSelectWorkspace(workspace)}
              >
                <span class="c-nav-left"><span>{baseName(workspace)}</span></span>
                {workspace === hostHome ? <span class="c-ws-host">主</span> : null}
              </button>
            ))}
          </div>
        </div>
        {attentionTerms.length ? (
          <div class="c-side-section">
            <div class="c-side-group-label">阻塞终端</div>
            <div class="c-pulse-list">
              {attentionTerms.map(terminal => (
                <button
                  type="button"
                  key={terminal.address}
                  class="c-pulse-btn"
                  title={`点击检视终端 ${terminal.address}`}
                  onClick={() => onOpenTerminal(terminal.address)}
                >
                  <span class="dot warn" />
                  <span class="c-pulse-name">{terminal.name || terminal.address}</span>
                  <span class="c-pulse-addr mono">{terminal.address}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
