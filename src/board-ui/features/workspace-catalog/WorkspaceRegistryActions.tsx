import { useState } from "preact/hooks";
import type { BoardWorkspaceEntry, BoardWorkspacesPayload } from "../../../board/shared/catalog.js";
import {
  registerBoardWorkspace, removeBoardWorkspace, setDefaultBoardWorkspace,
  type BoardWorkspaceMutationPayload,
} from "../../shared/api/endpoints.js";

const FIELD = "min-w-0 flex-1 rounded-[5px] border border-hairline bg-surface px-2 py-1 font-mono text-[10.5px] text-ink outline-none placeholder:text-muted focus:border-line-strong";
const ACTION = "cursor-pointer rounded-[4px] border border-hairline bg-surface px-2 py-[3px] text-[11px] text-ink-secondary hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-45";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function WorkspaceRegistryActions({
  selectedWorkspace,
  hostHome,
  defaultWorkspace,
  workspaces,
  entries,
  onSnapshot,
  onToast,
}: {
  selectedWorkspace: string;
  hostHome: string | null;
  defaultWorkspace: string | null;
  workspaces: string[];
  entries: readonly BoardWorkspaceEntry[];
  onSnapshot: (payload: BoardWorkspacesPayload) => void;
  onToast?: (message: string, kind?: "ok" | "error") => void;
}) {
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selectedEntry = selectedWorkspace !== "all" ? entries.find(entry => entry.path === selectedWorkspace) : undefined;
  const selectedRegistered = selectedWorkspace !== "all" && workspaces.includes(selectedWorkspace);
  const isDefault = selectedWorkspace !== "all" && selectedWorkspace === defaultWorkspace;
  const isHost = selectedWorkspace !== "all" && selectedWorkspace === hostHome;
  const canRemove = selectedRegistered && !isHost;
  const failure = (reason: unknown) => {
    const message = messageOf(reason);
    setError(message);
    onToast?.(message, "error");
  };
  const run = async (
    operation: () => Promise<BoardWorkspaceMutationPayload>,
    success: (payload: BoardWorkspaceMutationPayload) => string,
  ) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const payload = await operation();
      onSnapshot(payload);
      onToast?.(success(payload), "ok");
    } catch (reason) {
      failure(reason);
    } finally {
      setBusy(false);
    }
  };
  const add = (event: Event) => {
    event.preventDefault();
    const home = input.trim();
    if (!home) {
      setError("请输入工作区目录");
      return;
    }
    void run(
      () => registerBoardWorkspace(home),
      payload => {
        setInput("");
        return payload.added === false ? "工作区已在注册表中" : `已添加工作区 ${payload.workspace ?? home}`;
      },
    );
  };
  const chooseDefault = () => {
    if (selectedWorkspace === "all" || isDefault) return;
    void run(() => setDefaultBoardWorkspace(selectedWorkspace), () => "已设为默认工作区");
  };
  const remove = () => {
    if (!canRemove) return;
    void run(
      () => removeBoardWorkspace(selectedWorkspace),
      payload => payload.defaultReset ? "已移除工作区，默认工作区回到宿主工作区" : "已移除工作区（保留目录与用户文件）",
    );
  };

  return (
    <div data-workspace-registry="true" class="mt-1 flex flex-col gap-1.5 border-t border-hairline px-2.5 pt-2">
      {error ? <p role="alert" class="text-[11px] leading-snug text-danger">{error}</p> : null}
      <form class="flex gap-1" onSubmit={add}>
        <input
          class={FIELD}
          aria-label="添加工作区目录"
          placeholder="/path/to/workspace"
          value={input}
          onInput={event => setInput((event.currentTarget as HTMLInputElement).value)}
        />
        <button type="button" class={ACTION} disabled={busy} onClick={add}>添加</button>
      </form>
      <div class="flex items-center gap-1">
        <button
          type="button"
          class={ACTION}
          data-workspace-action="default"
          disabled={busy || selectedWorkspace === "all" || !selectedRegistered || isDefault || Boolean(selectedEntry && !selectedEntry.valid)}
          title={selectedEntry && !selectedEntry.valid ? "失效工作区不能设为默认" : "将当前选中的工作区设为默认工作区"}
          onClick={chooseDefault}
        >
          设为默认
        </button>
        <button
          type="button"
          class={ACTION}
          data-workspace-action="remove"
          disabled={busy || !canRemove}
          title={isHost ? "宿主工作区不能移除" : "只移除注册关系，保留目录与用户文件"}
          onClick={remove}
        >
          移除工作区
        </button>
      </div>
    </div>
  );
}
