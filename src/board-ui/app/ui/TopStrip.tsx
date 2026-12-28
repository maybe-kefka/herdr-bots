import { staleBuildNotice } from "../../shared/lib/lifecycle.js";
import { BTN_BASE, BTN_DEFAULT, BTN_SM } from "../../shared/ui/classes.js";
import { Dot } from "../../shared/ui/Dot.js";
import { Icon } from "../../shared/ui/Icon.js";
import { WorkspaceCatalogEntry } from "../../features/workspace-catalog/WorkspaceCatalogEntry.js";
import type { WorkspaceCatalogTargetRequest } from "../../features/workspace-catalog/WorkspaceCatalogPanel.js";

const SCOPE_TRACK = "relative h-[17px] w-[30px] rounded-pill bg-line-strong transition-[background-color] duration-150 ease-out after:absolute after:top-[2px] after:left-[2px] after:h-[13px] after:w-[13px] after:rounded-full after:bg-white after:shadow-[0_1px_2px_rgba(15,23,42,0.2)] after:transition-transform after:duration-150 after:ease-out peer-checked:bg-ink-secondary peer-checked:after:translate-x-[13px] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus";

export function TopStrip({
  activeWorkspaceLabel,
  catalogHome,
  onOpenCatalogTarget,
  listHeading,
  showKanban,
  sseConnected,
  staleBuild,
  scopeAll,
  onScopeAllChange,
  onToggleKanban,
}: {
  activeWorkspaceLabel: string;
  catalogHome: string | null;
  onOpenCatalogTarget: (request: WorkspaceCatalogTargetRequest) => void;
  listHeading: string;
  showKanban: boolean;
  sseConnected: boolean;
  staleBuild: boolean;
  scopeAll: boolean;
  onScopeAllChange: (next: boolean) => void;
  onToggleKanban: () => void;
}) {
  const staleNotice = staleBuildNotice({ staleBuild });
  return (
    <header class="flex h-[52px] min-w-0 shrink-0 items-center justify-between gap-[14px] border-b border-hairline bg-surface px-[22px] max-[820px]:h-auto max-[820px]:min-h-[52px] max-[820px]:flex-wrap max-[820px]:px-[14px] max-[820px]:py-2">
      <div class="flex min-w-0 items-baseline gap-2.5">
        <span class="text-[14px] font-semibold text-ink">{activeWorkspaceLabel}</span>
        <span class="text-[12.5px] text-muted">{showKanban ? "运行终端" : listHeading}</span>
      </div>
      <div class="flex shrink-0 items-center gap-4 max-[820px]:gap-2.5">
        <WorkspaceCatalogEntry home={catalogHome} onSelectTarget={onOpenCatalogTarget} />
        {staleNotice ? (
          <span
            class="inline-flex items-center gap-1.5 rounded-pill border border-line-strong bg-subtle px-2.5 py-[2px] text-[11.5px] text-ink-secondary"
            role="status"
            data-stale-build="true"
            title={staleNotice.title}
          >
            <Dot tone="idle" />
            <span>{staleNotice.text}</span>
          </span>
        ) : null}
        <span
          class={`inline-flex items-center gap-1.5 text-[12px] text-muted${sseConnected ? "" : " font-medium"}`}
          title={sseConnected ? "SSE 实时连接正常" : "SSE 断线重连中"}
        >
          <Dot tone={sseConnected ? "ok pulse" : "idle"} />
          <span>{sseConnected ? "实时" : "重连中"}</span>
        </span>
        <label class="inline-flex cursor-pointer items-center gap-[7px] text-[12.5px] text-ink-secondary select-none" title="切换仅当前工作区或本机全部 hc 终端">
          <input
            type="checkbox"
            class="peer absolute h-px w-px opacity-0"
            checked={scopeAll}
            onChange={event => onScopeAllChange(event.currentTarget.checked)}
          />
          <span class={SCOPE_TRACK} aria-hidden="true" />
          <span>全部 hc</span>
        </label>
        <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={onToggleKanban}>
          {showKanban
            ? <><Icon name="inbox" size={13} /><span>收件箱</span></>
            : <><Icon name="kanban" size={13} /><span>终端看板</span></>}
        </button>
      </div>
    </header>
  );
}
