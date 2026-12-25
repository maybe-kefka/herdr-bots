import type { BoardField } from "../../entities/ask-item/types.js";

export type DraftMap = Record<string, unknown>;
export type ErrorMap = Record<string, string>;

export function fieldDraftValue(field: BoardField, draft: DraftMap): unknown {
  return Object.prototype.hasOwnProperty.call(draft, field.name) ? draft[field.name] : field.defaultValue;
}

export function toggleMultiSelection(current: unknown, option: string, checked: boolean): string[] {
  const list = Array.isArray(current) ? current.filter((entry): entry is string => typeof entry === "string") : [];
  return checked ? [...new Set([...list, option])] : list.filter(entry => entry !== option);
}

export interface AskValidationResult {
  answers: Record<string, unknown>;
  errors: ErrorMap;
}

export function validateAskAnswers(fields: BoardField[], draft: DraftMap): AskValidationResult {
  const answers: Record<string, unknown> = {};
  const errors: ErrorMap = {};
  for (const field of fields ?? []) {
    const rawValue = fieldDraftValue(field, draft);
    if (field.type === "boolean") {
      answers[field.name] = Boolean(rawValue);
    } else if (field.type === "multiselect") {
      const selected = Array.isArray(rawValue)
        ? rawValue.filter((entry): entry is string => typeof entry === "string" && Boolean(field.options?.includes(entry)))
        : [];
      answers[field.name] = selected;
      if (field.required && selected.length === 0) errors[field.name] = "请至少勾选一项";
    } else if (field.type === "select") {
      const value = typeof rawValue === "string" ? rawValue : "";
      if (field.required && !value) errors[field.name] = "此项为必填，请先选择";
      if (value !== "") answers[field.name] = value;
    } else {
      const value = typeof rawValue === "string" ? rawValue : "";
      if (field.required && !value.trim()) errors[field.name] = "此项为必填，请补充后再提交";
      if (field.required || value.trim() !== "") answers[field.name] = value;
    }
  }
  return { answers, errors };
}
