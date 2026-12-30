import { useWorkspaceCatalog } from "../../entities/workspace-catalog/useWorkspaceCatalog.js";
import { TargetCatalogList } from "../../entities/workspace-catalog/ui.js";
import type { CatalogTarget } from "../../entities/workspace-catalog/types.js";

export interface WorkspaceCatalogTargetRequest {
  readonly entry: "target";
  readonly home: string;
  readonly target: CatalogTarget;
}

export function WorkspaceCatalogPanel({
  home,
  onSelectTarget,
  selectedTarget = null,
}: {
  home: string | null;
  onSelectTarget: (request: WorkspaceCatalogTargetRequest) => void;
  selectedTarget?: CatalogTarget | null;
}) {
  const { state, reload } = useWorkspaceCatalog(home);
  return (
    <div
      role="dialog"
      aria-label="快捷启动目标"
      data-workspace-catalog-panel="true"
      class="flex max-h-[min(70vh,520px)] w-[min(420px,86vw)] flex-col overflow-hidden rounded-md border border-hairline bg-surface shadow-card"
    >
      <div class="flex items-center justify-between gap-2 border-b border-hairline px-3 py-2">
        <div class="min-w-0">
          <p class="text-[12.5px] font-semibold text-ink">快捷启动目标</p>
          <p class="truncate font-mono text-[10.5px] text-muted" title={home ?? undefined}>{home ?? "未选择工作区"}</p>
        </div>
        <button
          type="button"
          class="inline-flex cursor-pointer items-center rounded-[4px] border border-hairline bg-surface px-2 py-[2px] text-[11px] text-ink-secondary hover:border-line-strong hover:text-ink"
          onClick={reload}
          title="刷新工作区清单"
        >
          刷新
        </button>
      </div>
      <div class="min-h-0 overflow-auto">
        <TargetCatalogList
          catalog={state.catalog}
          status={state.status}
          error={state.error}
          selectedTarget={selectedTarget}
          onRetry={reload}
          onSelectTarget={target => {
            if (home) onSelectTarget({ entry: "target", home, target });
          }}
        />
      </div>
    </div>
  );
}
