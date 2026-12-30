import { useEffect, useRef, useState } from "preact/hooks";
import { downloadBoardFile } from "./client.js";

export function useBoardDownload(url?: string) {
  const active = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  useEffect(() => {
    setStatus("idle");
    return () => active.current?.abort();
  }, [url]);
  const download = async (name: string) => {
    if (!url || status === "loading") return;
    const controller = new AbortController();
    active.current = controller;
    setStatus("loading");
    try {
      await downloadBoardFile(url, name, controller.signal);
      if (!controller.signal.aborted) setStatus("idle");
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    }
  };
  return { download, status };
}
