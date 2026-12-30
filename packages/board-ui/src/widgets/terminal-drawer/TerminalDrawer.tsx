import { useEffect, useId, useState } from "preact/hooks";
import { BADGE_BASE, BADGE_TONES, BTN_BASE, BTN_DANGER_SUBTLE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM, CHIP_BASE } from "../../shared/ui/classes.js";
import { Dot } from "../../shared/ui/Dot.js";
import { Icon } from "../../shared/ui/Icon.js";
import { GROUP_LABELS, terminalBadgeClass, type TerminalView } from "../../entities/terminal/types.js";
import { useTerminalSession } from "../../features/terminal-interactive/useTerminalSession.js";
import { TerminalViewport } from "../../features/terminal-interactive/TerminalViewport.js";
import type { TerminalMode } from "../../features/terminal-interactive/stream-types.js";
import { useTranscript } from "../../features/terminal-transcript/useTranscript.js";
import { TranscriptPanel } from "../../features/terminal-transcript/TranscriptPanel.js";
import { useTerminalActions } from "../../features/terminal-actions/useTerminalActions.js";
import { resolveTerminalDrawerLayout } from "./model.js";

const MODE_BTN_BASE = "inline-flex cursor-pointer items-center justify-center rounded-[4px] border-0 px-2 py-[3px] text-[12.5px] leading-[1.25] font-medium whitespace-nowrap shadow-none transition-[background-color,color] duration-[140ms] ease-out disabled:cursor-not-allowed disabled:opacity-[0.45] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus";
const MODE_BTN_ACTIVE = "bg-surface font-semibold text-ink";
const MODE_BTN_IDLE = "bg-transparent text-muted";
const INSPECTOR_BASE = "fixed top-0 right-0 z-[75] flex h-screen flex-col border-l border-hairline bg-surface shadow-float";
const INSPECTOR_DEFAULT = "w-[min(920px,92vw)] max-[820px]:w-screen";
const INSPECTOR_EXPANDED = "w-screen max-w-screen";
const INSPECTOR_DOCKED_DEFAULT = "w-[min(920px,calc(100vw-458px))] min-[1181px]:w-[min(920px,calc(100vw-512px))]";
const INSPECTOR_DOCKED_EXPANDED = "w-[calc(100vw-458px)] min-[1181px]:w-[calc(100vw-512px)]";

