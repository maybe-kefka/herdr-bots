import { Icon } from "../../shared/ui/Icon.js";
import type { BoardField, BoardItem } from "../../entities/ask-item/types.js";
import { fieldDraftValue, toggleMultiSelection, type DraftMap, type ErrorMap } from "./model.js";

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
      class="ask-form"
      noValidate
      onSubmit={event => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div class="form-fields-stack">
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
      <div class="form-footer-bar">
        <div class="form-footer-meta">
          <span class="dot working" />
          <span>提交后回传至终端</span>
          <code class="form-reply-code">{item.replyTo || "-"}</code>
        </div>
        <div class="form-footer-actions">
          <button type="button" class="btn btn-ghost btn-sm" onClick={() => onOpenTerminal(item.replyTo)}>
            <Icon name="terminal" size={13} /><span>查看终端</span>
          </button>
          <button type="submit" class="btn btn-primary">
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
  const labelRow = field.type === "boolean" ? null : (
    <div class="field-label-row">
      <label class="field-label" for={fieldId}>
        {field.label || field.name}
        {field.required ? <span class="field-req" aria-label="必填">*</span> : null}
      </label>
    </div>
  );
  let control;
  if (field.type === "select") {
    control = (
      <div class="select-wrap">
        <select
          id={fieldId}
          class="select-control"
          value={typeof value === "string" ? value : ""}
          onChange={event => onValueChange(event.currentTarget.value)}
        >
          <option value="">请选择一项…</option>
          {(field.options ?? []).map(option => <option value={option} key={option}>{option}</option>)}
        </select>
        <span class="select-chevron" aria-hidden="true"><Icon name="chevronDown" size={14} /></span>
      </div>
    );
  } else if (field.type === "multiselect") {
    const values = Array.isArray(value) ? value : [];
    control = (
      <div class="multi-grid" role="group" aria-label={field.label || field.name}>
        {(field.options ?? []).map(option => {
          const checked = values.includes(option);
          return (
            <label class={`multi-option${checked ? " checked" : ""}`} key={option}>
              <input
                class="multi-native-cb"
                type="checkbox"
                checked={checked}
                value={option}
                onChange={event => onToggleMulti(option, event.currentTarget.checked, value)}
              />
              <span class="multi-check-box" aria-hidden="true"><Icon name="check" size={11} /></span>
              <span class="multi-option-text">{option}</span>
            </label>
          );
        })}
      </div>
    );
  } else if (field.type === "boolean") {
    const checked = Boolean(value);
    control = (
      <label class={`bool-row${checked ? " is-on" : ""}`} for={fieldId}>
        <span class="bool-row-text">
          {field.label || field.name}
          {field.required ? <span class="field-req" aria-label="必填">*</span> : null}
        </span>
        <span class="toggle-switch">
          <input
            id={fieldId}
            type="checkbox"
            checked={checked}
            onChange={event => onValueChange(event.currentTarget.checked)}
          />
          <span class="toggle-track" />
        </span>
      </label>
    );
  } else if (field.type === "textarea") {
    control = (
      <textarea
        id={fieldId}
        class="textarea-control"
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
        class="input-control"
        value={typeof value === "string" ? value : ""}
        onInput={event => onTextChange(event.currentTarget.value)}
      />
    );
  }
  return (
    <div class={`field-group${error ? " has-error" : ""}`}>
      {labelRow}
      {control}
      {error ? (
        <div class="field-error"><Icon name="alert" size={13} /><span>{error}</span></div>
      ) : null}
    </div>
  );
}
