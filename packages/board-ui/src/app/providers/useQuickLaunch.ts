import { useRef, useState } from "preact/hooks";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { QuickLaunchResponse } from "../../shared/api/endpoints.js";
import { planQuickLaunchCompletion, type QuickLaunchPrompt, type QuickLaunchSession } from "../../features/quick-launch/model.js";

// 快捷启动成功后的收口：关闭弹窗、刷新终端、保持当前视图并打开新终端抽屉。
export function useQuickLaunch({
  refreshTerminals,
  openDrawer,
  showToast,
}: {
  refreshTerminals: () => Promise<TerminalView[] | null>;
  openDrawer: (terminalId: string) => void;
  showToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const [session, setSession] = useState<QuickLaunchSession | null>(null);
  const tokenRef = useRef(0);

  const openQuickLaunch = (prompt: QuickLaunchPrompt) => {
    tokenRef.current += 1;
    setSession({ token: tokenRef.current, prompt });
  };

  const closeQuickLaunch = () => setSession(null);

  const handleLaunched = async (token: number, result: QuickLaunchResponse) => {
    if (token !== tokenRef.current) return;
    tokenRef.current += 1;
    const expectedNext = tokenRef.current;
    setSession(null);
    const terminals = await refreshTerminals();
    if (tokenRef.current !== expectedNext) return;
    const completion = planQuickLaunchCompletion(terminals ?? [], result);
    if (completion.kind === "missing") {
      showToast(completion.message, "error");
      return;
    }
    openDrawer(completion.terminal);
    showToast(completion.team ? `已启动 ${completion.name}（Team ${completion.team}）` : `已启动 ${completion.name}`);
  };

  return { session, openQuickLaunch, closeQuickLaunch, handleLaunched };
}
