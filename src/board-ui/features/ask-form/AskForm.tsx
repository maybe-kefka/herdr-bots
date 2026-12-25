import { BTN_BASE, BTN_GHOST, BTN_PRIMARY, BTN_SM, FIELD_CONTROL, FIELD_CONTROL_BASE, FIELD_CONTROL_ERROR, TOGGLE_TRACK } from "../../shared/ui/classes.js";
import { Dot } from "../../shared/ui/Dot.js";
import { Icon } from "../../shared/ui/Icon.js";
import type { BoardField, BoardItem } from "../../entities/ask-item/types.js";
import { fieldDraftValue, toggleMultiSelection, type DraftMap, type ErrorMap } from "./model.js";

const MULTI_OPTION_BASE = "relative inline-flex cursor-pointer items-center gap-2 rounded-lg border px-[11px] py-[7px] text-[13px] select-none transition-[border-color,background-color,color,box-shadow] duration-[140ms] ease-out focus-within:border-focus focus-within:shadow-[0_0_0_3px_var(--color-focus-ring)]";
const MULTI_OPTION_IDLE = "border-control bg-surface text-ink-secondary hover:border-line-strong hover:bg-hover hover:text-ink";
const MULTI_OPTION_CHECKED = "border-[color-mix(in_srgb,var(--color-accent)_45%,var(--color-hairline))] bg-accent-soft text-ink";
const MULTI_CHECK_BOX = "inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-[4px] border border-line-strong bg-surface text-transparent transition-[background-color,border-color,color] duration-[140ms] ease-out peer-checked:border-accent peer-checked:bg-accent peer-checked:text-accent-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus";
const BOOL_ROW_BASE = "flex cursor-pointer items-center justify-between gap-4 rounded-lg border px-[14px] py-[11px] transition-[border-color,background-color,box-shadow] duration-[140ms] ease-out focus-within:border-focus focus-within:shadow-[0_0_0_3px_var(--color-focus-ring)]";
const BOOL_ROW_IDLE = "border-control bg-subtle hover:border-line-strong";
const BOOL_ROW_ON = "border-[color-mix(in_srgb,var(--color-accent)_32%,var(--color-hairline))] bg-[color-mix(in_srgb,var(--color-accent-soft)_55%,var(--color-surface))]";
const FIELD_GROUP_ERROR_FOCUS = "focus:shadow-[0_0_0_3px_rgba(185,28,28,0.14)]";

export function AskForm({
  item,
  draft,
  errors,
  onTextChange,
  onValueChange,
  onSubmit,
  onOpenTerminal,
}: {
  item: BoardItem;
  draft: DraftMap;
  errors: ErrorMap;
  onTextChange: (fieldName: string, value: string) => void;
  onValueChange: (fieldName: string, value: unknown) => void;
  onSubmit: () => void;
  onOpenTerminal: (idOrName: string | null) => void;
}) {
  const fields = item.fields ?? [];
  return (
    <form
      class="flex flex-col gap-6"
      noValidate
      onSubmit={event => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div class="flex flex-col gap-5">
        {fields.map((field, index) => (
          <FieldControl
            key={field.name}
            itemId={item.id}
            index={index}
            field={field}
            value={fieldDraftValue(field, draft)}
            error={errors[field.name]}
            onTextChange={value => onTextChange(field.name, value)}
            onValueChange={value => onValueChange(field.name, value)}
            onToggleMulti={(option, checked, current) => onValueChange(field.name, toggleMultiSelection(current, option, checked))}
          />
        ))}
      </div>
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-[18px]">
        <div class="inline-flex items-center gap-[7px] text-[12.5px] text-muted">
          <Dot tone="working" />
          <span>提交后回传至终端</span>
          <code class="rounded-[4px] border border-hairline bg-subtle px-1.5 py-px font-mono text-[12px] text-ink">{item.replyTo || "-"}</code>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} onClick={() => onOpenTerminal(item.replyTo)}>
            <Icon name="terminal" size={13} /><span>查看终端</span>
          </button>
          <button type="submit" class={`${BTN_BASE} ${BTN_PRIMARY}`}>
            <Icon name="send" size={14} /><span>提交回答并回传</span>
          </button>
        </div>
      </div>
    </form>
  );
}

