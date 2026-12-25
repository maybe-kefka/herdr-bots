import { useRef, useState } from "preact/hooks";
import { fetchBoardFile } from "../../shared/api/endpoints.js";
import { baseName } from "../../shared/lib/path.js";
import { itemKey } from "../../entities/ask-item/model.js";
import type { BoardItem, SplitFile } from "../../entities/ask-item/types.js";

export function useFilePreview({ onError }: { onError: (error: unknown) => void }) {
  const [splitFile, setSplitFile] = useState<SplitFile | null>(null);
  const fileCacheRef = useRef(new Map<string, string>());
  const splitFileRef = useRef<SplitFile | null>(null);
  splitFileRef.current = splitFile;

  const closeFile = () => setSplitFile(null);

  const openFile = async (item: BoardItem, path: string) => {
    const key = `${itemKey(item)}|${path}`;
    if (splitFileRef.current?.key === key) {
      setSplitFile(null);
      return;
    }
    const name = baseName(path);
    const cached = fileCacheRef.current.get(key);
    if (cached !== undefined) {
      setSplitFile({ key, path, name, content: cached, loading: false });
      return;
    }
    setSplitFile({ key, path, name, content: "", loading: true });
    try {
      const data = await fetchBoardFile(item.home, item.id, path);
      const content = data.content ?? "";
      fileCacheRef.current.set(key, content);
      setSplitFile(prev => (prev && prev.key === key ? { ...prev, content, loading: false } : prev));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setSplitFile(prev => (prev && prev.key === key ? { ...prev, loading: false, error: message } : prev));
      onError(message);
    }
  };

  return { splitFile, splitFileRef, openFile, closeFile };
}
