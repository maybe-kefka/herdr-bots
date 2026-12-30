import { useState } from "preact/hooks";
import { requestInterruptTerminal } from "../../shared/api/endpoints.js";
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
      await requestInterruptTerminal(terminal.address);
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
