import type { LaunchPreviewResponse, TaskRecord } from "../../shared/api/endpoints.js";
import { baseName } from "../../shared/lib/path.js";
import { BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM, FIELD_CONTROL } from "../../shared/ui/classes.js";
import type { catalogWorktreeOptions } from "../../entities/workspace-catalog/model.js";
import { DirectoryPicker } from "./DirectoryPicker.js";
import {
  buildLaunchRequestBody, formatPreviewSummary, type QuickLaunchState,
} from "./model.js";

const FIELD_LABEL = "flex flex-col gap-1 text-[12px] font-medium text-ink-secondary";
const SELECT_CONTROL = `${FIELD_CONTROL} px-2.5 py-1.5 text-[12.5px]`;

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

function resolveCwdWorkspace(cwd: string, home: string, workspaces: readonly string[]): string {
  const norm = (value: string) => value.replace(/[\\/]+$/, "");
  const target = norm(cwd);
  let best: string | null = null;
  for (const ws of workspaces) {
    const root = norm(ws);
    if (target === root || target.startsWith(`${root}/`) || target.startsWith(`${root}\\`)) {
      if (!best || root.length > norm(best).length) best = ws;
    }
  }
  return best ?? home;
}

export function CwdSection({
  state, workspaces, worktrees, pickerOpen, onCwd, onTogglePicker,
}: {
  state: QuickLaunchState;
  workspaces: readonly string[];
  worktrees: ReturnType<typeof catalogWorktreeOptions>;
  pickerOpen: boolean;
  onCwd: (cwd: string) => void;
  onTogglePicker: () => void;
}) {
  const allWorkspaces = workspaces.includes(state.prompt.home)
    ? workspaces
    : [state.prompt.home, ...workspaces];
  const cwdWorkspace = resolveCwdWorkspace(state.cwd, state.prompt.home, allWorkspaces);
  const crossWorkspace = cwdWorkspace !== state.prompt.home;
  return (
    <section class="flex flex-col gap-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="text-[12px] font-semibold tracking-[0.03em] text-muted">工作目录</span>
          {crossWorkspace ? (
            <span
              data-quick-launch-cross-workspace="true"
              class="rounded-pill border border-accent/25 bg-accent-soft px-1.5 py-px text-[10.5px] font-medium text-accent"
            >
              跨工作区
            </span>
          ) : null}
        </div>
        <div class="flex items-center gap-1.5">
          {allWorkspaces.length > 1 ? (
            <select
              aria-label="运行目录所属工作区"
              data-quick-launch-cwd-workspace="true"
              class="rounded-[6px] border border-hairline bg-surface px-2 py-1 text-[11.5px] text-ink-secondary outline-none hover:border-line-strong focus:border-focus"
              value={cwdWorkspace}
              onChange={event => onCwd((event.currentTarget as HTMLSelectElement).value)}
            >
              {allWorkspaces.map(ws => (
                <option key={ws} value={ws}>
                  {ws === state.prompt.home ? `${baseName(ws)}（当前）` : baseName(ws)}
                </option>
              ))}
            </select>
          ) : null}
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
      </div>
      <div class="flex items-center justify-between gap-2 rounded-[10px] border border-hairline bg-subtle px-3 py-2">
        <span
          class="min-w-0 truncate font-mono text-[12.5px] text-ink"
          data-quick-launch-cwd="true"
          title={state.cwd}
        >{state.cwd}</span>
        <span class="shrink-0 font-mono text-[11px] text-muted">cwd</span>
      </div>
      {!crossWorkspace && worktrees.length > 1 ? (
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
          home={cwdWorkspace}
          currentCwd={state.cwd}
          onSelect={cwd => { onCwd(cwd); onTogglePicker(); }}
        />
      ) : null}
    </section>
  );
}

export function AdvancedSection({
  state, presets, tasks, targetMode, onPatch,
}: {
  state: QuickLaunchState;
  presets: readonly string[];
  tasks: readonly TaskRecord[];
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

export function PreflightBar({ state }: { state: QuickLaunchState }) {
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
