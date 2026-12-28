import type { BoardField } from "../../entities/ask-item/types.js";
import {
  fieldDraftValue, toggleMultiSelection, type DraftMap, type ErrorMap,
} from "../../entities/ask-item/model.js";
import { FIELD_CONTROL, FIELD_CONTROL_BASE, FIELD_CONTROL_ERROR } from "../../shared/ui/classes.js";

const MULTI_OPTION = "inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border px-2.5 py-1 text-[12.5px]";
const MULTI_IDLE = "border-control bg-surface text-ink-secondary";
const MULTI_ON = "border-accent/50 bg-accent-soft text-ink";
const BOOL_ROW = "flex cursor-pointer items-center justify-between gap-3 rounded-[7px] border border-control bg-subtle px-2.5 py-1.5 text-[12.5px] text-ink";

export function TaskAskFields({
  fields,
  draft,
  errors,
  onChange,
}: {
  fields: BoardField[];
  draft: DraftMap;
  errors: ErrorMap;
  onChange: (name: string, value: unknown) => void;
}) {
  return (
    <div class="flex flex-col gap-2.5" data-task-ask-fields="true">
      {fields.map(field => {
        const value = fieldDraftValue(field, draft);
        const error = errors[field.name];
        const controlClass = error ? `${FIELD_CONTROL_BASE} ${FIELD_CONTROL_ERROR}` : `${FIELD_CONTROL_BASE} ${FIELD_CONTROL}`;
        const label = (
          <span class="text-[12px] font-medium text-ink-secondary">
            {field.label || field.name}
            {field.required ? <span class="ml-0.5 text-danger" aria-label="必填">*</span> : null}
          </span>
        );
        if (field.type === "boolean") {
          return (
            <label key={field.name} class={BOOL_ROW}>
              {label}
              <input
                type="checkbox"
                data-task-ask-field={field.name}
                checked={Boolean(value)}
                onChange={event => onChange(field.name, event.currentTarget.checked)}
              />
            </label>
          );
        }
        if (field.type === "multiselect") {
          const selected = Array.isArray(value) ? value : [];
          return (
            <div key={field.name} class="flex flex-col gap-1">
              {label}
              <div class="flex flex-wrap gap-1.5" role="group" aria-label={field.label || field.name}>
                {(field.options ?? []).map(option => {
                  const checked = selected.includes(option);
                  return (
                    <label key={option} class={`${MULTI_OPTION} ${checked ? MULTI_ON : MULTI_IDLE}`}>
                      <input
                        type="checkbox"
                        data-task-ask-field={`${field.name}:${option}`}
                        checked={checked}
                        onChange={event => onChange(field.name, toggleMultiSelection(value, option, event.currentTarget.checked))}
                      />
                      <span>{option}</span>
                    </label>
                  );
                })}
              </div>
              {error ? <span class="text-[11.5px] text-danger">{error}</span> : null}
            </div>
          );
        }
        if (field.type === "select") {
          return (
            <label key={field.name} class="flex flex-col gap-1">
              {label}
              <select
                data-task-ask-field={field.name}
                class={`${controlClass} cursor-pointer`}
                value={typeof value === "string" ? value : ""}
                onChange={event => onChange(field.name, event.currentTarget.value)}
              >
                <option value="">请选择一项…</option>
                {(field.options ?? []).map(option => <option key={option} value={option}>{option}</option>)}
              </select>
              {error ? <span class="text-[11.5px] text-danger">{error}</span> : null}
            </label>
          );
        }
        if (field.type === "textarea") {
          return (
            <label key={field.name} class="flex flex-col gap-1">
              {label}
              <textarea
                data-task-ask-field={field.name}
                class={`${controlClass} min-h-[70px] resize-y`}
                value={typeof value === "string" ? value : ""}
                onInput={event => onChange(field.name, event.currentTarget.value)}
              />
              {error ? <span class="text-[11.5px] text-danger">{error}</span> : null}
            </label>
          );
        }
        return (
          <label key={field.name} class="flex flex-col gap-1">
            {label}
            <input
              type="text"
              data-task-ask-field={field.name}
              class={controlClass}
              value={typeof value === "string" ? value : ""}
              onInput={event => onChange(field.name, event.currentTarget.value)}
            />
            {error ? <span class="text-[11.5px] text-danger">{error}</span> : null}
          </label>
        );
      })}
    </div>
  );
}
