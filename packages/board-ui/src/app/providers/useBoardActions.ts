import type { BoardItem } from "../../entities/ask-item/types.js";
import type { TaskRecord } from "../../entities/task/types.js";
import { artifactKey, artifactReferenceConflict, artifactReferenceConflictMessage } from "../../entities/artifact/model.js";
import type { ArtifactView } from "../../entities/artifact/types.js";
import { itemKey } from "../../entities/ask-item/model.js";
import { validateAskAnswers } from "../../features/ask-form/model.js";
import {
  deliverBoardItem, registerBoardWorkspace, removeBoardWorkspace, requestKillTerminal,
  requestRemoveArtifact, requestRmTerminal, setDefaultBoardWorkspace, submitBoardItem,
  type BoardWorkspacesPayload,
} from "../../shared/api/endpoints.js";
import { baseName } from "../../shared/lib/path.js";

type ShowToast = (message: string, kind?: "ok" | "error") => void;

export function useBoardActions({
  drafts,
  beginLocalMutation,
  updateItemLocal,
  applyTaskLocal,
  refreshArtifacts,
  refreshTerminals,
  applyWorkspaceSnapshot,
  showToast,
  reportApiError,
  setSelectedArtifactKey,
  setSelectedTerminalId,
}: {
  drafts: {
    getDraft: (key: string) => Parameters<typeof validateAskAnswers>[1];
    setErrors: (key: string, errors: Record<string, string> | null) => void;
    clearDraft: (key: string) => void;
  };
  beginLocalMutation: () => unknown;
  updateItemLocal: (item: BoardItem) => void;
  applyTaskLocal: (task: TaskRecord) => void;
  refreshArtifacts: () => Promise<void>;
  refreshTerminals: () => Promise<unknown>;
  applyWorkspaceSnapshot: (payload: BoardWorkspacesPayload) => void;
  showToast: ShowToast;
  reportApiError: (error: unknown) => void;
  setSelectedArtifactKey: (update: (current: string | null) => string | null) => void;
  setSelectedTerminalId: (id: string | null) => void;
}) {
  const submitItem = async (item: BoardItem) => {
    const key = itemKey(item);
    const { answers, errors } = validateAskAnswers(item.fields ?? [], drafts.getDraft(key));
    if (Object.keys(errors).length > 0) {
      drafts.setErrors(key, errors);
      showToast("请先补全表单中的必填字段", "error");
      return;
    }
    drafts.setErrors(key, null);
    beginLocalMutation();
    try {
      const data = await submitBoardItem<BoardItem>(item.home, item.id, answers);
      drafts.clearDraft(key);
      if (data?.item) updateItemLocal(data.item);
      if (data?.task) applyTaskLocal(data.task);
      showToast("已保存答案并开始投递");
    } catch (error) {
      reportApiError(error);
    }
  };

  const deliverItem = async (item: BoardItem, replyTo: string | null) => {
    beginLocalMutation();
    try {
      const data = await deliverBoardItem<BoardItem>(item.home, item.id, replyTo);
      if (data?.item) updateItemLocal(data.item);
      showToast(replyTo ? `已转发至 ${replyTo}` : "已重新投递");
    } catch (error) {
      reportApiError(error);
    }
  };

  const removeArtifact = async (artifact: ArtifactView) => {
    beginLocalMutation();
    try {
      await requestRemoveArtifact(artifact.home, artifact.id);
      await refreshArtifacts();
      setSelectedArtifactKey(current => current === artifactKey(artifact) ? null : current);
      showToast(`已移除制品登记（源文件保留）: ${artifact.title}`);
    } catch (error) {
      const conflict = artifactReferenceConflict(error);
      if (conflict) {
        showToast(artifactReferenceConflictMessage(conflict), "error");
        return;
      }
      reportApiError(error);
    }
  };

  const killTerminal = async (address: string) => {
    beginLocalMutation();
    try {
      await requestKillTerminal(address);
      showToast(`已发送 kill: ${address}`);
      await refreshTerminals();
    } catch (error) {
      reportApiError(error);
    }
  };

  const rmTerminal = async (address: string) => {
    beginLocalMutation();
    try {
      await requestRmTerminal(address);
      showToast(`已清理终端记录 ${address}`);
      setSelectedTerminalId(null);
      await refreshTerminals();
    } catch (error) {
      reportApiError(error);
    }
  };

  const setDefaultWorkspace = async (workspace: string) => {
    try {
      const payload = await setDefaultBoardWorkspace(workspace);
      applyWorkspaceSnapshot(payload);
      showToast(`默认工作区已设为 ${baseName(workspace)}`);
    } catch (error) {
      reportApiError(error);
    }
  };

  const addWorkspace = async (home: string, options: { setDefault?: boolean } = {}) => {
    try {
      const payload = await registerBoardWorkspace(home);
      applyWorkspaceSnapshot(payload);
      const workspacePath = payload.workspace ?? home;
      if (options.setDefault) {
        const nextDefault = await setDefaultBoardWorkspace(workspacePath);
        applyWorkspaceSnapshot(nextDefault);
        showToast(`已添加并设为默认工作区 ${baseName(workspacePath)}`);
        return;
      }
      showToast(payload.added === false ? "工作区已在注册表中" : `已添加工作区 ${baseName(workspacePath)}`);
    } catch (error) {
      reportApiError(error);
      throw error;
    }
  };

  const removeWorkspace = async (workspace: string) => {
    try {
      const payload = await removeBoardWorkspace(workspace);
      applyWorkspaceSnapshot(payload);
      showToast(payload.defaultReset
        ? "已移除工作区，默认工作区回到宿主工作区"
        : `已移除工作区 ${baseName(workspace)}（保留目录与用户文件）`);
    } catch (error) {
      reportApiError(error);
    }
  };

  return {
    submitItem, deliverItem, removeArtifact, killTerminal, rmTerminal,
    setDefaultWorkspace, addWorkspace, removeWorkspace,
  };
}
