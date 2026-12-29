import {
  BTN_BASE, BTN_GHOST, BTN_SM, FIELD_CONTROL, FIELD_CONTROL_BASE,
} from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { groupTaskHandlers, handlerKey } from "../../entities/task/model.js";
import type { TaskHandlerCatalogPayload, TaskHandlerEntry } from "../../entities/task/types.js";

const SELECT_CLASS = `${FIELD_CONTROL_BASE} ${FIELD_CONTROL} min-w-0 flex-1 px-2.5 py-2 text-[13px]`;
const SESSION_LABELS: Record<TaskHandlerEntry["session"], string> = {
  resident: "常驻",
  "per-task": "按任务",
};

function optionLabel(entry: TaskHandlerEntry): string {
  return `${entry.name} (${entry.mode} · ${SESSION_LABELS[entry.session]})`;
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
  // 默认工作区的 router 已由“自动路由 (Router)”代表，避免重复展示。
  const defaultDirectHandlers = grouped.defaultHandlers.filter(entry => entry.name !== "router");
  const allDirectHandlers: TaskHandlerEntry[] = [
    ...defaultDirectHandlers,
    ...grouped.otherGroups.flatMap(group => group.handlers),
  ];
  const selectedKey = selected ? handlerKey(selected) : "";
  const defaultWsName = grouped.defaultWorkspace ? baseName(grouped.defaultWorkspace) : "默认工作区";

  return (
    <section class="flex flex-col gap-1.5" data-task-handler-picker="true">
      <div class="flex items-center justify-between gap-2">
        <label for="publish-task-handler-select" class="text-[12px] font-medium text-ink-secondary">
          目标 Handler
        </label>
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
          onClick={onReload}
          title="重新扫描已注册工作区"
        >
          <Icon name="refresh" size={12} /><span>刷新</span>
        </button>
      </div>
      <select
        id="publish-task-handler-select"
        data-task-handler-select="true"
        class={SELECT_CLASS}
        value={selectedKey}
        onChange={event => {
          const next = (event.currentTarget as HTMLSelectElement).value;
          if (!next) {
            onSelect(null);
            return;
          }
          const found = allDirectHandlers.find(entry => handlerKey(entry) === next) ?? null;
          onSelect(found);
        }}
      >
        <option value="" data-task-route-auto="true">
          {`自动路由 (Router) · ${defaultWsName}`}
        </option>
        {defaultDirectHandlers.length > 0 ? (
          <optgroup
            label={`默认工作区 · ${defaultWsName}`}
            data-task-handler-group="default"
          >
            {defaultDirectHandlers.map(entry => (
              <option
                key={handlerKey(entry)}
                value={handlerKey(entry)}
                data-handler-option={handlerKey(entry)}
              >
                {optionLabel(entry)}
              </option>
            ))}
          </optgroup>
        ) : null}
        {grouped.otherGroups.map(group => (
          <optgroup
            key={group.workspace}
            label={`其他工作区 · ${baseName(group.workspace)}`}
            data-task-handler-group="other"
            data-handler-workspace={group.workspace}
          >
            {group.handlers.map(entry => (
              <option
                key={handlerKey(entry)}
                value={handlerKey(entry)}
                data-handler-option={handlerKey(entry)}
              >
                {`${baseName(group.workspace)} / ${optionLabel(entry)}`}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <p class="m-0 text-[11.5px] leading-snug text-muted" data-task-handler-hint="true">
        {selected ? (
          <>
            <span class="font-medium text-ink-secondary">{baseName(selected.workspace)}</span>
            {selected.description ? ` · ${selected.description}` : ""}
            {selected.capabilities.length > 0 ? ` · ${selected.capabilities.join(" / ")}` : ""}
          </>
        ) : loading && !catalog ? (
          "正在扫描已注册工作区的 Handler…"
        ) : (
          `由 ${defaultWsName} 的 router 接单、追问或按需移交`
        )}
      </p>
      {error ? (
        <p class="m-0 rounded-sm border border-danger-border bg-danger-soft px-3 py-1.5 text-[12px] text-danger" role="alert">
          读取 Handler 目录失败：{error}
        </p>
      ) : null}
      {catalog?.issues?.length ? (
        <p class="m-0 text-[11px] text-attention" role="status">
          {catalog.issues.length} 个工作区声明无法读取：{catalog.issues[0].message}
        </p>
      ) : null}
    </section>
  );
}
