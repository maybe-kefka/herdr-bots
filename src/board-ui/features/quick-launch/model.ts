import type {
  LaunchPreviewResponse, QuickLaunchRequestBody, QuickLaunchResponse,
} from "../../shared/api/endpoints.js";
import type { CatalogTarget, CatalogTargetEntry, WorkspaceCatalogPayload } from "../../entities/workspace-catalog/types.js";
import { catalogTargets } from "../../entities/workspace-catalog/model.js";

// 快捷启动纯状态模型：表单草稿、预览/启动请求竞态与抽屉目标隔离。

export type QuickLaunchEntry = "target" | "directory";
export type QuickLaunchKind = "bot" | "team";
export type QuickLaunchMode = "" | "ro" | "rw";

export interface QuickLaunchPrompt {
  readonly entry: QuickLaunchEntry;
  readonly home: string;
  readonly target?: CatalogTarget;
  readonly cwd?: string;
  readonly initialKind?: QuickLaunchKind;
}

export interface QuickLaunchSession {
  readonly token: number;
  readonly prompt: QuickLaunchPrompt;
}

export interface PreviewSlot {
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly requestId: number;
  readonly key: string | null;
  readonly summary: LaunchPreviewResponse | null;
  readonly error: string | null;
}

export interface LaunchSlot {
  readonly status: "idle" | "launching" | "error";
  readonly requestId: number;
  readonly key: string | null;
  readonly error: string | null;
}

export interface QuickLaunchState {
  readonly prompt: QuickLaunchPrompt;
  readonly home: string;
  readonly kind: QuickLaunchKind;
  readonly targetName: string;
  readonly cwd: string;
  readonly mode: QuickLaunchMode;
  readonly launch: string;
  readonly task: string;
  readonly taskId: string;
  readonly scope: string;
  readonly name: string;
  readonly advancedOpen: boolean;
  readonly pickerOpen: boolean;
  readonly preview: PreviewSlot;
  readonly launchState: LaunchSlot;
}

export type QuickLaunchFieldPatch = Partial<
  Pick<QuickLaunchState, "targetName" | "cwd" | "mode" | "launch" | "task" | "taskId" | "scope" | "name">
>;

const IDLE_PREVIEW: PreviewSlot = { status: "idle", requestId: 0, key: null, summary: null, error: null };
const IDLE_LAUNCH: LaunchSlot = { status: "idle", requestId: 0, key: null, error: null };

export function createQuickLaunchState(prompt: QuickLaunchPrompt): QuickLaunchState {
  const target = prompt.target;
  const kind: QuickLaunchKind = target ? target.kind : (prompt.initialKind ?? "bot");
  const targetName = target ? (target.kind === "bot" ? target.bot : target.team) : "";
  return {
    prompt,
    home: prompt.home,
    kind,
    targetName,
    cwd: prompt.cwd ?? prompt.home,
    mode: "",
    launch: "",
    task: "",
    taskId: "",
    scope: "",
    name: "",
    advancedOpen: false,
    pickerOpen: false,
    preview: IDLE_PREVIEW,
    launchState: IDLE_LAUNCH,
  };
}

export function buildLaunchRequestBody(state: QuickLaunchState): QuickLaunchRequestBody | null {
  const targetName = state.targetName.trim();
  const cwd = state.cwd.trim();
  if (!state.home || !targetName || !cwd) return null;
  const extras = {
    ...(state.mode ? { mode: state.mode } : {}),
    ...(state.launch.trim() ? { launch: state.launch.trim() } : {}),
    ...(state.task.trim() ? { task: state.task.trim() } : {}),
    ...(state.taskId.trim() ? { taskId: state.taskId.trim() } : {}),
    ...(state.scope.trim() ? { scope: state.scope.trim() } : {}),
    ...(state.name.trim() ? { name: state.name.trim() } : {}),
  };
  if (state.kind === "bot") {
    return { kind: "bot", home: state.home, cwd, bot: targetName, ...extras };
  }
  return { kind: "team", home: state.home, cwd, team: targetName, ...extras };
}

export function launchRequestKey(body: QuickLaunchRequestBody): string {
  return JSON.stringify(body);
}

export function formatPreviewSummary(summary: LaunchPreviewResponse, fallbackTaskId = ""): string {
  const preset = summary.launchPreset ?? summary.matchedBy ?? "default";
  const model = summary.model ?? summary.provider ?? "default";
  const boundTask = summary.taskId ?? (fallbackTaskId.trim() || null);
  const parts = [summary.cli, `${preset}/${model}`, summary.mode, `trust:${summary.trust}`];
  if (boundTask) parts.push(boundTask);
  return parts.join(" · ");
}

export function currentRequestKey(state: QuickLaunchState): string | null {
  const body = buildLaunchRequestBody(state);
  return body ? launchRequestKey(body) : null;
}

function withDraft(state: QuickLaunchState, patch: Partial<QuickLaunchState>): QuickLaunchState {
  const draft: QuickLaunchState = { ...state, ...patch };
  const key = currentRequestKey(draft);
  const preview = draft.preview.key !== key
    ? { ...IDLE_PREVIEW, requestId: draft.preview.requestId }
    : draft.preview;
  const launchState = draft.launchState.status === "error"
    ? { ...IDLE_LAUNCH, requestId: draft.launchState.requestId }
    : draft.launchState;
  return { ...draft, preview, launchState };
}

