import { useId, useLayoutEffect, useState } from "preact/hooks";
import {
  BTN_BASE, BTN_GHOST, BTN_SM, FIELD_CONTROL, FIELD_CONTROL_BASE,
} from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { Dot } from "../../shared/ui/Dot.js";
import { handlerKey, handlerWorkspaceLabels, type HandlerWorkspaceLabel } from "./model.js";
import type { TaskHandlerEntry } from "./types.js";
import { choiceKey, launchChoices, type HandlerChoice, type useHandlerPicker } from "./handler-choice.js";

const SELECT_CLASS = `${FIELD_CONTROL_BASE} ${FIELD_CONTROL} flex items-center justify-between gap-2 px-2.5 py-2 text-left text-[13px]`;
const LIST_CLASS = "mt-1 max-h-[min(320px,40vh)] divide-y divide-hairline overflow-y-auto overscroll-contain rounded-[9px] border border-control bg-surface p-1 shadow-float";
const OPTION_CLASS = "flex cursor-pointer scroll-mt-8 items-center justify-between gap-1.5 rounded-[5px] py-1.5 pr-2 pl-5 text-[13px] text-ink hover:bg-hover aria-selected:font-medium";
const DEFAULT_TAG = "shrink-0 rounded-[4px] border border-hairline bg-canvas px-[5px] text-[10px] leading-[1.5] text-muted";
const SESSION_LABELS: Record<TaskHandlerEntry["session"], string> = {
  resident: "常驻",
  "per-task": "按任务",
};

function WorkspaceLabel({ label, id }: { label?: HandlerWorkspaceLabel; id?: string }) {
  if (!label) return null;
  return (
    <span id={id} class="inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 align-middle font-medium text-ink-secondary [overflow-wrap:anywhere]">
      {label.name}
      {label.isDefault ? <span class={DEFAULT_TAG}>默认</span> : null}
      {label.path ? <code class="text-[11px] font-normal text-muted">({label.path})</code> : null}
    </span>
  );
}

function optionLabel(entry: TaskHandlerEntry) {
  return (
    <span class="min-w-0 [overflow-wrap:anywhere]">
      {entry.name} <small class="text-[11.5px] font-normal text-muted">({entry.mode} · {SESSION_LABELS[entry.session]})</small>
    </span>
  );
}

