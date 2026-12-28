import { useEffect, useState } from "preact/hooks";
import { ApiError } from "../../shared/api/client.js";
import {
  fetchTaskHandlerCatalog, requestTaskHandoff, type TaskHandlerCatalogPayload,
} from "../../shared/api/endpoints.js";
import {
  groupTaskHandlers, handlerKey, taskActiveWorkers, taskOwner, taskOwnerLabel,
} from "../../entities/task/model.js";
import type { TaskHandlerEntry, TaskRecord } from "../../entities/task/types.js";
import {
  BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM, CHIP_BASE, EMPTY_STATE_COMPACT,
} from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";

const OPTION_BASE = "flex w-full cursor-pointer flex-col gap-0.5 rounded-sm border px-2.5 py-1.5 text-left transition-[border-color,background-color] duration-[140ms] ease-out";
const OPTION_ACTIVE = "border-accent bg-accent-soft";
const OPTION_IDLE = "border-hairline bg-surface hover:border-line-strong hover:bg-hover";
const SESSION_LABELS: Record<TaskHandlerEntry["session"], string> = {
  resident: "常驻",
  "per-task": "按任务",
};

function TargetOption({
  entry, selected, onSelect,
}: {
  entry: TaskHandlerEntry;
  selected: boolean;
  onSelect: (entry: TaskHandlerEntry) => void;
}) {
  return (
    <button
      type="button"
      data-handoff-option={handlerKey(entry)}
      aria-pressed={selected}
      title={`${entry.workspace} / ${entry.name}`}
      class={`${OPTION_BASE} ${selected ? OPTION_ACTIVE : OPTION_IDLE}`}
      onClick={() => onSelect(entry)}
    >
      <span class="flex min-w-0 flex-wrap items-center gap-1.5">
        <span class="text-[12.5px] font-semibold text-ink">{entry.name}</span>
        <span class={`${CHIP_BASE} font-mono text-[10px]`}>{entry.mode}</span>
        <span class={`${CHIP_BASE} text-[10px]`}>{SESSION_LABELS[entry.session]}</span>
        <span class="ml-auto font-mono text-[10.5px] text-muted">{baseName(entry.workspace)}</span>
      </span>
      {entry.description ? <span class="text-[11.5px] text-ink-secondary">{entry.description}</span> : null}
    </button>
  );
}

