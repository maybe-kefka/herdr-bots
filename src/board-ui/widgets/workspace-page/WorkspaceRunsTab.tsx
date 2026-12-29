import { useCallback, useLayoutEffect, useRef, useState } from "preact/hooks";
import { buildTerminalForest, type TerminalTreeRow } from "../../../board/shared/terminal-tree.js";
import { isFinishedTerminal, terminalCardMeta, workspaceTerminalGroups, type WorkspaceTerminalRun } from "../../entities/terminal/model.js";
import { TERMINAL_GROUPS, type TerminalView } from "../../entities/terminal/types.js";
import { Icon } from "../../shared/ui/Icon.js";
import { BTN_BASE, BTN_GHOST, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Dot } from "../../shared/ui/Dot.js";

const SECTION_TITLE = "mb-3 flex items-center gap-2 text-[12px] font-semibold tracking-[0.04em] text-muted uppercase";
const CARD = "flex min-w-0 flex-col gap-2 rounded-[14px] border border-hairline bg-surface p-[15px] transition-[border-color,box-shadow] duration-[140ms] ease-out hover:border-line-strong hover:shadow-card";
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(270px,100%),1fr))] gap-3.5";

function toneFor(terminal: TerminalView) {
  return terminal.group === "working" ? "working pulse" as const : terminal.group;
}

function MemberRow({
  terminal,
  onOpenTerminal,
}: {
  terminal: TerminalView;
  onOpenTerminal: (address: string) => void;
}) {
  const label = terminal.name || terminal.address;
  const role = `${terminal.labels.role || terminal.labels.bot || terminal.kind || "member"} · ${terminal.labels.team}`;
  const status = isFinishedTerminal(terminal) ? "已完成" : TERMINAL_GROUPS.find(entry => entry.key === terminal.group)?.zh;
  return (
    <button
      type="button"
      class="flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[9px] border border-hairline bg-canvas px-2.5 py-2 text-left transition-colors duration-[120ms] ease-out hover:border-line-strong hover:bg-hover"
      data-run-member={terminal.address}
      aria-label={`打开终端 ${label} ${role} ${status} ${terminal.address}`}
      onClick={() => onOpenTerminal(terminal.address)}
    >
      <span class="flex min-w-0 items-center gap-2">
        <Dot tone={toneFor(terminal)} />
        <span class="flex min-w-0 flex-col">
          <span class="overflow-hidden text-ellipsis whitespace-nowrap text-[12.5px] font-semibold text-ink">{label}</span>
          <span class="overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-muted">{role}</span>
        </span>
      </span>
      <span class="flex shrink-0 items-center gap-3 text-[11.5px] text-muted">
        <span>{status}</span>
        <span class="font-mono">{terminal.address}</span>
      </span>
    </button>
  );
}

