import { useWorkspaceCatalog } from "../../entities/workspace-catalog/useWorkspaceCatalog.js";
import { catalogListState } from "../../entities/workspace-catalog/model.js";
import { BTN_BASE, BTN_DEFAULT, BTN_SM, CHIP_BASE } from "../../shared/ui/classes.js";
import type { QuickLaunchPrompt } from "./model.js";

const TARGET_CHIP = "inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-hairline bg-surface px-2 py-1 text-left text-[12px] text-ink transition-[border-color,background-color] duration-[140ms] ease-out hover:border-line-strong hover:bg-hover";
const BADGE_BASE = "inline-flex items-center rounded-pill border px-1.5 text-[10.5px] font-medium leading-[1.5]";
const BADGE_RO = "border-hairline bg-subtle text-ink-secondary";
const BADGE_RW = "border-ink-secondary bg-surface text-ink";

export function QuickLaunchBar({
  home, onOpenQuickLaunch,
}: {
  home: string | null;
  onOpenQuickLaunch: (prompt: QuickLaunchPrompt) => void;
}) {
  const { state, reload } = useWorkspaceCatalog(home);
  const view = catalogListState(state);
  if (!home) return null;
  return (
    <div
      class="flex min-w-0 flex-wrap items-center gap-1.5 border-b border-hairline bg-surface px-3.5 py-1.5"
      data-quick-launch-bar="true"
      aria-label="Bot 与 Team 快捷栏"
    >
      <span class="text-[11px] font-semibold tracking-wide text-muted uppercase">快捷启动</span>
      {view.phase === "loading" || view.phase === "idle" ? (
        <span class="text-[11.5px] text-muted" role="status" data-quick-launch-bar-state="loading">正在读取目标…</span>
      ) : null}
      {view.phase === "error" ? (
        <span class="inline-flex items-center gap-1.5" role="alert" data-quick-launch-bar-state="error">
          <span class="text-[11.5px] text-danger">{view.message}</span>
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={reload}>重试</button>
        </span>
      ) : null}
      {view.phase === "ready" ? (
        view.targets.length === 0 ? (
          <span class="text-[11.5px] text-muted" data-quick-launch-bar-state="empty">未声明 Bot 或 Team</span>
        ) : (
          view.targets.map(entry => (
            <button
              key={entry.key}
              type="button"
              title={entry.tooltip}
              data-quick-launch-target={entry.key}
              data-target-kind={entry.kind}
              data-target-mode={entry.mode}
              class={TARGET_CHIP}
              onClick={() => onOpenQuickLaunch({ entry: "target", home, target: entry.target })}
            >
              <span class="font-medium">{entry.name}</span>
              <span class="text-[10.5px] text-muted">{entry.kind === "bot" ? "Bot" : "Team"}</span>
              <span class={`${BADGE_BASE} ${entry.mode === "ro" ? BADGE_RO : BADGE_RW}`}>{entry.mode}</span>
            </button>
          ))
        )
      ) : null}
      {view.phase === "ready" && view.refreshing ? (
        <span class={`${CHIP_BASE} text-[10.5px]`} role="status">刷新中…</span>
      ) : null}
    </div>
  );
}
