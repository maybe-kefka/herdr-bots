import { BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM } from "../../shared/ui/classes.js";
import type { WorkspaceTab } from "../../entities/ask-item/types.js";

const TAB_ACTIVE = "bg-subtle font-semibold text-ink";
const TAB_IDLE = "bg-transparent text-muted hover:text-ink";
const SCOPE_TRACK = "relative h-[17px] w-[30px] rounded-pill bg-line-strong transition-[background-color] duration-150 ease-out after:absolute after:top-[2px] after:left-[2px] after:h-[13px] after:w-[13px] after:rounded-full after:bg-white after:shadow-[0_1px_2px_rgba(15,23,42,0.2)] after:transition-transform after:duration-150 after:ease-out peer-checked:bg-ink-secondary peer-checked:after:translate-x-[13px] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus";

export function WorkspaceTabs({
  tab,
  terminalCount,
  onChange,
}: {
  tab: WorkspaceTab;
  terminalCount: number;
  onChange: (tab: WorkspaceTab) => void;
}) {
  const tabs: Array<{ key: WorkspaceTab; label: string; title?: string }> = [
    { key: "assets", label: "Bots & Teams" },
    { key: "files", label: "文件", title: "工作区文件" },
    { key: "runs", label: "Teams / Run" },
  ];
  return (
    <div class="flex min-w-0 items-center gap-1" role="tablist" aria-label="工作区视图">
      {tabs.map(({ key, label, title }) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={tab === key}
          data-workspace-tab={key}
          title={title}
          class={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-pill border-0 px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-[120ms] ease-out ${tab === key ? TAB_ACTIVE : TAB_IDLE}`}
          onClick={() => onChange(key)}
        >
          <span>{label}</span>
          {key === "runs" && terminalCount > 0 ? <span class="font-mono text-[11px] text-muted">· {terminalCount}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function WorkspaceHeaderActions({
  isDefault,
  onSetDefault,
  onLaunch,
}: {
  isDefault: boolean;
  onSetDefault: () => void;
  onLaunch: () => void;
}) {
  return (
    <>
      {!isDefault ? (
        <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} data-header-action="default" onClick={onSetDefault}>
          设为默认
        </button>
      ) : null}
      <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`} data-header-action="launch" onClick={onLaunch}>
        ＋ 启动会话
      </button>
    </>
  );
}

export function TerminalScopeToggle({
  scopeAll,
  onScopeAllChange,
}: {
  scopeAll: boolean;
  onScopeAllChange: (next: boolean) => void;
}) {
  return (
    <label class="inline-flex cursor-pointer items-center gap-[7px] text-[12.5px] text-ink-secondary select-none" title="切换仅已注册工作区或本机全部终端">
      <input
        type="checkbox"
        class="peer absolute h-px w-px opacity-0"
        data-terminal-scope-all="true"
        checked={scopeAll}
        onChange={event => onScopeAllChange(event.currentTarget.checked)}
      />
      <span class={SCOPE_TRACK} aria-hidden="true" />
      <span>显示全部 hc 终端</span>
    </label>
  );
}