function FieldControl({
  itemId,
  index,
  field,
  value,
  error,
  onTextChange,
  onValueChange,
  onToggleMulti,
}: {
  itemId: string;
  index: number;
  field: BoardField;
  value: unknown;
  error?: string;
  onTextChange: (value: string) => void;
  onValueChange: (value: unknown) => void;
  onToggleMulti: (option: string, checked: boolean, current: unknown) => void;
}) {
  const fieldId = `f-${itemId}-${index}`;
  const controlTone = error ? `${FIELD_CONTROL_BASE} ${FIELD_CONTROL_ERROR} ${FIELD_GROUP_ERROR_FOCUS}` : `${FIELD_CONTROL_BASE} ${FIELD_CONTROL}`;
  const labelRow = field.type === "boolean" ? null : (
    <div class="flex items-baseline justify-between gap-2">
      <label class="text-[13px] font-[550] tracking-[-0.005em] text-ink" for={fieldId}>
        {field.label || field.name}
        {field.required ? <span class="ml-1 font-semibold text-danger" aria-label="必填">*</span> : null}
      </label>
    </div>
  );
  let control;
  if (field.type === "select") {
    control = (
      <div class="relative block">
        <select
          id={fieldId}
          class={`${controlTone} cursor-pointer appearance-none pr-[34px]`}
          value={typeof value === "string" ? value : ""}
          onChange={event => onValueChange(event.currentTarget.value)}
        >
          <option value="">请选择一项…</option>
          {(field.options ?? []).map(option => <option value={option} key={option}>{option}</option>)}
        </select>
        <span class="pointer-events-none absolute top-1/2 right-[11px] inline-flex -translate-y-1/2 items-center text-muted" aria-hidden="true"><Icon name="chevronDown" size={14} /></span>
      </div>
    );
  } else if (field.type === "multiselect") {
    const values = Array.isArray(value) ? value : [];
    const gridClass = error
      ? "flex flex-wrap gap-2 rounded-lg border border-danger-border bg-[color-mix(in_srgb,var(--color-danger-soft)_40%,transparent)] p-2"
      : "flex flex-wrap gap-2";
    control = (
      <div class={gridClass} role="group" aria-label={field.label || field.name}>
        {(field.options ?? []).map(option => {
          const checked = values.includes(option);
          return (
            <label class={`${MULTI_OPTION_BASE} ${checked ? MULTI_OPTION_CHECKED : MULTI_OPTION_IDLE}`} key={option}>
              <input
                class="peer absolute m-0 h-px w-px opacity-0"
                type="checkbox"
                checked={checked}
                value={option}
                onChange={event => onToggleMulti(option, event.currentTarget.checked, value)}
              />
              <span class={MULTI_CHECK_BOX} aria-hidden="true"><Icon name="check" size={11} /></span>
              <span>{option}</span>
            </label>
          );
        })}
      </div>
    );
  } else if (field.type === "boolean") {
    const checked = Boolean(value);
    control = (
      <label class={`${BOOL_ROW_BASE} ${checked ? BOOL_ROW_ON : BOOL_ROW_IDLE}`} for={fieldId}>
        <span class="text-[13.5px] font-medium text-ink">
          {field.label || field.name}
          {field.required ? <span class="ml-1 font-semibold text-danger" aria-label="必填">*</span> : null}
        </span>
        <span class="relative h-5 w-9 shrink-0">
          <input
            id={fieldId}
            class="peer absolute h-0 w-0 opacity-0"
            type="checkbox"
            checked={checked}
            onChange={event => onValueChange(event.currentTarget.checked)}
          />
          <span class={TOGGLE_TRACK} />
        </span>
      </label>
    );
  } else if (field.type === "textarea") {
    control = (
      <textarea
        id={fieldId}
        class={`${controlTone} min-h-[92px] resize-y leading-[1.6]`}
        value={typeof value === "string" ? value : ""}
        placeholder="输入补充说明…"
        onInput={event => onTextChange(event.currentTarget.value)}
      />
    );
  } else {
    control = (
      <input
        id={fieldId}
        type="text"
        class={controlTone}
        value={typeof value === "string" ? value : ""}
        onInput={event => onTextChange(event.currentTarget.value)}
      />
    );
  }
  return (
    <div class="flex flex-col gap-[7px]">
      {labelRow}
      {control}
      {error ? (
        <div class="mt-px inline-flex items-center gap-[5px] text-[12px] text-danger"><Icon name="alert" size={13} /><span>{error}</span></div>
      ) : null}
    </div>
  );
}
