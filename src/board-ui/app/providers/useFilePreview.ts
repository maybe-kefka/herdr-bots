import { useRef, useState } from "preact/hooks";
import { fetchBoardFile, type BoardFilePreviewResponse } from "../../shared/api/endpoints.js";
import { baseName } from "../../shared/lib/path.js";
import { previewFileKindForPath } from "../../shared/lib/file.js";
import { itemKey } from "../../entities/ask-item/model.js";
import type { BoardItem, SplitFile } from "../../entities/ask-item/types.js";

function splitFileFromResponse(
  key: string,
  path: string,
  name: string,
  data: BoardFilePreviewResponse,
): SplitFile {
  const fallbackKind = previewFileKindForPath(path);
  const kind = data.kind === "image" || data.kind === "text" ? data.kind : fallbackKind;
  return {
    key,
    path,
    name,
    kind,
    content: kind === "text" ? (data.content ?? "") : "",
    loading: false,
    ...(typeof data.size === "number" ? { size: data.size } : {}),
    ...(typeof data.mime === "string" ? { mime: data.mime } : {}),
    ...(kind === "image" && typeof data.rawUrl === "string" ? { rawUrl: data.rawUrl } : {}),
  };
}

export function useFilePreview({ onError }: { onError: (error: unknown) => void }) {
  const [splitFile, setSplitFile] = useState<SplitFile | null>(null);
  const fileCacheRef = useRef(new Map<string, BoardFilePreviewResponse>());
  const splitFileRef = useRef<SplitFile | null>(null);
  splitFileRef.current = splitFile;

  const closeFile = () => {
    splitFileRef.current = null;
    setSplitFile(null);
  };

  const openFile = async (item: BoardItem, path: string) => {
    const key = `${itemKey(item)}|${path}`;
    if (splitFileRef.current?.key === key) {
      closeFile();
      return;
    }
    const name = baseName(path);
    const cached = fileCacheRef.current.get(key);
    if (cached !== undefined) {
      const next = splitFileFromResponse(key, path, name, cached);
      splitFileRef.current = next;
      setSplitFile(next);
      return;
    }
    const loading: SplitFile = {
      key,
      path,
      name,
      kind: previewFileKindForPath(path),
      content: "",
      loading: true,
    };
    splitFileRef.current = loading;
    setSplitFile(loading);
    try {
      const data = await fetchBoardFile(item.home, item.id, path);
      fileCacheRef.current.set(key, data);
      const next = splitFileFromResponse(key, path, name, data);
      if (splitFileRef.current?.key === key) splitFileRef.current = next;
      setSplitFile(prev => (prev && prev.key === key ? next : prev));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const active = splitFileRef.current?.key === key;
      if (active) {
        splitFileRef.current = { ...splitFileRef.current!, loading: false, error: message };
      }
      setSplitFile(prev => (prev && prev.key === key ? { ...prev, loading: false, error: message } : prev));
      if (active) onError(message);
    }
  };

  return { splitFile, splitFileRef, openFile, closeFile };
}
