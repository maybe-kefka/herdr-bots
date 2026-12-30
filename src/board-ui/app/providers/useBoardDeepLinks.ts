import { useEffect, useRef, useState } from "preact/hooks";
import { artifactHash, parseHashArtifact, parseHashItem, parseHashParam } from "../../shared/lib/hash.js";
import { itemKey, viewForItem } from "../../entities/ask-item/model.js";
import { isInboxView, type BoardItem, type BoardView, type InboxView } from "../../entities/ask-item/types.js";
import { artifactKey } from "../../entities/artifact/model.js";
import type { ArtifactView } from "../../entities/artifact/types.js";

export function useBoardDeepLinks({
  items,
  view,
  artifacts,
  hostHome,
  closeFile,
  showToast,
  setSelectedWorkspace,
  setView,
  setLastInboxView,
  setSelectedKey,
  setAnchorId,
  setSelectedArtifactKey,
}: {
  items: BoardItem[];
  view: BoardView;
  artifacts: ArtifactView[];
  hostHome: string | null;
  closeFile: () => void;
  showToast: (message: string, kind?: "ok" | "error") => void;
  setSelectedWorkspace: (workspace: string) => void;
  setView: (view: BoardView) => void;
  setLastInboxView: (view: InboxView) => void;
  setSelectedKey: (key: string | null) => void;
  setAnchorId: (id: string | null) => void;
  setSelectedArtifactKey: (update: (current: string | null) => string | null) => void;
}) {
  const [taskId, setTaskId] = useState<string | null>(null);
  const jumpItemRef = useRef<(id: string) => void>(() => undefined);
  const jumpArtifactRef = useRef<(id: string) => boolean>(() => false);
  const hashAppliedRef = useRef<string | null>(null);
  const artifactHashAppliedRef = useRef<string | null>(null);
  const artifactsRef = useRef<ArtifactView[]>([]);
  artifactsRef.current = artifacts;

  const showTasks = (id: string | null) => {
    closeFile();
    setAnchorId(null);
    setView("tasks");
    setTaskId(id);
    hashAppliedRef.current = null;
    artifactHashAppliedRef.current = null;
  };
  const selectTask = (id: string | null) => {
    const hash = id ? `#task=${encodeURIComponent(id)}` : "#tasks";
    // Adjacent views without a deep link must still restore on back and forward.
    if (!window.location.hash) window.history.replaceState({ boardView: view }, "");
    if (window.location.hash !== hash) window.history.pushState(null, "", hash);
    showTasks(id);
  };
  const leaveTasks = (next: BoardView) => {
    setTaskId(null);
    if (window.location.hash === "#tasks" || parseHashParam(window.location.hash, "task")) {
      window.history.pushState({ boardView: next }, "", window.location.pathname + window.location.search);
    }
  };

  const jumpToItem = (itemId: string) => {
    const item = items.find(entry => entry.id === itemId);
    if (!item) {
      showToast(`未找到问题 ${itemId}`, "error");
      return;
    }
    setTaskId(null);
    const nextView = viewForItem(item);
    setSelectedWorkspace("all");
    closeFile();
    setView(nextView);
    setLastInboxView(nextView);
    setSelectedKey(itemKey(item));
    setAnchorId(itemId);
    hashAppliedRef.current = itemId;
    if (parseHashItem() !== itemId) {
      try { window.location.hash = `item=${encodeURIComponent(itemId)}`; } catch { /* ignore */ }
    }
    showToast(`已直达问题 #item=${itemId}`);
    setTimeout(() => {
      const key = itemKey(item).replace(/["\\]/g, "\\$&");
      const card = document.querySelector(`[data-item-key="${key}"]`);
      if (card && "scrollIntoView" in card) (card as HTMLElement).scrollIntoView({ behavior: "smooth", block: "center" });
    }, 40);
  };
  jumpItemRef.current = jumpToItem;

  const jumpToArtifact = (artifactId: string): boolean => {
    const artifact = artifactsRef.current.find(entry => entry.id === artifactId && entry.home === hostHome)
      ?? artifactsRef.current.find(entry => entry.id === artifactId);
    if (!artifact) return false;
    setTaskId(null);
    setSelectedWorkspace("all");
    closeFile();
    setAnchorId(null);
    setView("artifacts");
    setSelectedArtifactKey(() => artifactKey(artifact));
    artifactHashAppliedRef.current = artifactId;
    if (parseHashArtifact() !== artifactId) {
      try { window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${artifactHash(artifactId)}`); }
      catch { try { window.location.hash = `artifact=${encodeURIComponent(artifactId)}`; } catch { /* ignore */ } }
    }
    return true;
  };
  jumpArtifactRef.current = jumpToArtifact;

  const selectArtifact = (artifact: ArtifactView) => {
    closeFile();
    setAnchorId(null);
    setView("artifacts");
    setSelectedArtifactKey(() => artifactKey(artifact));
    artifactHashAppliedRef.current = artifact.id;
    if (parseHashArtifact() !== artifact.id) {
      try { window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${artifactHash(artifact.id)}`); }
      catch { try { window.location.hash = `artifact=${encodeURIComponent(artifact.id)}`; } catch { /* ignore */ } }
    }
  };

  useEffect(() => {
    const handleHash = () => {
      const task = parseHashParam(window.location.hash, "task");
      if (task || window.location.hash === "#tasks") {
        showTasks(task);
        return;
      }
      setTaskId(null);
      if (!window.location.hash) {
        const previous = window.history.state?.boardView;
        if (isInboxView(previous) || previous === "terminals" || previous === "workspace" || previous === "artifacts") {
          setView(previous);
          if (isInboxView(previous)) setLastInboxView(previous);
        }
      }
      const artifactId = parseHashArtifact();
      if (artifactId) {
        if (artifactHashAppliedRef.current !== artifactId && jumpArtifactRef.current(artifactId)) return;
      }
      const id = parseHashItem();
      if (!id) {
        hashAppliedRef.current = null;
        return;
      }
      if (hashAppliedRef.current === id) return;
      hashAppliedRef.current = id;
      jumpItemRef.current(id);
    };
    if (parseHashParam(window.location.hash, "task") || window.location.hash === "#tasks") handleHash();
    window.addEventListener("hashchange", handleHash);
    return () => window.removeEventListener("hashchange", handleHash);
  }, []);

  useEffect(() => {
    const artifactId = parseHashArtifact();
    if (!artifactId || artifactHashAppliedRef.current === artifactId) return;
    if (!artifacts.some(entry => entry.id === artifactId)) return;
    jumpArtifactRef.current(artifactId);
  }, [artifacts]);

  useEffect(() => {
    const id = parseHashItem();
    if (!id || !items.some(item => item.id === id)) return;
    if (hashAppliedRef.current === id) return;
    hashAppliedRef.current = id;
    jumpItemRef.current(id);
  }, [items]);

  return { jumpToItem, jumpToArtifact, selectArtifact, taskId, selectTask, leaveTasks };
}
