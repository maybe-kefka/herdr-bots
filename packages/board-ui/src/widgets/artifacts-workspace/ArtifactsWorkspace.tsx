import { useState } from "preact/hooks";
import { BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_SM, CHIP_BASE, EMPTY_STATE, SPLIT_VIEWPORT } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { relativeTime } from "../../shared/lib/text.js";
import { artifactAssetScopeLabel, artifactKey, artifactKindLabel, artifactScopes, filterArtifacts } from "../../entities/artifact/model.js";
import type { ArtifactView } from "../../entities/artifact/types.js";
import { ArtifactPreview } from "../../features/artifact-preview/ArtifactPreview.js";

export function ArtifactsWorkspace({
  artifacts,
  selectedWorkspace,
  workspaces,
  selectedArtifactKey,
  onSelectArtifact,
  onSelectWorkspace,
  onRemoveArtifact,
  onToast,
}: {
  artifacts: ArtifactView[];
  selectedWorkspace: string;
  workspaces: string[];
  selectedArtifactKey: string | null;
  onSelectArtifact: (artifact: ArtifactView) => void;
  onSelectWorkspace: (workspace: string) => void;
  onRemoveArtifact: (artifact: ArtifactView) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("all");
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const scopes = artifactScopes(artifacts);
  const filtered = filterArtifacts(artifacts, { workspace: selectedWorkspace, scope, query });
  const selected = filtered.find(item => artifactKey(item) === selectedArtifactKey) ?? null;

  return (
    <div class={SPLIT_VIEWPORT}>
    <div class="grid min-h-0 w-full flex-1 grid-cols-[296px_minmax(0,1fr)] max-[1180px]:grid-cols-[256px_minmax(0,1fr)] max-[820px]:grid-cols-[minmax(0,1fr)]" data-page-content="true">
      <section class="flex min-h-0 flex-col border-r border-hairline bg-canvas-soft max-[820px]:max-h-[300px] max-[820px]:border-r-0 max-[820px]:border-b max-[820px]:border-hairline" aria-label="制品列表">
        <div class="flex shrink-0 flex-col gap-2 border-b border-hairline px-3 py-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[12px] font-[550] text-muted">制品</span>
            <span class="font-mono text-[11.5px] tabular-nums text-muted">{filtered.length}/{artifacts.length}</span>
          </div>
          <input
            type="search"
            value={query}
            placeholder="搜索标题、ID、作用域…"
            aria-label="搜索制品"
            class="w-full rounded-sm border border-control bg-surface px-2.5 py-1.5 text-[12.5px] text-ink placeholder:text-muted focus:border-focus focus:outline-none"
            onInput={event => setQuery(event.currentTarget.value)}
          />
          <div class="grid grid-cols-2 gap-1.5">
            <select
              class="min-w-0 rounded-sm border border-control bg-surface px-2 py-1.5 text-[12px] text-ink focus:border-focus focus:outline-none"
              aria-label="按工作区过滤制品"
              value={selectedWorkspace}
              onChange={event => onSelectWorkspace(event.currentTarget.value)}
            >
              <option value="all">全部工作区</option>
              {workspaces.map(workspace => (
                <option value={workspace} key={workspace}>{baseName(workspace)}</option>
              ))}
            </select>
            <select
              class="min-w-0 rounded-sm border border-control bg-surface px-2 py-1.5 text-[12px] text-ink focus:border-focus focus:outline-none"
              aria-label="按作用域过滤制品"
              value={scope}
              onChange={event => setScope(event.currentTarget.value)}
            >
              <option value="all">全部作用域</option>
              {scopes.map(item => <option value={item} key={item}>{item}</option>)}
            </select>
          </div>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto pb-16">
          {filtered.length === 0 ? (
            <div class={`${EMPTY_STATE} m-4`}>{artifacts.length ? "没有匹配的制品" : "尚未登记制品。使用 board artifact add 添加本地原型、图片、Markdown 或外链。"}</div>
          ) : filtered.map(artifact => {
            const key = artifactKey(artifact);
            const active = selected ? artifactKey(selected) === key : false;
            const deleting = pendingDelete === key;
            return (
              <div
                key={key}
                data-artifact-key={key}
                data-artifact-id={artifact.id}
                class={`flex items-start gap-1 border-b border-hairline transition-colors duration-[120ms] ease-out ${active ? "bg-hover shadow-[inset_2.5px_0_0_var(--color-ink-secondary)]" : "bg-transparent hover:bg-hover"}`}
              >
                <button
                  type="button"
                  class="min-w-0 flex-1 cursor-pointer border-0 bg-transparent px-3 py-3 text-left"
                  onClick={() => { setPendingDelete(null); onSelectArtifact(artifact); }}
                >
                  <div class="flex min-w-0 items-center gap-1.5">
                    <Icon name="artifact" size={13} />
                    <span class={`min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] text-ink ${active ? "font-semibold" : "font-[550]"}`}>{artifact.title}</span>
                  </div>
                  <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span class={`${CHIP_BASE} font-mono text-[10.5px]`}>{artifactKindLabel(artifact.kind)}</span>
                    <span
                      class={`${CHIP_BASE} font-mono text-[10.5px]`}
                      data-artifact-asset-scope={artifactAssetScopeLabel(artifact)}
                      data-artifact-scope-kind={artifact.assetScope.kind}
                    >
                      {artifactAssetScopeLabel(artifact)}
                    </span>
                    {artifact.scope ? <span class={`${CHIP_BASE} text-[10.5px]`} data-artifact-scope-label={artifact.scope}>{artifact.scope}</span> : null}
                    {artifact.name ? <span class={`${CHIP_BASE} font-mono text-[10.5px]`} data-artifact-name={artifact.name}>name: {artifact.name}</span> : null}
                    {!artifact.exists ? <span class={`${CHIP_BASE} text-[10.5px] text-muted`}>源缺失</span> : null}
                  </div>
                  <div class="mt-1.5 flex min-w-0 items-center justify-between gap-2 text-[11.5px] text-muted">
                    <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{baseName(artifact.home)} · {artifact.id}</span>
                    <span class="shrink-0">{relativeTime(artifact.updatedAt)}</span>
                  </div>
                </button>
                <div class="flex shrink-0 items-center gap-1 pt-2.5 pr-2">
                  {deleting ? (
                    <>
                      <button
                        type="button"
                        class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
                        onClick={() => { setPendingDelete(null); onRemoveArtifact(artifact); }}
                      >
                        确认
                      </button>
                      <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} onClick={() => setPendingDelete(null)}>
                        取消
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
                      title="删除登记（保留源文件）"
                      aria-label={`删除制品 ${artifact.id}`}
                      onClick={() => setPendingDelete(key)}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      <section class="flex min-h-0 min-w-0 flex-col bg-canvas" aria-label="制品预览">
        {selected ? (
          <ArtifactPreview artifact={selected} onToast={onToast} />
        ) : (
          <div class={`${EMPTY_STATE} m-4`}>选择左侧制品查看沙箱原型、截图画廊、Markdown 报告或外链卡片。</div>
        )}
      </section>
    </div>
    </div>
  );
}
