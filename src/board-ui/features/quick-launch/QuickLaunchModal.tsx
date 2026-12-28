import { useEffect } from "preact/hooks";
import type { LaunchPreviewResponse, QuickLaunchResponse } from "../../shared/api/endpoints.js";
import { BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM, CHIP_BASE, FIELD_CONTROL, SEG_BTN, SEG_BTN_ACTIVE, SEG_BTN_IDLE, SEG_CONTROL } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { catalogPresets, catalogWorktreeOptions } from "../../entities/workspace-catalog/model.js";
import { useWorkspaceCatalog } from "../../entities/workspace-catalog/useWorkspaceCatalog.js";
import { DirectoryPicker } from "./DirectoryPicker.js";
import {
  buildLaunchRequestBody, declaredTargets, targetModeBadge,
  type QuickLaunchKind, type QuickLaunchSession, type QuickLaunchState,
} from "./model.js";
import { useQuickLaunchForm } from "./useQuickLaunchForm.js";

const MODAL_BACKDROP = "fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,23,42,0.38)] p-4";
const MODAL_CARD = "flex max-h-[88vh] w-[min(660px,94vw)] flex-col overflow-hidden rounded-md border border-hairline bg-surface shadow-float";
const FIELD_LABEL = "flex flex-col gap-1 text-[12px] font-medium text-ink-secondary";
const SELECT_CONTROL = `${FIELD_CONTROL} px-2.5 py-1.5 text-[12.5px]`;
const TARGET_BADGE_RO = "border-hairline bg-subtle text-ink-secondary";
const TARGET_BADGE_RW = "border-ink-secondary bg-surface text-ink";
const TARGET_BADGE = "inline-flex items-center rounded-pill border px-1.5 text-[10.5px] font-medium leading-[1.5]";
const PREVIEW_ROW = "grid grid-cols-[92px_minmax(0,1fr)] gap-2 text-[12px]";

function modeBadgeClass(mode: "ro" | "rw"): string {
  return `${TARGET_BADGE} ${mode === "ro" ? TARGET_BADGE_RO : TARGET_BADGE_RW}`;
}

function PreviewSummary({ summary }: { summary: LaunchPreviewResponse }) {
  const rows: Array<[string, string]> = [
    ["目标", summary.kind === "bot" ? `Bot ${summary.bot ?? "-"}` : `Team ${summary.team ?? "-"}${summary.role ? ` / ${summary.role}` : ""}`],
    ["cli", summary.cli],
    ["model", summary.model ?? "(默认)"],
    ["mode", summary.mode],
    ["trust", summary.trust],
    ["cwd", summary.cwd],
    ["launch", summary.launchPreset ?? summary.matchedBy ?? "-"],
    ["name", summary.name ?? "-"],
    ...(summary.scope ? [["scope", summary.scope] as [string, string]] : []),
  ];
  return (
    <div class="flex flex-col gap-1.5 rounded-sm border border-hairline bg-canvas-soft p-3" data-quick-launch-preview="ready">
      {rows.map(([label, value]) => (
        <div key={label} class={PREVIEW_ROW}>
          <span class="text-muted">{label}</span>
          <span class="min-w-0 truncate font-mono text-ink" title={value}>{value}</span>
        </div>
      ))}
    </div>
  );
}

function KindTabs({ kind, onSelect }: { kind: QuickLaunchKind; onSelect: (kind: QuickLaunchKind) => void }) {
  return (
    <div class={SEG_CONTROL} role="tablist" aria-label="快捷启动目标类型">
      {(["bot", "team"] as const).map(value => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={kind === value}
          data-quick-launch-kind={value}
          class={`${SEG_BTN} ${kind === value ? SEG_BTN_ACTIVE : SEG_BTN_IDLE}`}
          onClick={() => onSelect(value)}
        >
          {value === "bot" ? "Bot" : "Team"}
        </button>
      ))}
    </div>
  );
}

