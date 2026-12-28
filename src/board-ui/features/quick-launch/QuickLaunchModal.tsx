import { useEffect, useState } from "preact/hooks";
import {
  fetchTasksSnapshot, type BoardTaskSummary, type LaunchPreviewResponse, type QuickLaunchResponse,
} from "../../shared/api/endpoints.js";
import { baseName } from "../../shared/lib/path.js";
import { BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM, FIELD_CONTROL, SEG_BTN, SEG_BTN_ACTIVE, SEG_BTN_IDLE, SEG_CONTROL } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { catalogPresets, catalogWorktreeOptions } from "../../entities/workspace-catalog/model.js";
import { useWorkspaceCatalog } from "../../entities/workspace-catalog/useWorkspaceCatalog.js";
import { DirectoryPicker } from "./DirectoryPicker.js";
import {
  buildLaunchRequestBody, declaredTargets, formatPreviewSummary, targetModeBadge,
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
const TARGET_CARD = "flex min-w-0 flex-col gap-1 rounded-[10px] border bg-surface px-3 py-2 text-left transition-[border-color,box-shadow] duration-[120ms] ease-out hover:border-line-strong";
const TARGET_CARD_ACTIVE = "border-ink shadow-[0_0_0_1px_var(--color-ink)]";
const TARGET_CARD_IDLE = "border-hairline";

function modeBadgeClass(mode: "ro" | "rw"): string {
  return `${TARGET_BADGE} ${mode === "ro" ? TARGET_BADGE_RO : TARGET_BADGE_RW}`;
}

function previewTitle(summary: LaunchPreviewResponse): string {
  const target = summary.kind === "bot"
    ? `Bot ${summary.bot ?? "-"}`
    : `Team ${summary.team ?? "-"}${summary.role ? ` / ${summary.role}` : ""}`;
  return [
    `目标 ${target}`,
    `cli ${summary.cli}`,
    `preset ${summary.launchPreset ?? summary.matchedBy ?? "-"}`,
    `model ${summary.model ?? summary.provider ?? "-"}`,
    `mode ${summary.mode}`,
    `trust ${summary.trust}`,
    `cwd ${summary.cwd}`,
    ...(summary.name ? [`name ${summary.name}`] : []),
    ...(summary.scope ? [`scope ${summary.scope}`] : []),
  ].join("\n");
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
                  <span class="truncate text-[13px] font-semibold text-ink">{entry.name}</span>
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
      <div class="flex items-center justify-between gap-2">
        <span class="text-[12px] font-semibold tracking-[0.03em] text-muted">工作目录</span>
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
          data-quick-launch-picker-toggle="true"
          aria-expanded={pickerOpen}
          onClick={onTogglePicker}
        >
          {pickerOpen ? "收起目录" : "选择子目录"}
        </button>
      </div>
      <div class="flex items-center justify-between gap-2 rounded-[10px] border border-hairline bg-subtle px-3 py-2">
        <span
          class="min-w-0 truncate font-mono text-[12.5px] text-ink"
          data-quick-launch-cwd="true"
          title={state.cwd}
        >{state.cwd}</span>
        <span class="shrink-0 font-mono text-[11px] text-muted">cwd</span>
      </div>
      {worktrees.length > 1 ? (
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
                <span>{option.kind === "root" ? "工作区根" : `⎇ ${option.label}`}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      {pickerOpen ? (
        <DirectoryPicker
          home={state.prompt.home}
          currentCwd={state.cwd}
          onSelect={cwd => { onCwd(cwd); onTogglePicker(); }}
        />
      ) : null}
    </section>
  );
}

function AdvancedSection({
  state, presets, tasks, targetMode, onPatch,
}: {
  state: QuickLaunchState;
  presets: readonly string[];
  tasks: readonly BoardTaskSummary[];
  targetMode: "ro" | "rw" | null;
  onPatch: (patch: {
    mode?: QuickLaunchState["mode"];
    launch?: string;
    taskId?: string;
    scope?: string;
    name?: string;
  }) => void;
}) {
  if (!state.advancedOpen) return null;
  const knownTask = state.taskId ? tasks.some(task => task.id === state.taskId) : false;
  return (
    <section class="grid grid-cols-2 gap-3 rounded-[10px] border border-hairline bg-subtle p-3">
      <label class={FIELD_LABEL}>
        <span>权限 (mode)</span>
        <select
          class={SELECT_CONTROL}
          data-quick-launch-mode="true"
          value={state.mode}
          onChange={event => onPatch({ mode: event.currentTarget.value as QuickLaunchState["mode"] })}
        >
          <option value="">默认{targetMode ? ` (${targetMode})` : ""}</option>
          <option value="ro">ro</option>
          <option value="rw" disabled={targetMode === "ro"}>rw</option>
        </select>
      </label>
      <label class={FIELD_LABEL}>
        <span>启动预设 (launch)</span>
        <select
          class={SELECT_CONTROL}
          data-quick-launch-launch="true"
          value={state.launch}
          onChange={event => onPatch({ launch: event.currentTarget.value })}
        >
          <option value="">默认</option>
          {presets.map(name => <option key={name} value={name}>{name}</option>)}
          {state.launch && !presets.includes(state.launch) ? <option value={state.launch}>{state.launch}</option> : null}
        </select>
      </label>
      <label class={FIELD_LABEL}>
        <span>绑定任务 (--task-id)</span>
        <select
          class={SELECT_CONTROL}
          data-quick-launch-task-id="true"
          value={state.taskId}
          onChange={event => onPatch({ taskId: event.currentTarget.value })}
        >
          <option value="">不绑定</option>
          {tasks.map(task => (
            <option key={task.id} value={task.id}>{task.id} · {task.title.slice(0, 18)}</option>
          ))}
          {state.taskId && !knownTask ? <option value={state.taskId}>{state.taskId}</option> : null}
        </select>
      </label>
      <label class={FIELD_LABEL}>
        <span>Scope (--scope)</span>
        <input
          class={SELECT_CONTROL}
          type="text"
          data-quick-launch-scope="true"
          value={state.scope}
          placeholder="如 receipt"
          onInput={event => onPatch({ scope: event.currentTarget.value })}
        />
      </label>
      <label class={`${FIELD_LABEL} col-span-2`}>
        <span>终端名 (--name)</span>
        <input
          class={SELECT_CONTROL}
          type="text"
          data-quick-launch-name="true"
          value={state.name}
          placeholder="可选，小写字母数字"
          onInput={event => onPatch({ name: event.currentTarget.value })}
        />
      </label>
    </section>
  );
}

function PreflightBar({ state }: { state: QuickLaunchState }) {
  const { preview } = state;
  if (preview.status === "ready" && preview.summary) {
    const summary = preview.summary;
    const line = formatPreviewSummary(summary, state.taskId);
    return (
      <div
        class="flex min-w-0 items-center gap-2"
        data-quick-launch-preview="ready"
        data-quick-launch-preview-cwd={summary.cwd}
        title={previewTitle(summary)}
      >
        <span class="h-[7px] w-[7px] shrink-0 rounded-full bg-ok" />
        <span class="min-w-0 truncate font-mono text-[11.5px] text-ink-secondary" data-quick-launch-preflight-line="true">{line}</span>
      </div>
    );
  }
  if (preview.status === "error") {
    return (
      <p class="min-w-0 text-[12px] text-danger" role="alert" data-quick-launch-preview="error">
        {preview.error ?? "预检失败"}
      </p>
    );
  }
  if (preview.status === "loading" || buildLaunchRequestBody(state) !== null) {
    return <span class="text-[11.5px] text-muted" role="status" data-quick-launch-preview="loading">正在预检…</span>;
  }
  return <span class="text-[11.5px] text-muted" data-quick-launch-preview="idle">选择目标后自动预检</span>;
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
  const teamCount = declaredTargets(catalog, "team").length;
  const targetMode = targetModeBadge(catalog, state.kind, state.targetName);
  const worktrees = catalogWorktreeOptions(catalog);
  const presets = catalogPresets(catalog);
  const launching = state.launchState.status === "launching";
  const ready = buildLaunchRequestBody(state) !== null;
  const canSubmit = ready && state.preview.status === "ready" && !launching;
  const [tasks, setTasks] = useState<BoardTaskSummary[]>([]);

  useEffect(() => {
    let alive = true;
    void fetchTasksSnapshot()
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
      <div class={`${MODAL_CARD} relative z-[61]`} role="dialog" aria-modal="true" aria-label="快捷启动">
        <header class="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div class="flex min-w-0 items-center gap-2.5">
            <h2 class="m-0 text-[15px] font-semibold text-ink">快捷启动</h2>
            <span
              class="min-w-0 truncate rounded-pill bg-subtle px-2 py-px text-[11.5px] font-medium text-ink-secondary"
              title={session.prompt.home}
            >
              {baseName(session.prompt.home)}
            </span>
          </div>
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} aria-label="关闭快捷启动弹窗" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </header>
        <fieldset disabled={launching} class="m-0 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-0 px-5 pb-4">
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
              class={`${SELECT_CONTROL} min-h-[58px] resize-none bg-subtle`}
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
        <footer class="flex flex-col gap-2 border-t border-hairline bg-canvas-soft px-5 py-3">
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
  session, onClose, onLaunched,
}: {
  session: QuickLaunchSession | null;
  onClose: () => void;
  onLaunched: (token: number, result: QuickLaunchResponse) => void | Promise<void>;
}) {
  if (!session) return null;
  return <QuickLaunchDialog key={session.token} session={session} onClose={onClose} onLaunched={onLaunched} />;
}