function TerminalLabels({ labels }: { labels: TerminalView["labels"] }) {
  const id = useId();
  const entries = Object.entries(labels ?? {});
  if (!entries.length) return null;
  return (
    <div class="group inline-flex items-center self-stretch">
      <button type="button" class={`${BTN_BASE} ${BTN_GHOST} size-7`} aria-label="终端标签" aria-describedby={id}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true">
          <circle cx="8" cy="8" r="6.25" />
          <path d="M8 7.5V11M8 5v.25" />
        </svg>
      </button>
      <div id={id} role="tooltip"
        class="absolute top-full right-0 z-10 hidden max-h-[50dvh] w-[min(360px,calc(100vw-3rem))] overflow-y-auto overscroll-contain rounded-md border border-hairline bg-surface p-3 shadow-float group-hover:grid group-focus-within:grid">
        <dl class="m-0 grid grid-cols-[fit-content(40%)_minmax(0,1fr)] gap-x-3 gap-y-1.5 font-mono text-[12px] break-all">
          {entries.map(([key, value]) => (
            <div key={key} class="contents">
              <dt class="text-muted">{key}</dt>
              <dd class="m-0 whitespace-pre-wrap text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function TerminalDrawer({
  terminal,
  linkedAskId,
  onClose,
  onKill,
  onRm,
  onJumpItem,
  onToast,
  docked = false,
  historical = false,
}: {
  terminal: TerminalView;
  linkedAskId: string | null;
  onClose: () => void;
  onKill: () => void;
  onRm: () => void;
  onJumpItem: (id: string) => void;
  onToast: (message: string) => void;
  docked?: boolean;
  historical?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === "undefined" ? 1280 : window.innerWidth,
    height: typeof window === "undefined" ? 800 : window.innerHeight,
  }));
  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const layout = resolveTerminalDrawerLayout({
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    view: docked ? "files" : "other",
    expanded,
  });
  const sidebarDocked = layout.mode === "docked";
  const [reloadNonce, setReloadNonce] = useState(0);
  const [modePref, setModePref] = useState<TerminalMode>("interactive");
  const [pane, setPane] = useState<"summary" | "terminal">(historical ? "summary" : "terminal");
  const session = useTerminalSession({ terminal, modePref, reloadNonce, visible: pane === "terminal", onToast });
  const transcriptState = useTranscript({ terminal, active: pane === "summary" });
  const actions = useTerminalActions({ terminal, onToast });
  const effectiveMode: TerminalMode = session.modeView.effectiveMode;
  const interactiveDisabled = session.modeView.interactiveDisabled;
  const meta = [terminal.agent, terminal.cwd].filter(Boolean).join(" · ");
  const modeClass = (active: boolean) => `${MODE_BTN_BASE} ${active ? MODE_BTN_ACTIVE : MODE_BTN_IDLE}`;
  const selectInteractive = () => {
    setPane("terminal");
    setModePref("interactive");
  };
  const selectObserve = () => {
    setPane("terminal");
    setModePref("observe");
  };

  const inspectorClass = sidebarDocked
    ? `${INSPECTOR_BASE} ${expanded ? INSPECTOR_DOCKED_EXPANDED : INSPECTOR_DOCKED_DEFAULT}`
    : `${INSPECTOR_BASE} ${expanded ? INSPECTOR_EXPANDED : INSPECTOR_DEFAULT}`;
  return (
    <>
      {layout.backdrop ? (
        <div
          class="fixed inset-0 z-[74] bg-[rgba(15,23,42,0.28)]"
          data-terminal-backdrop="true"
          aria-hidden="true"
          onClick={onClose}
        />
      ) : null}
      <div
        class={inspectorClass}
        data-expanded={expanded}
        data-terminal-drawer="true"
        data-drawer-mode={sidebarDocked ? "docked" : "overlay"}
        role="dialog"
        aria-modal="false"
        aria-label="终端检视器"
      >
        <header class="flex items-start justify-between gap-3 border-b border-hairline px-5 pt-4 pb-[14px]">
          <div class="min-w-0 flex-1">
            <h2 class="m-0 flex flex-wrap items-center gap-2 text-[15px] font-[650]">
              <Dot tone={terminal.group === "working" ? "working pulse" : terminal.group} />
              <span class="tracking-[-0.015em]">{terminal.name || terminal.address}</span>
              <span class={`${CHIP_BASE} font-mono tabular-nums`}>{terminal.address}</span>
              <span class={`${BADGE_BASE} ${BADGE_TONES[terminalBadgeClass(terminal.group)] ?? BADGE_TONES.neutral}`}>
                {GROUP_LABELS[terminal.group] ?? terminal.group}
              </span>
            </h2>
            <div class="mt-[5px] flex flex-wrap items-center gap-1.5 font-mono text-[12px] tabular-nums break-all text-muted">
              <span>{meta}</span>
              {terminal.turn !== null ? <><span class="text-line-strong">·</span><span>turn {terminal.turn}</span></> : null}
            </div>
          </div>
          <div class="relative inline-flex shrink-0 items-center gap-1.5">
            <TerminalLabels labels={terminal.labels} />
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
              aria-pressed={expanded}
              aria-label={expanded ? "收起终端检视器" : "展开终端检视器"}
              onClick={() => setExpanded(value => !value)}
            >
              <span>{expanded ? "收起" : "展开"}</span>
            </button>
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} aria-label="关闭终端检视器" onClick={onClose}>
              <Icon name="close" size={15} />
            </button>
          </div>
        </header>
        {historical ? (
          <div class="border-b border-hairline bg-subtle px-5 py-2.5 text-[12px] text-muted">
            {terminal.kind === "job" ? "Job 已结束" : "历史会话摘要"}
          </div>
        ) : <div class="flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-subtle px-5 py-2.5">
          <div class="inline-flex max-w-full items-center gap-[7px] rounded-[7px] border border-control bg-surface py-1 pr-1 pl-2.5">
            <span class="font-mono text-[12px] select-none text-muted" aria-hidden="true">$</span>
            <code class="font-mono text-[12px] whitespace-nowrap text-ink">hc attach {terminal.address}</code>
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-1 rounded-[5px] border-0 bg-subtle px-2 py-1 text-[11.5px] font-medium text-ink-secondary transition-[background-color,color] duration-[130ms] ease-out hover:bg-hover hover:text-ink"
              title="复制 hc attach 命令"
              onClick={() => void actions.copyCommand()}
            >
              <Icon name="copy" size={12} /><span>复制</span>
            </button>
          </div>
          <div class="inline-flex flex-wrap items-center gap-1.5">
            <div class="inline-flex items-center gap-[2px] rounded-sm border border-hairline bg-subtle p-[2px]" role="group" aria-label="终端模式">
              {transcriptState.available ? (
                <button
                  type="button"
                  class={modeClass(pane === "summary")}
                  aria-pressed={pane === "summary"}
                  title={`${transcriptState.cli} 结构化会话摘要`}
                  onClick={() => setPane("summary")}
                >摘要</button>
              ) : null}
              <button
                type="button"
                class={modeClass(pane === "terminal" && effectiveMode === "interactive")}
                aria-pressed={pane === "terminal" && effectiveMode === "interactive"}
                disabled={interactiveDisabled}
                title={interactiveDisabled && session.fallbackReason ? session.fallbackReason : "交互输入与自适应尺寸"}
                onClick={selectInteractive}
              >交互终端</button>
              <button
                type="button"
                class={modeClass(pane === "terminal" && effectiveMode === "observe")}
                aria-pressed={pane === "terminal" && effectiveMode === "observe"}
                title="只读观察终端"
                onClick={selectObserve}
              >只读终端</button>
            </div>
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
              disabled={!session.hasSelection}
              title="复制选中的终端文本"
              onMouseDown={event => event.preventDefault()}
              onClick={() => void session.copySelection()}
            >
              <Icon name="copy" size={13} /><span>复制选区</span>
            </button>
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
              onClick={() => {
                if (pane === "summary") transcriptState.refresh();
                else setReloadNonce(value => value + 1);
              }}
            >
              <Icon name="refresh" size={13} /><span>刷新</span>
            </button>
            {linkedAskId ? (
              <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`} onClick={() => onJumpItem(linkedAskId)}>
                <Icon name="inbox" size={13} /><span>关联问题</span>
              </button>
            ) : null}
            <span class="mx-[2px] h-4 w-px bg-hairline" aria-hidden="true" />
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
              disabled={terminal.state !== "live" || actions.interrupting}
              aria-label="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl+C，不结束进程）"
              title="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl+C，不结束进程）"
              onClick={() => void actions.interrupt()}
            >
              <Icon name="pause" size={13} /><span>中断</span>
            </button>
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DANGER_SUBTLE}`} disabled={terminal.state !== "live"} title="向终端发送 SIGTERM" onClick={onKill}>
              <Icon name="stop" size={13} /><span>kill</span>
            </button>
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DANGER_SUBTLE}`} title="清理此终端记录" onClick={onRm}>
              <Icon name="trash" size={13} /><span>rm</span>
            </button>
          </div>
        </div>}
        <div class="flex min-h-0 flex-1 flex-col">
          {!historical ? <TerminalViewport terminal={terminal} session={session} hidden={pane === "summary"} /> : null}
          {pane === "summary" && terminal.kind !== "job" ? (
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
