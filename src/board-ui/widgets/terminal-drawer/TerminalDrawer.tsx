import { useState } from "preact/hooks";
import { Icon } from "../../shared/ui/Icon.js";
import { GROUP_LABELS, terminalBadgeClass, type TerminalView } from "../../entities/terminal/types.js";
import { useTerminalSession } from "../../features/terminal-interactive/useTerminalSession.js";
import { TerminalViewport } from "../../features/terminal-interactive/TerminalViewport.js";
import type { TerminalMode } from "../../features/terminal-interactive/stream-types.js";
import { useTranscript } from "../../features/terminal-transcript/useTranscript.js";
import { TranscriptPanel } from "../../features/terminal-transcript/TranscriptPanel.js";
import { useTerminalActions } from "../../features/terminal-actions/useTerminalActions.js";

export function TerminalDrawer({
  terminal,
  linkedAskId,
  onClose,
  onKill,
  onRm,
  onJumpItem,
  onToast,
}: {
  terminal: TerminalView;
  linkedAskId: string | null;
  onClose: () => void;
  onKill: () => void;
  onRm: () => void;
  onJumpItem: (id: string) => void;
  onToast: (message: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [modePref, setModePref] = useState<TerminalMode>("interactive");
  const [pane, setPane] = useState<"summary" | "terminal">("terminal");
  const session = useTerminalSession({ terminal, modePref, reloadNonce, visible: pane === "terminal", onToast });
  const transcriptState = useTranscript({ terminal, active: pane === "summary" });
  const actions = useTerminalActions({ terminal, onToast });
  const effectiveMode: TerminalMode = session.modeView.effectiveMode;
  const interactiveDisabled = session.modeView.interactiveDisabled;
  const labels = Object.entries(terminal.labels ?? {});
  const meta = [terminal.agent, terminal.cwd].filter(Boolean).join(" · ");
  const selectInteractive = () => {
    setPane("terminal");
    setModePref("interactive");
  };
  const selectObserve = () => {
    setPane("terminal");
    setModePref("observe");
  };

  return (
    <>
      <div class="drawer-backdrop" aria-hidden="true" onClick={onClose} />
      <div class={`inspector${expanded ? " expanded" : ""}`} role="dialog" aria-modal="false" aria-label="终端检视器">
        <header class="inspector-head">
          <div class="inspector-head-main">
            <h2 class="inspector-title">
              <span class={`dot ${terminal.group}${terminal.group === "working" ? " pulse" : ""}`} />
              <span class="inspector-name">{terminal.name || terminal.address}</span>
              <span class="chip mono">{terminal.address}</span>
              <span class={`badge ${terminalBadgeClass(terminal.group)}`}>
                {GROUP_LABELS[terminal.group] ?? terminal.group}
              </span>
            </h2>
            <div class="inspector-sub mono">
              <span>{meta}</span>
              {terminal.turn !== null ? <><span class="inspector-sep">·</span><span>turn {terminal.turn}</span></> : null}
            </div>
          </div>
          <div class="inspector-head-actions">
            <button
              type="button"
              class="btn btn-ghost btn-sm inspector-expand"
              aria-pressed={expanded}
              aria-label={expanded ? "收起终端检视器" : "展开终端检视器"}
              onClick={() => setExpanded(value => !value)}
            >
              <span>{expanded ? "收起" : "展开"}</span>
            </button>
            <button type="button" class="btn btn-ghost btn-sm inspector-close" aria-label="关闭终端检视器" onClick={onClose}>
              <Icon name="close" size={15} />
            </button>
          </div>
        </header>
        <div class="inspector-toolbar">
          <div class="inspector-cmd-bar">
            <span class="inspector-cmd-prefix" aria-hidden="true">$</span>
            <code class="inspector-cmd-text">hc attach {terminal.address}</code>
            <button type="button" class="inspector-cmd-copy" title="复制 hc attach 命令" onClick={() => void actions.copyCommand()}>
              <Icon name="copy" size={12} /><span>复制</span>
            </button>
          </div>
          <div class="inspector-actions-group">
            <div class="terminal-mode-toggle" role="group" aria-label="终端模式">
              {transcriptState.available ? (
                <button
                  type="button"
                  class={`btn btn-sm${pane === "summary" ? " is-active" : ""}`}
                  aria-pressed={pane === "summary"}
                  title="Pi 结构化会话摘要"
                  onClick={() => setPane("summary")}
                >摘要</button>
              ) : null}
              <button
                type="button"
                class={`btn btn-sm${pane === "terminal" && effectiveMode === "interactive" ? " is-active" : ""}`}
                aria-pressed={pane === "terminal" && effectiveMode === "interactive"}
                disabled={interactiveDisabled}
                title={interactiveDisabled && session.fallbackReason ? session.fallbackReason : "交互输入与自适应尺寸"}
                onClick={selectInteractive}
              >交互终端</button>
              <button
                type="button"
                class={`btn btn-sm${pane === "terminal" && effectiveMode === "observe" ? " is-active" : ""}`}
                aria-pressed={pane === "terminal" && effectiveMode === "observe"}
                title="只读观察终端"
                onClick={selectObserve}
              >只读终端</button>
            </div>
            <button
              type="button"
              class="btn btn-sm"
              disabled={!session.hasSelection}
              title="复制选中的终端文本"
              onMouseDown={event => event.preventDefault()}
              onClick={() => void session.copySelection()}
            >
              <Icon name="copy" size={13} /><span>复制选区</span>
            </button>
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => {
                if (pane === "summary") transcriptState.refresh();
                else setReloadNonce(value => value + 1);
              }}
            >
              <Icon name="refresh" size={13} /><span>刷新</span>
            </button>
            {linkedAskId ? (
              <button type="button" class="btn btn-sm btn-primary" onClick={() => onJumpItem(linkedAskId)}>
                <Icon name="inbox" size={13} /><span>关联问题</span>
              </button>
            ) : null}
            <span class="inspector-divider" aria-hidden="true" />
            <button
              type="button"
              class="btn btn-sm"
              disabled={terminal.state !== "live" || actions.interrupting}
              aria-label="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl+C，不结束进程）"
              title="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl+C，不结束进程）"
              onClick={() => void actions.interrupt()}
            >
              <Icon name="pause" size={13} /><span>中断</span>
            </button>
            <button type="button" class="btn btn-sm btn-danger-subtle" disabled={terminal.state !== "live"} title="向终端发送 SIGTERM" onClick={onKill}>
              <Icon name="stop" size={13} /><span>kill</span>
            </button>
            <button type="button" class="btn btn-sm btn-danger-subtle" title="清理此终端记录" onClick={onRm}>
              <Icon name="trash" size={13} /><span>rm</span>
            </button>
          </div>
        </div>
        {labels.length ? (
          <div class="inspector-labels">
            {labels.map(([key, value]) => (
              <span class="kv-pill" key={key}>
                <span class="kv-k">{key}</span>
                <span class="kv-v">{value}</span>
              </span>
            ))}
          </div>
        ) : null}
        <div class="terminal-drawer-body">
          <TerminalViewport terminal={terminal} session={session} hidden={pane === "summary"} />
          {pane === "summary" ? (
            <TranscriptPanel
              transcript={transcriptState.transcript}
              loading={transcriptState.loading}
              error={transcriptState.error}
              onRefresh={transcriptState.refresh}
            />
          ) : null}
        </div>
      </div>
    </>
  );
}
