import {
  BTN_BASE, BTN_GHOST, BTN_SM, FIELD_CONTROL, FIELD_CONTROL_BASE,
} from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { handlerKey } from "../../entities/task/model.js";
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
  const groups = catalog?.workspaces ?? [];
  const hasHandlers = groups.some(group => group.ownHandlers.length > 0);
  const selectedKey = selected ? handlerKey(selected) : "";

  return (
    <section class="flex flex-col gap-1.5" data-task-handler-picker="true">
      <div class="flex items-center justify-between gap-2">
        <label for="publish-task-handler-select" class="text-[12px] font-medium text-ink-secondary">
          目标 Handler
        </label>
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
          disabled={loading}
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
        disabled={loading || !hasHandlers}
        onChange={event => {
          const key = event.currentTarget.value;
          const entry = groups.flatMap(group => group.ownHandlers).find(handler => handlerKey(handler) === key);
          onSelect(entry ?? null);
        }}
      >
        {groups.map(group => (
          <optgroup
            key={group.path}
            label={`${group.isDefault ? "默认工作区" : "其他工作区"} · ${group.path}`}
            data-task-handler-group={group.isDefault ? "default" : "other"}
            data-handler-workspace={group.path}
          >
            {group.ownHandlers.map(entry => (
              <option
                key={handlerKey(entry)}
                value={handlerKey(entry)}
                data-handler-option={handlerKey(entry)}
              >
                {`${baseName(group.path)} / ${optionLabel(entry)}`}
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
        ) : loading ? (
          "正在扫描已注册工作区的 Handler…"
        ) : hasHandlers ? (
          "请选择 Handler 后再发布任务。"
        ) : error ? null : (
          "已注册工作区没有可用的 Handler。请配置 taskHandler 后刷新。"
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
