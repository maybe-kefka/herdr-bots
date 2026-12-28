import { useEffect, useRef } from "preact/hooks";
import { itemKey } from "../../entities/ask-item/model.js";
import { isInboxView } from "../../entities/ask-item/types.js";
import type { BoardItem, BoardView } from "../../entities/ask-item/types.js";
import type { SplitFile } from "../../entities/ask-item/types.js";

export function useInboxKeyboard({
  view,
  listItems,
  selectedKeyActual,
  selectedTerminalRef,
  splitFileRef,
  closeFile,
  setSelectedTerminalId,
  setSelectedKey,
  setAnchorId,
}: {
  view: BoardView;
  listItems: BoardItem[];
  selectedKeyActual: string | null;
  selectedTerminalRef: { current: string | null };
  splitFileRef: { current: SplitFile | null };
  closeFile: () => void;
  setSelectedTerminalId: (id: string | null) => void;
  setSelectedKey: (key: string | null) => void;
  setAnchorId: (id: string | null) => void;
}) {
  const liveRef = useRef({ view, listItems, selectedKeyActual });
  liveRef.current = { view, listItems, selectedKeyActual };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (selectedTerminalRef.current) { setSelectedTerminalId(null); return; }
        if (splitFileRef.current) { closeFile(); return; }
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? "";
      const typing = tag === "input" || tag === "textarea" || tag === "select" || Boolean(target?.isContentEditable);
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      const current = liveRef.current;
      if (!isInboxView(current.view)) return;
      if (event.key === "j" || event.key === "k") {
        const list = current.listItems;
        if (!list.length) return;
        let index = list.findIndex(item => itemKey(item) === current.selectedKeyActual);
        if (index < 0) index = 0;
        const nextIndex = event.key === "j" ? Math.min(list.length - 1, index + 1) : Math.max(0, index - 1);
        setSelectedKey(itemKey(list[nextIndex]));
        closeFile();
        setAnchorId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