export function setQuickLaunchHome(state: QuickLaunchState, home: string): QuickLaunchState {
  if (!home || state.home === home) return state;
  return withDraft(state, { home, targetName: "", launch: "" });
}

export function setQuickLaunchKind(state: QuickLaunchState, kind: QuickLaunchKind): QuickLaunchState {
  if (state.kind === kind) return state;
  return withDraft(state, { kind, targetName: "" });
}

export function selectQuickLaunchTarget(state: QuickLaunchState, target: CatalogTarget): QuickLaunchState {
  const targetName = target.kind === "bot" ? target.bot : target.team;
  return withDraft(state, { kind: target.kind, targetName });
}

export function editQuickLaunch(state: QuickLaunchState, patch: QuickLaunchFieldPatch): QuickLaunchState {
  return withDraft(state, patch);
}

export function toggleQuickLaunchAdvanced(state: QuickLaunchState): QuickLaunchState {
  return { ...state, advancedOpen: !state.advancedOpen };
}

export function toggleQuickLaunchPicker(state: QuickLaunchState): QuickLaunchState {
  return { ...state, pickerOpen: !state.pickerOpen };
}

export function beginPreview(state: QuickLaunchState, requestId: number, key: string): QuickLaunchState {
  return {
    ...state,
    preview: {
      status: "loading",
      requestId,
      key,
      summary: state.preview.key === key ? state.preview.summary : null,
      error: null,
    },
  };
}

export function isPreviewCurrent(state: QuickLaunchState, requestId: number, key: string): boolean {
  return state.preview.status === "loading"
    && state.preview.requestId === requestId
    && state.preview.key === key
    && currentRequestKey(state) === key;
}

export function applyPreviewSuccess(
  state: QuickLaunchState, requestId: number, key: string, summary: LaunchPreviewResponse,
): QuickLaunchState {
  if (!isPreviewCurrent(state, requestId, key)) return state;
  return { ...state, preview: { status: "ready", requestId, key, summary, error: null } };
}

export function applyPreviewError(
  state: QuickLaunchState, requestId: number, key: string, error: string,
): QuickLaunchState {
  if (!isPreviewCurrent(state, requestId, key)) return state;
  return { ...state, preview: { status: "error", requestId, key, summary: null, error } };
}

export function beginLaunch(state: QuickLaunchState, requestId: number, key: string): QuickLaunchState {
  return { ...state, launchState: { status: "launching", requestId, key, error: null } };
}

export function isLaunchCurrent(state: QuickLaunchState, requestId: number, key: string): boolean {
  return state.launchState.status === "launching"
    && state.launchState.requestId === requestId
    && state.launchState.key === key
    && currentRequestKey(state) === key;
}

export function applyLaunchError(
  state: QuickLaunchState, requestId: number, key: string, error: string,
): QuickLaunchState {
  if (state.launchState.status !== "launching"
    || state.launchState.requestId !== requestId
    || state.launchState.key !== key
    || currentRequestKey(state) !== key) {
    return state;
  }
  return { ...state, launchState: { status: "error", requestId, key, error } };
}

export function cancelStaleLaunch(state: QuickLaunchState, requestId: number): QuickLaunchState {
  if (state.launchState.status !== "launching" || state.launchState.requestId !== requestId) return state;
  return { ...state, launchState: { ...IDLE_LAUNCH, requestId } };
}

export interface LaunchTerminalIdentity {
  readonly address: string;
  readonly name?: string | null;
}

export function selectLaunchTerminal(
  terminals: readonly LaunchTerminalIdentity[], receipt: QuickLaunchResponse,
): string | null {
  const terminal = receipt.terminal.trim();
  if (!terminal) return null;
  if (receipt.watcher && receipt.watcher === terminal) return null;
  const match = terminals.find(entry => entry.address === terminal);
  return match ? match.address : null;
}

export type QuickLaunchCompletion =
  | { readonly kind: "open"; readonly terminal: string; readonly name: string; readonly team: string | null }
  | { readonly kind: "missing"; readonly message: string };

export function planQuickLaunchCompletion(
  terminals: readonly LaunchTerminalIdentity[], receipt: QuickLaunchResponse,
): QuickLaunchCompletion {
  const terminal = selectLaunchTerminal(terminals, receipt);
  if (!terminal) {
    return { kind: "missing", message: `已启动 ${receipt.name}，但终端 ${receipt.terminal} 未出现在终端列表中` };
  }
  return { kind: "open", terminal, name: receipt.name, team: receipt.team ?? null };
}

export function declaredTargets(
  catalog: WorkspaceCatalogPayload | null, kind: QuickLaunchKind,
): CatalogTargetEntry[] {
  return catalogTargets(catalog).filter(entry => entry.kind === kind);
}

export function targetModeBadge(
  catalog: WorkspaceCatalogPayload | null, kind: QuickLaunchKind, name: string,
): "ro" | "rw" | null {
  return catalogTargets(catalog).find(entry => entry.kind === kind && entry.name === name)?.mode ?? null;
}
