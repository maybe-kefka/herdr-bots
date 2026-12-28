import { BTN_BASE, BTN_DEFAULT, BTN_SM, CHIP_BASE, EMPTY_STATE_COMPACT } from "../../shared/ui/classes.js";
import { catalogListState, sameCatalogTarget } from "./model.js";
import type {
  CatalogLoadStatus, CatalogTarget, CatalogTargetEntry, WorkspaceCatalogPayload,
} from "./types.js";

const TARGET_BASE = "inline-flex cursor-pointer items-center gap-1.5 rounded-sm border px-2 py-1 text-left text-[12px] text-ink transition-[border-color,background-color] duration-[140ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus";
const TARGET_ACTIVE = "border-ink-secondary bg-hover";
const TARGET_IDLE = "border-hairline bg-surface hover:border-line-strong hover:bg-hover";
const BADGE_RO = "border-hairline bg-subtle text-ink-secondary";
const BADGE_RW = "border-ink-secondary bg-surface text-ink";
const BADGE_BASE = "inline-flex items-center rounded-pill border px-1.5 text-[10.5px] font-medium leading-[1.5]";

function CatalogTargetButton({
  entry, selected, onSelect,
}: {
  entry: CatalogTargetEntry;
  selected: boolean;
  onSelect: (target: CatalogTarget) => void;
}) {
  const badgeTone = entry.mode === "ro" ? BADGE_RO : BADGE_RW;
  return (
    <button
      type="button"
      title={entry.tooltip}
      data-catalog-target={entry.key}
      data-target-kind={entry.kind}
      data-target-mode={entry.mode}
      aria-pressed={selected}
      class={`${TARGET_BASE} ${selected ? TARGET_ACTIVE : TARGET_IDLE}`}
      onClick={() => onSelect(entry.target)}
    >
      <span class="font-medium">{entry.name}</span>
      <span class="text-[10.5px] text-muted">{entry.kind === "bot" ? "Bot" : "Team"}</span>
      <span class={`${BADGE_BASE} ${badgeTone}`}>{entry.mode}</span>
    </button>
  );
}

export function TargetCatalogList({
  catalog,
  status = "ready",
  error = null,
  selectedTarget = null,
  onSelectTarget,
  onRetry,
}: {
  catalog: WorkspaceCatalogPayload | null;
  status?: CatalogLoadStatus;
  error?: string | null;
  selectedTarget?: CatalogTarget | null;
  onSelectTarget: (target: CatalogTarget) => void;
  onRetry?: () => void;
}) {
  const view = catalogListState({ status, error, catalog });
  if (view.phase === "error") {
    return (
      <div class="flex flex-col gap-2 p-3" role="alert" data-catalog-state="error">
        <p class="text-[12.5px] text-danger">{view.message}</p>
        {onRetry ? (
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} self-start`} onClick={onRetry}>重试</button>
        ) : null}
      </div>
    );
  }
  if (view.phase === "loading" || view.phase === "idle") {
    return (
      <p class="p-3 text-[12.5px] text-muted" role="status" data-catalog-state={view.phase}>{view.message}</p>
    );
  }
  const bots = view.targets.filter(entry => entry.kind === "bot");
  const teams = view.targets.filter(entry => entry.kind === "team");
  return (
    <div class="flex flex-col gap-3 p-3" data-catalog-state="ready">
      {view.issues.length > 0 ? (
        <div class="rounded-sm border border-attention-border bg-attention-soft px-2.5 py-2 text-[11.5px] text-attention" role="status" data-catalog-issues="true">
          {view.issues.map(issue => <p key={issue.source}>{issue.message}</p>)}
        </div>
      ) : null}
      <section class="flex flex-col gap-1.5">
        <h3 class="text-[11px] font-semibold tracking-wide text-muted uppercase">Bots</h3>
        {bots.length > 0 ? (
          <div class="flex flex-wrap gap-1.5">
            {bots.map(entry => (
              <CatalogTargetButton
                key={entry.key}
                entry={entry}
                selected={sameCatalogTarget(selectedTarget, entry.target)}
                onSelect={onSelectTarget}
              />
            ))}
          </div>
        ) : <p class={EMPTY_STATE_COMPACT}>未声明 Bot</p>}
      </section>
      <section class="flex flex-col gap-1.5">
        <h3 class="text-[11px] font-semibold tracking-wide text-muted uppercase">Teams</h3>
        {teams.length > 0 ? (
          <div class="flex flex-wrap gap-1.5">
            {teams.map(entry => (
              <CatalogTargetButton
                key={entry.key}
                entry={entry}
                selected={sameCatalogTarget(selectedTarget, entry.target)}
                onSelect={onSelectTarget}
              />
            ))}
          </div>
        ) : <p class={EMPTY_STATE_COMPACT}>未声明 Team</p>}
      </section>
      <section class="flex flex-col gap-1.5">
        <h3 class="text-[11px] font-semibold tracking-wide text-muted uppercase">启动预设</h3>
        {view.presets.length > 0 ? (
          <div class="flex flex-wrap gap-1">
            {view.presets.map(name => <span key={name} class={CHIP_BASE} data-catalog-preset={name}>{name}</span>)}
          </div>
        ) : <p class={EMPTY_STATE_COMPACT}>无命名预设</p>}
      </section>
      <section class="flex flex-col gap-1.5">
        <h3 class="text-[11px] font-semibold tracking-wide text-muted uppercase">受控工作目录</h3>
        {view.worktrees.length > 0 ? (
          <ul class="flex flex-col gap-1">
            {view.worktrees.map(option => (
              <li
                key={option.path}
                title={option.path}
                data-catalog-worktree={option.path}
                data-worktree-kind={option.kind}
                class="flex items-center justify-between gap-2 text-[11.5px] text-ink-secondary"
              >
                <span class="truncate font-mono">{option.label}</span>
                <span class={CHIP_BASE}>{option.kind === "root" ? "根" : "受控工作树"}</span>
              </li>
            ))}
          </ul>
        ) : <p class={EMPTY_STATE_COMPACT}>无受控工作目录</p>}
      </section>
      {view.refreshing ? <p class="text-[11px] text-muted" role="status">正在刷新清单…</p> : null}
    </div>
  );
}
