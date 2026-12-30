import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError } from "../../shared/api/client.js";
import { requestTaskHandoff } from "../../shared/api/endpoints.js";
import { HandlerPicker } from "../../entities/task/HandlerPicker.js";
import { handlerRequest, useHandlerPicker } from "../../entities/task/handler-choice.js";
import { taskActiveWorkers, taskOwner, taskOwnerLabel } from "../../entities/task/model.js";
import type { TaskRecord } from "../../entities/task/types.js";
import { BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";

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
  const panelRef = useRef<HTMLElement>(null);
  const picker = useHandlerPicker();
  const { selected } = picker;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmWorkers, setConfirmWorkers] = useState<Array<{ name: string; workspace: string }> | null>(null);

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
    panelRef.current?.scrollIntoView({ block: "start" });
  }, []);

  const activeWorkers = taskActiveWorkers(task);
  const owner = taskOwner(task);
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
      const updated = await requestTaskHandoff(task.id, selected.entry.name, {
        ...handlerRequest(selected),
        force,
      });
      onUpdated(updated);
      onClose();
      onToast(`已移交给 ${selected.entry.name}，执行工作区为 ${baseName(selected.cwd)}`);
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
      ref={panelRef}
      tabIndex={-1}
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
            将由 {selected?.entry.name} {selected?.terminalId} 在 {selected?.cwd} 执行。当前任期有运行中的 Worker：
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
          <fieldset class="m-0 min-w-0 border-0 p-0" disabled={submitting}>
            <HandlerPicker {...picker} />
          </fieldset>
          {selected ? (
            <p class="m-0 break-all text-[12px] text-ink-secondary">
              {selected.entry.name} {selected.terminalId} 将在 {selected.cwd} 执行
            </p>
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
              disabled={!selected || picker.loading || submitting}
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
