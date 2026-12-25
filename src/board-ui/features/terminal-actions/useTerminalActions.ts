import { useState } from "preact/hooks";
import { copyTextToClipboard } from "../../shared/lib/clipboard.js";
import type { TerminalView } from "../../entities/terminal/types.js";

export function useTerminalActions({
  terminal,
  onToast,
}: {
  terminal: TerminalView;
  onToast: (message: string) => void;
}) {
  const [interrupting, setInterrupting] = useState(false);

  const interrupt = async () => {
    if (interrupting || terminal.state !== "live") return;
    setInterrupting(true);
    try {
      const response = await fetch("/api/terminals/interrupt", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: terminal.address }),
      });
      let payload: { error?: unknown } | null = null;
      try { payload = await response.json() as { error?: unknown }; } catch { payload = null; }
      if (!response.ok) {
        const message = payload && typeof payload.error === "string" ? payload.error : `HTTP ${response.status}`;
        throw new Error(message);
      }
      onToast(`已发送中断: ${terminal.address}`);
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    } finally {
      setInterrupting(false);
    }
  };

  const copyCommand = async () => {
    const command = `hc attach ${terminal.address}`;
    const copied = await copyTextToClipboard(command);
    if (copied) onToast(`已复制命令: ${command}`);
    else onToast(command);
  };

  return { interrupting, interrupt, copyCommand };
}

