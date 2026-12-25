import { useRef, useState } from "preact/hooks";

export type DraftMap = Record<string, unknown>;
export type ErrorMap = Record<string, string>;

export function useBoardDrafts() {
  const draftsRef = useRef(new Map<string, DraftMap>());
  const errorsRef = useRef(new Map<string, ErrorMap>());
  const [, setDraftVersion] = useState(0);
  const bump = () => setDraftVersion(value => value + 1);

  const writeDraft = (key: string, fieldName: string, value: unknown) => {
    let draft = draftsRef.current.get(key);
    if (!draft) {
      draft = {};
      draftsRef.current.set(key, draft);
    }
    draft[fieldName] = value;
    const errors = errorsRef.current.get(key);
    if (errors && errors[fieldName]) {
      delete errors[fieldName];
      if (!Object.keys(errors).length) errorsRef.current.delete(key);
    }
  };

  const setDraftText = (key: string, fieldName: string, value: string) => {
    const hadError = Boolean(errorsRef.current.get(key)?.[fieldName]);
    writeDraft(key, fieldName, value);
    if (hadError) bump();
  };

  const setDraftValue = (key: string, fieldName: string, value: unknown) => {
    writeDraft(key, fieldName, value);
    bump();
  };

  const setErrors = (key: string, errors: ErrorMap | null) => {
    if (!errors || !Object.keys(errors).length) errorsRef.current.delete(key);
    else errorsRef.current.set(key, errors);
    bump();
  };

  const clearDraft = (key: string) => {
    draftsRef.current.delete(key);
    errorsRef.current.delete(key);
    bump();
  };

  const getDraft = (key: string): DraftMap => draftsRef.current.get(key) ?? {};
  const getErrors = (key: string): ErrorMap => errorsRef.current.get(key) ?? {};

  return {
    draftsRef,
    errorsRef,
    getDraft,
    getErrors,
    setDraftText,
    setDraftValue,
    setErrors,
    clearDraft,
  };
}
