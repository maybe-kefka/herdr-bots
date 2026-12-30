import { useEffect, useRef, useState } from "preact/hooks";
import { requestLaunchPreview, requestQuickLaunch, type QuickLaunchResponse } from "../../shared/api/endpoints.js";
import {
  applyLaunchError, applyPreviewError, applyPreviewSuccess, beginLaunch, beginPreview, buildLaunchRequestBody,
  cancelStaleLaunch, createQuickLaunchState, editQuickLaunch, isLaunchCurrent, launchRequestKey,
  setQuickLaunchHome, setQuickLaunchKind, toggleQuickLaunchAdvanced, toggleQuickLaunchPicker,
  type QuickLaunchFieldPatch, type QuickLaunchKind, type QuickLaunchPrompt, type QuickLaunchState,
} from "./model.js";

const PREVIEW_DEBOUNCE_MS = 320;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useQuickLaunchForm({
  token,
  prompt,
  onLaunched,
}: {
  token: number;
  prompt: QuickLaunchPrompt;
  onLaunched: (token: number, result: QuickLaunchResponse) => void | Promise<void>;
}) {
  const [state, setState] = useState<QuickLaunchState>(() => createQuickLaunchState(prompt));
  const stateRef = useRef(state);
  const previewSeq = useRef(0);
  const launchSeq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const apply = (next: QuickLaunchState) => {
    if (!mountedRef.current || next === stateRef.current) return;
    stateRef.current = next;
    setState(next);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = null;
    };
  }, []);

  const preview = async () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const body = buildLaunchRequestBody(stateRef.current);
    if (!body) return;
    const key = launchRequestKey(body);
    previewSeq.current += 1;
    const requestId = previewSeq.current;
    abortRef.current?.abort();
    const controller = typeof AbortController === "undefined" ? null : new AbortController();
    abortRef.current = controller;
    apply(beginPreview(stateRef.current, requestId, key));
    try {
      const summary = await requestLaunchPreview(body, controller?.signal ?? undefined);
      if (!mountedRef.current) return;
      apply(applyPreviewSuccess(stateRef.current, requestId, key, summary));
    } catch (error) {
      if (controller?.signal.aborted || !mountedRef.current) return;
      apply(applyPreviewError(stateRef.current, requestId, key, errorMessage(error)));
    }
  };

  const body = buildLaunchRequestBody(state);
  const bodyKey = body ? launchRequestKey(body) : null;

  useEffect(() => {
    if (!bodyKey) return;
    const timer = setTimeout(() => {
      debounceRef.current = null;
      void preview();
    }, PREVIEW_DEBOUNCE_MS);
    debounceRef.current = timer;
    return () => {
      clearTimeout(timer);
      if (debounceRef.current === timer) debounceRef.current = null;
    };
  }, [bodyKey]);

  const launch = async () => {
    const current = stateRef.current;
    if (current.launchState.status === "launching") return;
    const launchBody = buildLaunchRequestBody(current);
    if (!launchBody) return;
    const key = launchRequestKey(launchBody);
    launchSeq.current += 1;
    const requestId = launchSeq.current;
    apply(beginLaunch(current, requestId, key));
    try {
      const result = await requestQuickLaunch(launchBody);
      if (!mountedRef.current) return;
      const latest = stateRef.current;
      if (!isLaunchCurrent(latest, requestId, key)) {
        apply(cancelStaleLaunch(latest, requestId));
        return;
      }
      await onLaunched(token, result);
    } catch (error) {
      if (!mountedRef.current) return;
      apply(applyLaunchError(stateRef.current, requestId, key, errorMessage(error)));
    }
  };

  return {
    state,
    bodyKey,
    setHome: (home: string) => apply(setQuickLaunchHome(stateRef.current, home)),
    setKind: (kind: QuickLaunchKind) => apply(setQuickLaunchKind(stateRef.current, kind)),
    update: (patch: QuickLaunchFieldPatch) => apply(editQuickLaunch(stateRef.current, patch)),
    toggleAdvanced: () => apply(toggleQuickLaunchAdvanced(stateRef.current)),
    togglePicker: () => apply(toggleQuickLaunchPicker(stateRef.current)),
    preview: () => { void preview(); },
    launch: () => { void launch(); },
  };
}