export function HandlerPicker({
  catalog, loading, error, selected, onSelect, onReload,
}: ReturnType<typeof useHandlerPicker>) {
  const [active, setActive] = useState<HandlerChoice | null>(null);
  const id = useId();
  const optionId = (key: string) => `${id}-${encodeURIComponent(key)}`;
  const activeKey = active ? choiceKey(active) : null;
  const open = activeKey !== null;
  const groups = catalog?.workspaces ?? [];
  const labels = handlerWorkspaceLabels(groups);
  const entries = groups.flatMap(launchChoices);
  const handlers = groups.flatMap(group => group.ownHandlers);
  const hasHandlers = entries.length > 0;
  const selectedKey = selected ? choiceKey(selected) : "";
  const initial = entries.find(entry => choiceKey(entry) === selectedKey) ?? entries[0];

  useLayoutEffect(() => {
    if (activeKey) document.getElementById(optionId(activeKey))?.scrollIntoView({ block: "nearest" });
  }, [activeKey]);

  function choose(entry: HandlerChoice) {
    onSelect(entry);
    setActive(null);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Tab") {
      setActive(null);
      return;
    }
    if (event.key === "Escape" && active) {
      event.preventDefault();
      event.stopPropagation();
      setActive(null);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (active) choose(active);
      else setActive(initial);
      return;
    }
    const index = entries.findIndex(entry => choiceKey(entry) === (activeKey ?? selectedKey));
    const last = entries.length - 1;
    const moves: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: last };
    if (!Object.hasOwn(moves, event.key)) return;
    event.preventDefault();
    setActive(entries[Math.min(last, Math.max(0, moves[event.key]))]);
  }

  function renderOption(choice: HandlerChoice) {
    const { entry, cwd } = choice;
    const key = choiceKey(choice);
    const chosen = key === selectedKey;
    return (
      <div
        key={key}
        id={optionId(key)}
        role="option"
        aria-selected={chosen}
        data-handler-option={key}
        data-handler-cwd={cwd}
        class={`${OPTION_CLASS} ${key === activeKey ? "bg-hover" : ""}`}
        onClick={() => choose(choice)}
      >
        {optionLabel(entry)}
        {cwd !== entry.workspace ? <span class="break-all text-[11px] text-muted">借用自 {entry.workspace}</span> : null}
        {chosen ? <Icon name="check" class="text-accent" /> : null}
      </div>
    );
  }

  return (
    <section class="flex flex-col gap-1.5" data-task-handler-picker="true">
      <div class="flex items-center justify-between gap-2">
        <label id={`${id}-label`} for={id} class="text-[12px] font-medium text-ink-secondary">
          目标 Handler
        </label>
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
          disabled={loading}
          onClick={() => {
            setActive(null);
            onReload();
          }}
          title="重新扫描已注册工作区"
        >
          <Icon name="refresh" size={12} /><span>刷新</span>
        </button>
      </div>
      {catalog?.instances?.length ? (
        <div class="flex max-h-[min(240px,30vh)] flex-col gap-1.5 overflow-y-auto overscroll-contain">
          {catalog.instances.map(instance => {
            const { terminalId, cwd, workspace, name, status } = instance;
            const entry = handlers.find(item => handlerKey(item) === handlerKey(instance));
            if (!entry) return null;
            const chosen = selected?.terminalId === terminalId;
            const working = status === "working";
            return (
              <button
                key={terminalId} type="button" disabled={loading} aria-pressed={chosen} data-handler-terminal={terminalId}
                class={`flex w-full shrink-0 flex-col gap-1 rounded-md border px-3 py-2 text-left text-[12px] ${chosen
                  ? "border-accent bg-accent-soft" : "border-hairline bg-surface hover:bg-hover"}`}
                onClick={() => choose({ entry, cwd, terminalId })}
              >
                <span class="flex w-full flex-wrap items-center gap-2">
                  <Dot tone={working ? "working" : "ok"} />
                  <strong class="break-all text-ink">{name}</strong>
                  <code class="text-muted">{terminalId}</code>
                  <span class="ml-auto text-ink-secondary">{working ? "工作中" : status === "idle" || status === "done" ? "空闲" : status}</span>
                  {chosen ? <Icon name="check" class="text-accent" /> : null}
                </span>
                {cwd !== workspace ? <span class="break-all text-muted">借用自 {workspace}</span> : null}
                <code class="break-all text-[11px] text-muted">{cwd}</code>
              </button>
            );
          })}
        </div>
      ) : null}
      <div>
        <button
          type="button"
          role="combobox"
          id={id}
          data-task-handler-select="true"
          class={SELECT_CLASS}
          value={selectedKey}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-hint`}
          aria-expanded={open}
          aria-controls={open ? `${id}-list` : undefined}
          aria-activedescendant={activeKey ? optionId(activeKey) : undefined}
          onKeyDown={onKeyDown}
          disabled={loading || !hasHandlers}
          onClick={event => {
            event.currentTarget.focus();
            setActive(open ? null : initial);
          }}
          onBlur={() => setActive(null)}
        >
          <span class="shrink-0 text-accent">+ 启动新 Handler</span>
          {selected && !selected.terminalId ? optionLabel(selected.entry) : null}
          <Icon name="chevronDown" class={open ? "rotate-180" : ""} />
        </button>
        {open ? (
          <div
            id={`${id}-list`}
            role="listbox"
            aria-labelledby={`${id}-label`}
            class={LIST_CLASS}
            onMouseDown={event => event.preventDefault()}
          >
            {groups.map((group, index) => {
              const labelId = `${id}-workspace-${index}`;
              return (
                <div
                  key={group.path}
                  role="group"
                  aria-labelledby={labelId}
                  class="py-1"
                  data-task-handler-group={group.isDefault ? "default" : "other"}
                  data-handler-workspace={group.path}
                >
                  <div class="px-2 py-1 text-[12px]"><WorkspaceLabel id={labelId} label={labels.get(group.path)} /></div>
                  {launchChoices(group).map(renderOption)}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
      <p id={`${id}-hint`} class="m-0 text-[11.5px] leading-snug text-muted" data-task-handler-hint="true">
        {selected ? (
          <>
            <WorkspaceLabel label={labels.get(selected.entry.workspace)} />
            {selected.cwd !== selected.entry.workspace ? ` → ${selected.cwd}` : ""}
            {selected.entry.description ? ` · ${selected.entry.description}` : ""}
            {selected.entry.capabilities.length > 0 ? ` · ${selected.entry.capabilities.join(" / ")}` : ""}
          </>
        ) : loading ? (
          "正在扫描已注册工作区的 Handler…"
        ) : hasHandlers ? (
          "请选择在线实例或启动新 Handler。"
        ) : error ? null : (
          "已注册工作区没有可用的 Handler。请配置 taskHandler 后刷新。"
        )}
      </p>
      {error ? (
        <p class="m-0 rounded-sm border border-danger-border bg-danger-soft px-3 py-1.5 text-[12px] text-danger" role="alert">
          读取 Handler 目录失败：{error}
        </p>
      ) : null}
      {catalog?.issues?.length ? (
        <p class="m-0 text-[11px] text-attention" role="status">
          {catalog.issues.length} 个工作区声明无法读取：{catalog.issues[0].message}
        </p>
      ) : null}
    </section>
  );
}
