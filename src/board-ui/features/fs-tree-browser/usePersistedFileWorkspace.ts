import { useEffect, useRef } from "preact/hooks";
import { defaultUiStorage } from "../../shared/lib/ui-persistence.js";
import { resolveLastWorkspace, saveLastWorkspace } from "./ui-persistence.js";

// 文件视图上次选中的工作区：仅持久化工作区标识，刷新后校验仍存在再恢复。
export function usePersistedFileWorkspace(
  selectedWorkspace: string,
  workspaces: readonly string[],
  onSelectWorkspace: (workspace: string) => void,
) {
  const storageRef = useRef(defaultUiStorage());
  const restoredRef = useRef(false);
  const pendingRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelectWorkspace);
  onSelectRef.current = onSelectWorkspace;

  useEffect(() => {
    if (restoredRef.current || workspaces.length === 0) return;
    restoredRef.current = true;
    const saved = resolveLastWorkspace(storageRef.current, ["all", ...workspaces]);
    if (saved && saved !== selectedWorkspace) {
      pendingRef.current = saved;
      onSelectRef.current(saved);
    }
  }, [workspaces, selectedWorkspace]);

  useEffect(() => {
    if (!restoredRef.current) return;
    if (pendingRef.current !== null) {
      if (selectedWorkspace !== pendingRef.current) return;
      pendingRef.current = null;
      return;
    }
    if (selectedWorkspace !== "all" && workspaces.length > 0 && !workspaces.includes(selectedWorkspace)) return;
    saveLastWorkspace(storageRef.current, selectedWorkspace);
  }, [selectedWorkspace, workspaces]);
}