function TargetSection({
  state, targets, targetMode, catalogLoading, onKind, onTarget, onReload,
}: {
  state: QuickLaunchState;
  targets: ReturnType<typeof declaredTargets>;
  targetMode: "ro" | "rw" | null;
  catalogLoading: boolean;
  onKind: (kind: QuickLaunchKind) => void;
  onTarget: (name: string) => void;
  onReload: () => void;
}) {
  const selected = targets.find(entry => entry.name === state.targetName) ?? null;
  const mode = targetMode ?? selected?.mode ?? null;
  return (
    <section class="flex flex-col gap-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <KindTabs kind={state.kind} onSelect={onKind} />
        <div class="flex items-center gap-1.5">
          {mode ? <span class={modeBadgeClass(mode)} data-quick-launch-target-mode={mode}>{mode}</span> : null}
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} onClick={onReload} title="刷新工作区清单">刷新清单</button>
        </div>
      </div>
      <label class={FIELD_LABEL}>
        <span>{state.kind === "bot" ? "Bot 目标" : "Team 目标"}</span>
        <select
          class={SELECT_CONTROL}
          aria-label="选择启动目标"
          value={state.targetName}
          onChange={event => onTarget(event.currentTarget.value)}
        >
          <option value="">{catalogLoading ? "正在读取清单…" : `选择 ${state.kind === "bot" ? "Bot" : "Team"}…`}</option>
          {targets.map(entry => (
            <option key={entry.key} value={entry.name}>{entry.name} ({entry.mode})</option>
          ))}
          {state.targetName && !targets.some(entry => entry.name === state.targetName) ? (
            <option value={state.targetName}>{state.targetName}</option>
          ) : null}
        </select>
      </label>
      <p class="min-w-0 truncate text-[11.5px] text-muted" title={state.prompt.home}>
        工作区：<span class="font-mono">{state.prompt.home}</span>
      </p>
      {selected ? <p class="text-[11.5px] text-ink-secondary">{selected.tooltip}</p> : null}
    </section>
  );
}

