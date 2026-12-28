import { buildTerminalForest, type TerminalTreeRow } from "../../../board/shared/terminal-tree.js";
import { workspaceTerminalGroups, type WorkspaceTerminalRun } from "../../entities/terminal/model.js";
import { terminalCardMeta } from "../../entities/terminal/model.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import { EMPTY_STATE } from "../../shared/ui/classes.js";
import { Dot } from "../../shared/ui/Dot.js";

const SECTION_TITLE = "mb-3 flex items-center gap-2 text-[12px] font-semibold tracking-[0.04em] text-muted uppercase";
const CARD = "flex min-w-0 flex-col gap-2 rounded-[14px] border border-hairline bg-surface p-[15px] transition-[border-color,box-shadow] duration-[140ms] ease-out hover:border-line-strong hover:shadow-card";
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-3.5";
const RUN_GRID = "grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2";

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
  const role = terminal.labels.role || terminal.labels.bot || terminal.kind || "member";
  return (
    <button
      type="button"
      class="flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[9px] border border-hairline bg-canvas px-2.5 py-2 text-left transition-colors duration-[120ms] ease-out hover:border-line-strong hover:bg-hover"
      data-run-member={terminal.address}
      aria-label={`打开终端 ${label}`}
      onClick={() => onOpenTerminal(terminal.address)}
    >
      <span class="flex min-w-0 items-center gap-2">
        <Dot tone={toneFor(terminal)} />
        <span class="flex min-w-0 flex-col">
          <span class="overflow-hidden text-ellipsis whitespace-nowrap text-[12.5px] font-semibold text-ink">{label}</span>
          <span class="overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-muted">{role}</span>
        </span>
      </span>
      <span class="shrink-0 font-mono text-[11px] tabular-nums text-muted">{terminal.address}</span>
    </button>
  );
}

function MemberRows({
  rows,
  onOpenTerminal,
  depth = 0,
}: {
  rows: TerminalTreeRow<TerminalView>[];
  onOpenTerminal: (address: string) => void;
  depth?: number;
}) {
  return (
    <div class={depth > 0 ? "ml-3 flex flex-col gap-1.5 border-l border-hairline pl-2.5" : "flex flex-col gap-1.5"}>
      {rows.map(row => (
        <div class="flex min-w-0 flex-col gap-1.5" key={row.terminal.address}>
          <MemberRow terminal={row.terminal} onOpenTerminal={onOpenTerminal} />
          {row.children.length ? (
            <MemberRows rows={row.children} onOpenTerminal={onOpenTerminal} depth={depth + 1} />
          ) : null}
        </div>
      ))}
    </div>
  );
}

function RunCard({
  run,
  onOpenTerminal,
}: {
  run: WorkspaceTerminalRun;
  onOpenTerminal: (address: string) => void;
}) {
  const forest = buildTerminalForest(run.members);
  const rows = [...forest.active, ...forest.finished].map(entry => entry.node);
  const label = run.runId ?? "team";
  return (
    <article class={`${CARD} col-span-full`} data-workspace-run={run.key} data-workspace-run-team={run.team}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <Dot tone={forest.active.length ? "working pulse" : "finished"} />
          <strong class="text-[14px] font-semibold text-ink">{run.team}</strong>
          <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[11.5px] text-muted">{label}</span>
        </div>
        <span class="rounded-pill border border-hairline bg-canvas px-2 py-px text-[11px] text-muted">{run.members.length} 成员</span>
      </div>
      <div class={RUN_GRID}>
        <MemberRows rows={rows} onOpenTerminal={onOpenTerminal} />
      </div>
    </article>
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
  if (!home) return <div class={EMPTY_STATE}>未选择工作区。</div>;
  const groups = workspaceTerminalGroups(terminals, home);
  return (
    <div class="flex flex-col gap-7" data-workspace-runs="true">
      <section aria-label="Team Runs">
        <h2 class={SECTION_TITLE}><span>Team Runs · {groups.runs.length}</span></h2>
        {groups.runs.length ? (
          <div class={GRID}>
            {groups.runs.map(run => (
              <RunCard key={run.key} run={run} onOpenTerminal={onOpenTerminal} />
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
    </div>
  );
}