function MemberRows({
  rows,
  onOpenTerminal,
  nested = false,
}: {
  rows: TerminalTreeRow<TerminalView>[];
  onOpenTerminal: (address: string) => void;
  nested?: boolean;
}) {
  return (
    <ul class={`m-0 flex list-none flex-col gap-1.5 p-0 ${nested ? "ml-3 border-l border-hairline pl-2.5" : ""}`}>
      {rows.map(row => (
        <li class="flex min-w-0 flex-col gap-1.5" key={row.terminal.address}>
          <MemberRow terminal={row.terminal} onOpenTerminal={onOpenTerminal} />
          {row.children.length ? (
            <MemberRows rows={row.children} onOpenTerminal={onOpenTerminal} nested />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function RunDetailModal({ run, onClose, onOpenTerminal }: {
  run: WorkspaceTerminalRun;
  onClose: () => void;
  onOpenTerminal: (address: string) => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const trigger = document.activeElement;
    dialog.current?.querySelector("button")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
      if (event.key !== "Tab") return;
      const buttons = dialog.current?.querySelectorAll("button");
      if (!buttons?.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, [onClose]);

  const forest = buildTerminalForest(run.members);
  const rows = [...forest.active, ...forest.finished].map(root => root.node);
  return (
    <div
      class="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,23,42,0.4)] p-4"
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={`${run.team} hc 成员树`}
        class="flex max-h-[84vh] w-[min(560px,92vw)] min-w-0 flex-col overflow-hidden rounded-[16px] border border-hairline bg-surface shadow-float"
      >
        <header class="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-4">
          <div class="min-w-0">
            <h2 class="m-0 truncate text-[16px] font-semibold text-ink">{run.team} · hc 成员树</h2>
            {run.runId ? <p class="mt-1 mb-0 break-all font-mono text-[11.5px] text-muted">runId · {run.runId}</p> : null}
          </div>
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} aria-label="关闭成员树" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </header>
        <div class="min-h-0 overflow-auto overscroll-contain px-5 py-4">
          <MemberRows rows={rows} onOpenTerminal={address => { onClose(); onOpenTerminal(address); }} />
        </div>
      </div>
    </div>
  );
}

function RunCard({ run, onOpen }: { run: WorkspaceTerminalRun; onOpen: () => void }) {
  const live = run.members.filter(member => !isFinishedTerminal(member)).length;
  const { leader, scope } = run;
  return (
    <button
      type="button"
      class={`${CARD} cursor-pointer text-left`}
      data-workspace-run={run.key}
      data-workspace-run-team={run.team}
      aria-haspopup="dialog"
      onClick={onOpen}
    >
      <span class="flex items-center justify-between gap-2">
        <strong class="truncate text-[14.5px] font-semibold text-ink">{run.team}</strong>
        <span class="inline-flex shrink-0 items-center gap-1.5 text-[11.5px] text-muted">
          <Dot tone={live ? "working pulse" : "finished"} />
          {live ? "运行中" : "已完成"}
        </span>
      </span>
      <span class="text-[13px] text-ink-secondary">{run.members.length} 成员 · {live} 运行中</span>
      <span class="flex items-center gap-2 text-[12px] text-muted">
        <span class="truncate" title="leader">{leader.name || leader.address}</span>
        {scope ? <span class="truncate" title={scope}>{scope}</span> : null}
      </span>
      <span class="flex items-center justify-between gap-2 border-t border-hairline pt-2 text-[11.5px] text-muted">
        <span class="font-mono">{run.runId?.slice(0, 8) ?? "—"}</span>
        <span>查看成员树 →</span>
      </span>
    </button>
  );
}

function StandaloneCard({
  terminal,
  onOpenTerminal,
}: {
  terminal: TerminalView;
  onOpenTerminal: (address: string) => void;
}) {
  const label = terminal.name || terminal.address;
  return (
    <button
      type="button"
      class={`${CARD} cursor-pointer text-left`}
      data-standalone-terminal={terminal.address}
      aria-label={`打开独立终端 ${label}`}
      onClick={() => onOpenTerminal(terminal.address)}
    >
      <span class="flex min-w-0 items-center justify-between gap-2">
        <span class="flex min-w-0 items-center gap-2">
          <Dot tone={toneFor(terminal)} />
          <strong class="overflow-hidden text-ellipsis whitespace-nowrap text-[13.5px] font-semibold text-ink">{label}</strong>
        </span>
        <span class="shrink-0 font-mono text-[11px] tabular-nums text-muted">{terminal.address}</span>
      </span>
      <span class="text-[12px] text-ink-secondary">{terminalCardMeta(terminal).join(" · ")}</span>
      <span class="flex items-center justify-between gap-2 border-t border-hairline pt-1.5 text-[11.5px] text-muted">
        <span class="font-mono">{terminal.labels.agent ? `${terminal.labels.agent}` : terminal.state}</span>
        <span>打开终端 →</span>
      </span>
    </button>
  );
}

export function WorkspaceRunsTab({
  home,
  terminals,
  onOpenTerminal,
}: {
  home: string | null;
  terminals: TerminalView[];
  onOpenTerminal: (address: string) => void;
}) {
  const [selected, setSelected] = useState<{ home: string; key: string } | null>(null);
  const close = useCallback(() => setSelected(null), []);
  if (!home) return <div class={EMPTY_STATE}>未选择工作区。</div>;
  const groups = workspaceTerminalGroups(terminals, home);
  const detail = selected?.home === home ? groups.runs.find(run => run.key === selected.key) : undefined;
  return (
    <div class="flex flex-col gap-7" data-workspace-runs="true">
      <section aria-label="Team Runs">
        <h2 class={SECTION_TITLE}><span>Team Runs · {groups.runs.length}</span></h2>
        {groups.runs.length ? (
          <div class={GRID}>
            {groups.runs.map(run => (
              <RunCard key={run.key} run={run} onOpen={() => setSelected({ home, key: run.key })} />
            ))}
          </div>
        ) : <div class={`${EMPTY_STATE} text-left`}>当前工作区暂无运行中的 Team Run。</div>}
      </section>
      <section aria-label="独立会话终端">
        <h2 class={SECTION_TITLE}><span>独立会话终端 · {groups.standalone.length}</span></h2>
        {groups.standalone.length ? (
          <div class={GRID}>
            {groups.standalone.map(terminal => (
              <StandaloneCard key={terminal.address} terminal={terminal} onOpenTerminal={onOpenTerminal} />
            ))}
          </div>
        ) : <div class={`${EMPTY_STATE} text-left`}>暂无独立终端。</div>}
      </section>
      {detail ? <RunDetailModal run={detail} onClose={close} onOpenTerminal={onOpenTerminal} /> : null}
    </div>
  );
}