function CwdSection({
  state, worktrees, pickerOpen, onCwd, onTogglePicker,
}: {
  state: QuickLaunchState;
  worktrees: ReturnType<typeof catalogWorktreeOptions>;
  pickerOpen: boolean;
  onCwd: (cwd: string) => void;
  onTogglePicker: () => void;
}) {
  return (
    <section class="flex flex-col gap-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="text-[12px] font-medium text-ink-secondary">工作目录 (cwd)</p>
          <p class="min-w-0 truncate font-mono text-[12px] text-ink" data-quick-launch-cwd="true" title={state.cwd}>{state.cwd}</p>
        </div>
        <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} aria-expanded={pickerOpen} onClick={onTogglePicker}>
          {pickerOpen ? "收起目录选择" : "逐级选择目录"}
        </button>
      </div>
      {worktrees.length > 0 ? (
        <div class="flex flex-wrap gap-1.5">
          {worktrees.map(option => {
            const active = option.path === state.cwd;
            return (
              <button
                key={option.path}
                type="button"
                title={option.path}
                data-quick-launch-worktree={option.path}
                aria-pressed={active}
                class={`${BTN_BASE} ${BTN_SM} ${active ? BTN_PRIMARY : BTN_DEFAULT}`}
                onClick={() => onCwd(option.path)}
              >
                <span>{option.label}</span>
                <span class={`${CHIP_BASE} px-1 py-0 text-[10px]`}>{option.kind === "root" ? "根" : "工作树"}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      {pickerOpen ? (
        <DirectoryPicker home={state.prompt.home} currentCwd={state.cwd} onSelect={cwd => { onCwd(cwd); onTogglePicker(); }} />
      ) : null}
    </section>
  );
}

function AdvancedSection({
  state, presets, targetMode, onPatch,
}: {
  state: QuickLaunchState;
  presets: readonly string[];
  targetMode: "ro" | "rw" | null;
  onPatch: (patch: { mode?: QuickLaunchState["mode"]; launch?: string; task?: string; scope?: string; name?: string }) => void;
}) {
  if (!state.advancedOpen) return null;
  return (
    <section class="grid grid-cols-2 gap-3 rounded-sm border border-hairline bg-canvas-soft p-3">
      <label class={FIELD_LABEL}>
        <span>权限 (mode)</span>
        <select class={SELECT_CONTROL} value={state.mode} onChange={event => onPatch({ mode: event.currentTarget.value as QuickLaunchState["mode"] })}>
          <option value="">默认{targetMode ? ` (${targetMode})` : ""}</option>
          <option value="ro">ro</option>
          <option value="rw" disabled={targetMode === "ro"}>rw</option>
        </select>
      </label>
      <label class={FIELD_LABEL}>
        <span>启动预设 (launch)</span>
        <select class={SELECT_CONTROL} value={state.launch} onChange={event => onPatch({ launch: event.currentTarget.value })}>
          <option value="">默认</option>
          {presets.map(name => <option key={name} value={name}>{name}</option>)}
          {state.launch && !presets.includes(state.launch) ? <option value={state.launch}>{state.launch}</option> : null}
        </select>
      </label>
      <label class={`${FIELD_LABEL} col-span-2`}>
        <span>初始任务 (--task)</span>
        <textarea
          class={`${SELECT_CONTROL} min-h-[54px] resize-y`}
          rows={2}
          value={state.task}
          placeholder="留空则启动交互终端；填写后异步投递初始任务"
          onInput={event => onPatch({ task: event.currentTarget.value })}
        />
      </label>
      <label class={FIELD_LABEL}>
        <span>Scope (--scope)</span>
        <input
          class={SELECT_CONTROL}
          type="text"
          value={state.scope}
          placeholder="如 receipt"
          onInput={event => onPatch({ scope: event.currentTarget.value })}
        />
      </label>
      <label class={FIELD_LABEL}>
        <span>终端名 (--name)</span>
        <input
          class={SELECT_CONTROL}
          type="text"
          value={state.name}
          placeholder="可选，小写字母数字"
          onInput={event => onPatch({ name: event.currentTarget.value })}
        />
      </label>
    </section>
  );
}

function QuickLaunchDialog({
  session, onClose, onLaunched,
}: {
  session: QuickLaunchSession;
  onClose: () => void;
  onLaunched: (token: number, result: QuickLaunchResponse) => void | Promise<void>;
}) {
  const form = useQuickLaunchForm({ token: session.token, prompt: session.prompt, onLaunched });
  const { state } = form;
  const catalogState = useWorkspaceCatalog(session.prompt.home);
  const catalog = catalogState.state.catalog;
  const targets = declaredTargets(catalog, state.kind);
  const targetMode = targetModeBadge(catalog, state.kind, state.targetName);
  const worktrees = catalogWorktreeOptions(catalog);
  const presets = catalogPresets(catalog);
  const launching = state.launchState.status === "launching";
  const ready = buildLaunchRequestBody(state) !== null;
  const previewLoading = state.preview.status === "loading";

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  return (
    <div class={MODAL_BACKDROP} data-quick-launch-modal="true">
      <div class="fixed inset-0" aria-hidden="true" onClick={onClose} />
      <div
        class={`${MODAL_CARD} relative z-[61]`}
        role="dialog"
        aria-modal="true"
        aria-label="快捷启动"
      >
        <header class="flex items-start justify-between gap-3 border-b border-hairline px-5 pt-4 pb-3">
          <div class="min-w-0">
            <h2 class="m-0 text-[15px] font-semibold text-ink">快捷启动</h2>
            <p class="mt-0.5 text-[11.5px] text-muted">
              {session.prompt.entry === "target" ? "从工作区目标出发，先预览有效配置再启动" : "从目录出发，先预览有效配置再启动"}
            </p>
          </div>
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} aria-label="关闭快捷启动弹窗" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </header>
        <fieldset disabled={launching} class="m-0 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-0 p-4">
          <TargetSection
            state={state}
            targets={targets}
            targetMode={targetMode}
            catalogLoading={catalogState.state.status === "loading" || catalogState.state.status === "idle"}
            onKind={form.setKind}
            onTarget={name => form.update({ targetName: name })}
            onReload={catalogState.reload}
          />
          {catalogState.state.status === "error" ? (
            <p class="text-[11.5px] text-danger" role="alert">清单读取失败：{catalogState.state.error}</p>
          ) : null}
          <CwdSection
            state={state}
            worktrees={worktrees}
            pickerOpen={state.pickerOpen}
            onCwd={cwd => form.update({ cwd })}
            onTogglePicker={form.togglePicker}
          />
          <section class="flex flex-col gap-2">
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} self-start`}
              aria-expanded={state.advancedOpen}
              onClick={form.toggleAdvanced}
            >
              {state.advancedOpen ? "收起高级选项" : "高级选项"}
            </button>
            <AdvancedSection state={state} presets={presets} targetMode={targetMode} onPatch={form.update} />
          </section>
          <section class="flex flex-col gap-2">
            <div class="flex items-center gap-2">
              <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} disabled={!ready} onClick={form.preview}>预览</button>
              {previewLoading ? <span class="text-[11.5px] text-muted" role="status" data-quick-launch-preview="loading">正在预览…</span> : null}
              {!ready ? <span class="text-[11.5px] text-muted">先选择目标与工作目录</span> : null}
            </div>
            {state.preview.status === "error" ? (
              <p class="text-[12px] text-danger" role="alert" data-quick-launch-preview="error">{state.preview.error}</p>
            ) : null}
            {state.preview.status === "ready" && state.preview.summary ? (
              <PreviewSummary summary={state.preview.summary} />
            ) : null}
          </section>
        </fieldset>
        <footer class="flex flex-col gap-2 border-t border-hairline bg-canvas-soft px-4 py-3">
          {state.launchState.status === "error" ? (
            <p class="text-[12px] text-danger" role="alert" data-quick-launch-error="true">{state.launchState.error}</p>
          ) : null}
          <div class="flex items-center justify-end gap-2">
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={onClose}>取消</button>
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`}
              data-quick-launch-submit="true"
              disabled={!ready || launching}
              onClick={form.launch}
            >
              {launching ? "启动中…" : "启动"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

export function QuickLaunchModal({
  session, onClose, onLaunched,
}: {
  session: QuickLaunchSession | null;
  onClose: () => void;
  onLaunched: (token: number, result: QuickLaunchResponse) => void | Promise<void>;
}) {
  if (!session) return null;
  return <QuickLaunchDialog key={session.token} session={session} onClose={onClose} onLaunched={onLaunched} />;
}
