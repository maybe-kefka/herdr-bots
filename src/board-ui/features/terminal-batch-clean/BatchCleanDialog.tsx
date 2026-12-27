import { BTN_BASE, BTN_DANGER_SUBTLE, BTN_DEFAULT, BTN_GHOST, BTN_SM, CHIP_BASE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { isFinishedTerminal, type BatchCleanOutcomeSummary, type BatchCleanSelectionSummary } from "../../entities/terminal/model.js";
import type { TerminalView } from "../../entities/terminal/types.js";

const OVERLAY = "fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(15,23,42,0.42)] p-4";
const PANEL = "flex max-h-[min(720px,88vh)] w-[min(640px,94vw)] flex-col overflow-hidden rounded-lg border border-hairline bg-surface shadow-float";
const TERMINAL_ROW = "flex items-center justify-between gap-2 rounded-sm border border-hairline bg-subtle px-[10px] py-[7px] text-[12px]";

function terminalLabel(terminal: TerminalView): string {
  return terminal.name || terminal.address;
}

function terminalOperationLabel(terminal: TerminalView): string {
  return isFinishedTerminal(terminal) ? "已结束 · 直接 rm" : "活跃 · kill 后 rm";
}

export function BatchCleanDialog({
  mode,
  summary,
  result,
  busy,
  onCancel,
  onConfirm,
  onClose,
}: {
  mode: "confirm" | "result";
  summary: BatchCleanSelectionSummary;
  result: BatchCleanOutcomeSummary | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const successCount = result?.succeeded ?? summary.finishedCount + summary.liveCount;
  return (
    <div class={OVERLAY} role="dialog" aria-modal="true" aria-label={mode === "confirm" ? "确认批量清理终端" : "批量清理结果"}>
      <div class={PANEL}>
        <header class="flex items-start justify-between gap-3 border-b border-hairline px-5 pt-4 pb-[14px]">
          <div class="min-w-0">
            <h2 class="m-0 text-[15px] font-[650] tracking-[-0.015em]">
              {mode === "confirm" ? "确认批量清理终端" : "批量清理结果"}
            </h2>
            <p class="mt-1 text-[12.5px] text-muted">
              {mode === "confirm"
                ? "请核对将清理的终端；活跃终端会先 kill 再 rm，已结束终端直接 rm。"
                : result?.message ?? "批量清理已完成"}
            </p>
          </div>
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
            aria-label={mode === "confirm" ? "取消批量清理" : "关闭批量清理结果"}
            disabled={busy && mode === "confirm"}
            onClick={mode === "confirm" ? onCancel : onClose}
          >
            <Icon name="close" size={15} />
          </button>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {mode === "confirm" ? (
            <>
              <div class="flex flex-wrap items-center gap-2 text-[12.5px]">
                <span class={`${CHIP_BASE} tabular-nums`}>共选中 {summary.total} 个</span>
                <span class={`${CHIP_BASE} tabular-nums`}>活跃（先 kill 再 rm） {summary.liveCount} 个</span>
                <span class={`${CHIP_BASE} tabular-nums`}>已结束（直接 rm） {summary.finishedCount} 个</span>
              </div>
              <div class="mt-3 flex flex-col gap-1.5">
                {summary.items.map(terminal => (
                  <div class={TERMINAL_ROW} key={terminal.address}>
                    <div class="flex min-w-0 items-center gap-2">
                      <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-medium text-ink">{terminalLabel(terminal)}</span>
                      <span class="shrink-0 font-mono tabular-nums text-muted">{terminal.address}</span>
                      {terminal.agent ? <span class="shrink-0 text-muted">{terminal.agent}</span> : null}
                    </div>
                    <span class="shrink-0 text-[11.5px] text-ink-secondary">{terminalOperationLabel(terminal)}</span>
                  </div>
                ))}
              </div>
              {summary.excludedIds.length ? (
                <p class="mt-2 text-[11.5px] text-muted">
                  已排除不可管理或失效终端 {summary.excludedIds.length} 个：{summary.excludedIds.join("、")}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <div class="flex flex-wrap items-center gap-2 text-[12.5px]">
                <span class={`${CHIP_BASE} tabular-nums`}>共处理 {result?.total ?? summary.total} 个</span>
                <span class={`${CHIP_BASE} tabular-nums`}>成功 {successCount} 个</span>
                <span class={`${CHIP_BASE} tabular-nums`}>失败 {result?.failed ?? 0} 个</span>
              </div>
              {result && result.succeededIds.length ? (
                <p class="mt-3 text-[12px] text-muted">
                  已清理：{result.succeededIds.join("、")}
                </p>
              ) : null}
              {result && result.failures.length ? (
                <div class="mt-3">
                  <h3 class="m-0 mb-1.5 text-[12.5px] font-semibold text-ink-secondary">失败明细</h3>
                  <div class="flex flex-col gap-1.5">
                    {result.failures.map(failure => (
                      <div class={TERMINAL_ROW} key={failure.id}>
                        <div class="flex min-w-0 flex-col gap-0.5">
                          <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-medium text-ink">
                            {failure.label}
                            {failure.label !== failure.id ? <span class="ml-1.5 font-mono text-[11px] font-normal text-muted">{failure.id}</span> : null}
                          </span>
                          <span class="text-[11.5px] break-words text-danger">{failure.reason}</span>
                        </div>
                        {failure.stage ? <span class="shrink-0 text-[11px] text-muted">{failure.stage}</span> : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p class="mt-3 text-[12.5px] text-ink-secondary">全部选中终端已成功清理。</p>
              )}
            </>
          )}
        </div>

        <footer class="flex flex-wrap items-center justify-end gap-2 border-t border-hairline bg-subtle px-5 py-3">
          {mode === "confirm" ? (
            <>
              <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} disabled={busy} onClick={onCancel}>取消</button>
              <button
                type="button"
                class={`${BTN_BASE} ${BTN_SM} ${BTN_DANGER_SUBTLE}`}
                disabled={busy || summary.total === 0}
                onClick={onConfirm}
              >
                <Icon name="trash" size={13} /><span>{busy ? "清理中…" : "确认清理"}</span>
              </button>
            </>
          ) : (
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={onClose}>关闭</button>
          )}
        </footer>
      </div>
    </div>
  );
}
