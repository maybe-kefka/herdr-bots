import { BTN_BASE, BTN_SM, BTN_GHOST, CHIP_BASE, EMPTY_STATE_COMPACT } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { groupTaskHandlers, handlerKey } from "../../entities/task/model.js";
import type { TaskHandlerCatalogPayload, TaskHandlerEntry } from "../../entities/task/types.js";

const OPTION_BASE = "flex w-full cursor-pointer flex-col gap-1 rounded-sm border px-3 py-2 text-left transition-[border-color,background-color] duration-[140ms] ease-out";
const OPTION_ACTIVE = "border-accent bg-accent-soft";
const OPTION_IDLE = "border-hairline bg-surface hover:border-line-strong hover:bg-hover";
const SESSION_LABELS: Record<TaskHandlerEntry["session"], string> = {
  resident: "常驻 Owner",
  "per-task": "按任务 Owner",
};

function HandlerOption({
  entry, selected, onSelect,
}: {
  entry: TaskHandlerEntry;
  selected: boolean;
  onSelect: (entry: TaskHandlerEntry) => void;
}) {
  return (
    <button
      type="button"
      data-handler-option={handlerKey(entry)}
      aria-pressed={selected}
      title={`${entry.workspace} / ${entry.name}`}
      class={`${OPTION_BASE} ${selected ? OPTION_ACTIVE : OPTION_IDLE}`}
      onClick={() => onSelect(entry)}
    >
      <span class="flex min-w-0 flex-wrap items-center gap-1.5">
        <span class="text-[13px] font-semibold text-ink">{entry.name}</span>
        <span class={`${CHIP_BASE} font-mono text-[10px]`}>{entry.mode}</span>
        <span class={`${CHIP_BASE} text-[10px]`}>{SESSION_LABELS[entry.session]}</span>
        <span class="ml-auto text-[11px] text-muted">{baseName(entry.workspace)}</span>
      </span>
      {entry.description ? <span class="text-[12px] text-ink-secondary">{entry.description}</span> : null}
      {entry.capabilities.length > 0 ? (
        <span class="font-mono text-[10.5px] text-muted">{entry.capabilities.join(" · ")}</span>
      ) : null}
    </button>
  );
}

export function HandlerPicker({
  catalog, loading, error, selected, onSelect, onReload,
}: {
  catalog: TaskHandlerCatalogPayload | null;
  loading: boolean;
  error: string | null;
  selected: TaskHandlerEntry | null;
  onSelect: (entry: TaskHandlerEntry | null) => void;
  onReload: () => void;
}) {
  const grouped = groupTaskHandlers(catalog);
  const selectedKey = selected ? handlerKey(selected) : null;
  return (
    <section class="flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2">
        <h3 class="m-0 text-[12px] font-semibold tracking-[0.03em] text-muted uppercase">目标 Handler</h3>
        <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} onClick={onReload} title="重新扫描已注册工作区">
          <Icon name="refresh" size={12} /><span>刷新目录</span>
        </button>
      </div>
      <button
        type="button"
        data-task-route-auto="true"
        aria-pressed={selected === null}
        class={`${OPTION_BASE} ${selected === null ? OPTION_ACTIVE : OPTION_IDLE}`}
        onClick={() => onSelect(null)}
      >
        <span class="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <span>自动路由 (Router)</span>
          <span class={`${CHIP_BASE} text-[10px]`}>默认工作区</span>
        </span>
        <span class="text-[12px] text-ink-secondary">
          {grouped.defaultWorkspace
            ? `由 ${baseName(grouped.defaultWorkspace)} 的 router 接单、追问或移交后再执行`
            : "由默认工作区的 router 接单并按需移交"}
        </span>
      </button>
      {error ? (
        <p class="m-0 rounded-sm border border-danger-border bg-danger-soft px-3 py-2 text-[12px] text-danger" role="alert">
          读取 Handler 目录失败：{error}
        </p>
      ) : null}
      {loading && !catalog ? <div class={EMPTY_STATE_COMPACT}>正在实时扫描已注册工作区…</div> : null}
      {catalog && grouped.defaultHandlers.length > 0 ? (
        <div class="flex flex-col gap-1.5" data-task-handler-group="default">
          <span class="text-[11.5px] font-medium text-muted">
            默认工作区 · {grouped.defaultWorkspace ? baseName(grouped.defaultWorkspace) : "-"}
          </span>
          {grouped.defaultHandlers.map(entry => (
            <HandlerOption
              key={handlerKey(entry)}
              entry={entry}
              selected={selectedKey === handlerKey(entry)}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : null}
      {grouped.otherGroups.length > 0 ? (
        <div class="flex flex-col gap-2" data-task-handler-group="other">
          <span class="text-[11.5px] font-medium text-muted">其他工作区</span>
          {grouped.otherGroups.map(group => (
            <div key={group.workspace} class="flex flex-col gap-1.5" data-handler-workspace={group.workspace} title={group.workspace}>
              <span class="font-mono text-[10.5px] text-muted">{baseName(group.workspace)}</span>
              {group.handlers.map(entry => (
                <HandlerOption
                  key={handlerKey(entry)}
                  entry={entry}
                  selected={selectedKey === handlerKey(entry)}
                  onSelect={onSelect}
                />
              ))}
            </div>
          ))}
        </div>
      ) : null}
      {catalog && grouped.defaultHandlers.length === 0 && grouped.otherGroups.length === 0 ? (
        <div class={EMPTY_STATE_COMPACT}>已注册工作区中尚未声明 taskHandler。</div>
      ) : null}
      {catalog?.issues?.length ? (
        <p class="m-0 text-[11.5px] text-attention" role="status">
          {catalog.issues.length} 个工作区声明无法读取：{catalog.issues[0].message}
        </p>
      ) : null}
    </section>
  );
}
