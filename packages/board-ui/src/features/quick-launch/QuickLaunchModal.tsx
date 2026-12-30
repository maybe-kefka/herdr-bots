import { useEffect, useLayoutEffect, useState } from "preact/hooks";
import {
  fetchTasks, type QuickLaunchResponse, type TaskRecord,
} from "../../shared/api/endpoints.js";
import { baseName } from "../../shared/lib/path.js";
import { BTN_BASE, BTN_GHOST, BTN_PRIMARY, BTN_SM, FIELD_CONTROL, SEG_BTN, SEG_BTN_ACTIVE, SEG_BTN_IDLE, SEG_CONTROL } from "../../shared/ui/classes.js";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import { Icon } from "../../shared/ui/Icon.js";
import { catalogPresets, catalogWorktreeOptions } from "../../entities/workspace-catalog/model.js";
import { useWorkspaceCatalog } from "../../entities/workspace-catalog/useWorkspaceCatalog.js";
import {
  buildLaunchRequestBody, declaredTargets, targetModeBadge,
  type QuickLaunchKind, type QuickLaunchSession, type QuickLaunchState,
} from "./model.js";
import { AdvancedSection, CwdSection, PreflightBar } from "./QuickLaunchSections.js";
import { useQuickLaunchForm } from "./useQuickLaunchForm.js";

const MODAL_BACKDROP = "fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,23,42,0.38)] p-4";
const MODAL_CARD = "flex max-h-[88vh] w-[min(660px,94vw)] flex-col overflow-hidden rounded-md border border-hairline bg-surface shadow-float";
const SELECT_CONTROL = `${FIELD_CONTROL} px-2.5 py-1.5 text-[12.5px]`;
const TARGET_BADGE_RO = "border-hairline bg-subtle text-ink-secondary";
const TARGET_BADGE_RW = "border-ink-secondary bg-surface text-ink";
const TARGET_BADGE = "inline-flex items-center rounded-pill border px-1.5 text-[10.5px] font-medium leading-[1.5]";
const TARGET_CARD = "flex min-w-0 flex-col gap-1 rounded-[10px] border bg-surface px-3 py-2 text-left transition-[border-color,box-shadow] duration-[120ms] ease-out hover:border-line-strong";
const TARGET_CARD_ACTIVE = "border-ink shadow-[0_0_0_1px_var(--color-ink)]";
const TARGET_CARD_IDLE = "border-hairline";

function modeBadgeClass(mode: "ro" | "rw"): string {
  return `${TARGET_BADGE} ${mode === "ro" ? TARGET_BADGE_RO : TARGET_BADGE_RW}`;
}

function KindTabs({
  kind, teamDisabled, onSelect,
}: {
  kind: QuickLaunchKind;
  teamDisabled: boolean;
  onSelect: (kind: QuickLaunchKind) => void;
}) {
  return (
    <div class={SEG_CONTROL} role="tablist" aria-label="快捷启动目标类型">
      {(["bot", "team"] as const).map(value => {
        const disabled = value === "team" && teamDisabled;
        return (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={kind === value}
            data-quick-launch-kind={value}
            disabled={disabled}
            class={`${SEG_BTN} ${kind === value ? SEG_BTN_ACTIVE : SEG_BTN_IDLE}`}
            onClick={() => onSelect(value)}
          >
            {value === "bot" ? "Bot" : "Team"}
          </button>
        );
      })}
    </div>
  );
}