export function HandoffPanel({
  task,
  onUpdated,
  onClose,
  onToast,
}: {
  task: TaskRecord;
  onUpdated: (task: TaskRecord) => void;
  onClose: () => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const [catalog, setCatalog] = useState<TaskHandlerCatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selected, setSelected] = useState<TaskHandlerEntry | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmWorkers, setConfirmWorkers] = useState<Array<{ name: string; workspace: string }> | null>(null);

  useEffect(() => {
    let active = true;
    fetchTaskHandlerCatalog().then(payload => {
      if (active) setCatalog(payload);
    }).catch(reason => {
      if (active) setCatalogError(reason instanceof Error ? reason.message : String(reason));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const activeWorkers = taskActiveWorkers(task);
  const owner = taskOwner(task);
  const grouped = groupTaskHandlers(catalog);

  const submit = async (force: boolean) => {
    if (!selected || submitting) return;
    if (!force && activeWorkers.length > 0) {
      setConfirmWorkers(activeWorkers.map(worker => ({ name: worker.name, workspace: worker.workspace })));
      setError(null);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const updated = await requestTaskHandoff(task.id, selected.name, {
        workspace: selected.workspace,
        force,
      });
      onUpdated(updated);
      onClose();
      onToast(`已移交给 ${baseName(selected.workspace)} / ${selected.name}`);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      if (!force && reason instanceof ApiError && reason.code === "active_workers") {
        setConfirmWorkers(activeWorkers.length > 0
          ? activeWorkers.map(worker => ({ name: worker.name, workspace: worker.workspace }))
          : [{ name: "运行中的 Worker", workspace: "" }]);
      }
      setError(message);
      if (!(reason instanceof ApiError && reason.code === "active_workers")) {
        onToast(message, "error");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      data-task-handoff-panel="true"
      class="flex flex-col gap-2.5 rounded-md border border-hairline bg-subtle p-3"
    >
      <div class="flex items-center justify-between gap-2">
        <h3 class="m-0 text-[12px] font-semibold tracking-[0.03em] text-muted uppercase">移交 Owner</h3>
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
          data-task-handoff-close="true"
          aria-label="关闭移交"
          onClick={onClose}
        >
          <Icon name="close" size={12} />
        </button>
      </div>
      <p class="m-0 text-[12px] text-ink-secondary">
        当前 Owner：{owner ? taskOwnerLabel(owner) : "-"}。移交会递增 ownerEpoch 并让旧 Owner 脱钩，旧 Worker 保留原回报路径。
      </p>
      {confirmWorkers ? (
        <div
          data-task-handoff-confirm="true"
          role="alert"
          class="flex flex-col gap-2 rounded-sm border border-attention-border bg-attention-soft px-3 py-2 text-[12px] text-attention"
        >
          <span>
            当前任期有运行中的 Worker：
            {confirmWorkers.map(worker => worker.name).join(", ")}。
            强制移交会归档旧绑定，旧 Worker 仍向原启动者回报。
          </span>
          {error ? <span class="font-mono text-[11px]">{error}</span> : null}
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-task-handoff-confirm-accept="true"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`}
              disabled={submitting}
              onClick={() => { void submit(true); }}
            >
              {submitting ? "移交中…" : "确认强制移交"}
            </button>
            <button
              type="button"
              data-task-handoff-confirm-cancel="true"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
              disabled={submitting}
              onClick={() => { setConfirmWorkers(null); setError(null); }}
            >
              取消
            </button>
          </div>
        </div>
      ) : (
        <>
          {catalogError ? (
            <p class="m-0 rounded-sm border border-danger-border bg-danger-soft px-3 py-2 text-[12px] text-danger" role="alert">
              读取 Handler 目录失败：{catalogError}
            </p>
          ) : null}
          {loading && !catalog ? <div class={EMPTY_STATE_COMPACT}>正在实时扫描已注册工作区…</div> : null}
          {catalog && grouped.defaultHandlers.length > 0 ? (
            <div class="flex flex-col gap-1.5">
              <span class="text-[11px] font-medium text-muted">
                默认工作区 · {grouped.defaultWorkspace ? baseName(grouped.defaultWorkspace) : "-"}
              </span>
              {grouped.defaultHandlers.map(entry => (
                <TargetOption
                  key={handlerKey(entry)}
                  entry={entry}
                  selected={selected ? handlerKey(selected) === handlerKey(entry) : false}
                  onSelect={setSelected}
                />
              ))}
            </div>
          ) : null}
          {grouped.otherGroups.length > 0 ? (
            <div class="flex flex-col gap-2">
              <span class="text-[11px] font-medium text-muted">其他工作区</span>
              {grouped.otherGroups.map(group => (
                <div key={group.workspace} class="flex flex-col gap-1.5" title={group.workspace}>
                  <span class="font-mono text-[10.5px] text-muted">{baseName(group.workspace)}</span>
                  {group.handlers.map(entry => (
                    <TargetOption
                      key={handlerKey(entry)}
                      entry={entry}
                      selected={selected ? handlerKey(selected) === handlerKey(entry) : false}
                      onSelect={setSelected}
                    />
                  ))}
                </div>
              ))}
            </div>
          ) : null}
          {catalog && grouped.defaultHandlers.length === 0 && grouped.otherGroups.length === 0 ? (
            <div class={EMPTY_STATE_COMPACT}>已注册工作区中尚未声明 taskHandler。</div>
          ) : null}
          {error ? (
            <p class="m-0 rounded-sm border border-danger-border bg-danger-soft px-3 py-2 text-[12px] text-danger" role="alert" data-task-handoff-error="true">
              {error}
            </p>
          ) : null}
          <div class="flex items-center justify-end gap-1.5">
            <button
              type="button"
              data-task-handoff-submit="true"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`}
              disabled={!selected || submitting}
              onClick={() => { void submit(false); }}
            >
              {submitting ? "移交中…" : "移交"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