function TargetSection({
  state, targets, hasTeams, catalogLoading, onKind, onTarget, onReload,
}: {
  state: QuickLaunchState;
  targets: ReturnType<typeof declaredTargets>;
  hasTeams: boolean;
  catalogLoading: boolean;
  onKind: (kind: QuickLaunchKind) => void;
  onTarget: (name: string) => void;
  onReload: () => void;
}) {
  const teamDisabled = !hasTeams && state.kind !== "team";
  return (
    <section class="flex flex-col gap-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <KindTabs kind={state.kind} teamDisabled={teamDisabled} onSelect={onKind} />
        <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} onClick={onReload} title="刷新工作区清单">刷新清单</button>
      </div>
      {targets.length > 0 ? (
        <div class="grid grid-cols-2 gap-2" data-quick-launch-target-grid="true">
          {targets.map(entry => {
            const active = entry.name === state.targetName;
            return (
              <button
                key={entry.key}
                type="button"
                title={entry.tooltip}
                data-quick-launch-target={`${entry.kind}:${entry.name}`}
                data-quick-launch-target-card="true"
                aria-pressed={active}
                class={`${TARGET_CARD} ${active ? TARGET_CARD_ACTIVE : TARGET_CARD_IDLE}`}
                onClick={() => onTarget(entry.name)}
              >
                <span class="flex min-w-0 items-center justify-between gap-2">
                  <span class="flex min-w-0 items-center gap-1.5">
                    {entry.kind === "bot" ? <BotAvatar name={entry.name} state="static" size={20} /> : null}
                    <span class="truncate text-[13px] font-semibold text-ink">{entry.name}</span>
                  </span>
                  <span class={modeBadgeClass(entry.mode)} data-quick-launch-target-mode={entry.mode}>{entry.mode}</span>
                </span>
                <span class="min-w-0 truncate text-[11.5px] text-muted" title={entry.description.trim() || "无简介"}>
                  {entry.description.trim() || "未提供说明"}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p class="text-[12px] text-muted" data-quick-launch-target-empty="true">
          {catalogLoading ? "正在读取清单…" : state.kind === "bot" ? "该工作区尚未声明 Bot。" : "该工作区尚未声明 Team。"}
        </p>
      )}
    </section>
  );
}

function QuickLaunchDialog({
  session, workspaces, defaultWorkspace, onClose, onLaunched,
}: {
  session: QuickLaunchSession;
  workspaces: readonly string[];
  defaultWorkspace?: string | null;
  onClose: () => void;
  onLaunched: (token: number, result: QuickLaunchResponse) => void | Promise<void>;
}) {
  const form = useQuickLaunchForm({ token: session.token, prompt: session.prompt, onLaunched });
  const { state } = form;
  const catalogState = useWorkspaceCatalog(state.home);
  const catalog = catalogState.state.catalog;
  const botTargets = declaredTargets(catalog, "bot");
  const teamTargets = declaredTargets(catalog, "team");
  const targets = state.kind === "bot" ? botTargets : teamTargets;
  const teamCount = teamTargets.length;
  const targetMode = targetModeBadge(catalog, state.kind, state.targetName);
  const worktrees = catalogWorktreeOptions(catalog);
  const presets = catalogPresets(catalog);
  const launching = state.launchState.status === "launching";
  const ready = buildLaunchRequestBody(state) !== null;
  const canSubmit = ready && state.preview.status === "ready" && !launching;
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [autoBorrowed, setAutoBorrowed] = useState(false);

  const sourceWorkspaces = workspaces.includes(state.home)
    ? workspaces
    : [state.home, ...workspaces];

  useEffect(() => {
    if (autoBorrowed || session.prompt.target) return;
    if (catalogState.state.status !== "ready") return;
    if (state.home !== session.prompt.home) return;
    if (botTargets.length > 0 || teamTargets.length > 0) return;
    if (!defaultWorkspace || defaultWorkspace === state.home) return;
    setAutoBorrowed(true);
    form.setHome(defaultWorkspace);
  }, [autoBorrowed, session.prompt.target, session.prompt.home, catalogState.state.status, state.home, botTargets.length, teamTargets.length, defaultWorkspace]);

  useEffect(() => {
    let alive = true;
    void fetchTasks()
      .then(snapshot => {
        if (!alive) return;
        setTasks(snapshot.tasks.filter(task => task.status !== "done"));
      })
      .catch(() => { if (alive) setTasks([]); });
    return () => { alive = false; };
  }, []);

  const firstTargetName = targets[0]?.name ?? "";
  useEffect(() => {
    if (catalogState.state.status !== "ready" || state.targetName || !firstTargetName) return;
    form.update({ targetName: firstTargetName });
  }, [catalogState.state.status, state.targetName, firstTargetName]);

  useLayoutEffect(() => {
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
      <div class={`${MODAL_CARD} relative z-[61]`} role="dialog" aria-modal="true" aria-label="快捷启动">
        <header class="flex shrink-0 items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div class="flex min-w-0 flex-wrap items-center gap-2">
            <h2 class="m-0 text-[15px] font-semibold text-ink">快捷启动</h2>
            {sourceWorkspaces.length > 1 ? (
              <select
                aria-label="Bot 来源工作区"
                data-quick-launch-home="true"
                class="rounded-pill border border-hairline bg-subtle px-2.5 py-0.5 text-[11.5px] font-medium text-ink-secondary outline-none hover:border-line-strong focus:border-focus"
                value={state.home}
                onChange={event => form.setHome((event.currentTarget as HTMLSelectElement).value)}
              >
                {sourceWorkspaces.map(ws => (
                  <option key={ws} value={ws}>
                    {ws === defaultWorkspace ? `${baseName(ws)}（默认）` : baseName(ws)}
                  </option>
                ))}
              </select>
            ) : (
              <span
                class="min-w-0 truncate rounded-pill bg-subtle px-2 py-px text-[11.5px] font-medium text-ink-secondary"
                title={state.home}
              >
                {baseName(state.home)}
              </span>
            )}
            {state.home !== session.prompt.home ? (
              <span
                data-quick-launch-borrowed="true"
                class="rounded-pill border border-accent/25 bg-accent-soft px-2 py-px text-[10.5px] font-medium text-accent"
              >
                {state.home === defaultWorkspace ? "借用默认工作区 Bot" : "跨工作区 Bot"}
              </span>
            ) : null}
          </div>
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} aria-label="关闭快捷启动弹窗" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </header>
        <div class="min-h-0 flex-1 overflow-y-auto px-5 pb-4" data-quick-launch-scroll="true">
          <fieldset disabled={launching} class="m-0 flex flex-col gap-4 border-0 p-0">
            <p class="m-0 text-[11.5px] text-muted">
              {session.prompt.entry === "target" ? "从工作区目标出发，自动预检有效配置后启动" : "从目录出发，自动预检有效配置后启动"}
            </p>
            <TargetSection
              state={state}
              targets={targets}
              hasTeams={teamCount > 0}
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
              workspaces={workspaces}
              worktrees={worktrees}
              pickerOpen={state.pickerOpen}
              onCwd={cwd => form.update({ cwd })}
              onTogglePicker={form.togglePicker}
            />
            <section class="flex flex-col gap-1.5">
              <span class="text-[12px] font-semibold tracking-[0.03em] text-muted">
                初始任务 <span class="font-normal">（可选）</span>
              </span>
              <textarea
                class={`${SELECT_CONTROL} min-h-[58px] max-h-[200px] resize-y bg-subtle`}
                rows={2}
                data-quick-launch-task="true"
                value={state.task}
                placeholder="留空则直接打开交互终端；输入内容则异步派发任务…"
                onInput={event => form.update({ task: event.currentTarget.value })}
              />
            </section>
            <section class="flex flex-col gap-2">
              <button
                type="button"
                class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST} self-start`}
                data-quick-launch-advanced-toggle="true"
                aria-expanded={state.advancedOpen}
                onClick={form.toggleAdvanced}
              >
                <span>{state.advancedOpen ? "收起" : ""}高级选项（mode / launch / --task-id / --scope / --name）</span>
                <span>{state.advancedOpen ? "▾" : "▸"}</span>
              </button>
              <AdvancedSection state={state} presets={presets} tasks={tasks} targetMode={targetMode} onPatch={form.update} />
            </section>
          </fieldset>
        </div>
        <footer class="flex shrink-0 flex-col gap-2 border-t border-hairline bg-canvas-soft px-5 py-3">
          {state.launchState.status === "error" ? (
            <p class="text-[12px] text-danger" role="alert" data-quick-launch-error="true">{state.launchState.error}</p>
          ) : null}
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex min-w-0 flex-1 items-center gap-2">
              <PreflightBar state={state} />
            </div>
            <div class="flex items-center gap-2">
              <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} onClick={onClose}>取消</button>
              <button
                type="button"
                class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`}
                data-quick-launch-submit="true"
                disabled={!canSubmit}
                onClick={form.launch}
              >
                {launching ? "启动中…" : state.task.trim() ? "异步派发" : "启动终端"}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}

export function QuickLaunchModal({
  session, workspaces = [], defaultWorkspace = null, onClose, onLaunched,
}: {
  session: QuickLaunchSession | null;
  workspaces?: readonly string[];
  defaultWorkspace?: string | null;
  onClose: () => void;
  onLaunched: (token: number, result: QuickLaunchResponse) => void | Promise<void>;
}) {
  if (!session) return null;
  return (
    <QuickLaunchDialog
      key={session.token}
      session={session}
      workspaces={workspaces}
      defaultWorkspace={defaultWorkspace}
      onClose={onClose}
      onLaunched={onLaunched}
    />
  );
}
