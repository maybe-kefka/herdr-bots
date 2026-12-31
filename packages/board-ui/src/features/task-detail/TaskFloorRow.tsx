import { CollapsibleMarkdown } from "../../shared/ui/CollapsibleMarkdown.js";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import type { TaskFloor } from "./floors.js";
import { TeamTraceTree } from "./TeamTraceTree.js";
import { TaskEventFlow } from "./TaskEventFlow.js";
import { useTaskSteps } from "./useTaskSteps.js";

type FloorProps = {
  floor: TaskFloor;
  onOpenTerminal: (idOrName: string | null) => void;
};

export function TaskFloorRow(props: FloorProps) {
  const { taskId, key, terminalId } = props.floor;
  return <ExecutionFloor key={`${taskId}:${key}:${terminalId}`} {...props} />;
}

function ExecutionFloor({ floor, onOpenTerminal }: FloorProps) {
  const { steps, finished, truncated } = useTaskSteps(floor);
  const live = floor.live && !finished;
  const terminal = floor.terminalId;
  const title = terminal ? `点击查看终端 ${terminal}` : undefined;
  const open = () => onOpenTerminal(terminal);
  const avatar = <BotAvatar name={floor.name} label={title} size={26} state={live ? "working" : "finished"} animate={false} />;

  return (
    <div
      class="relative flex gap-2.5 text-[13px]"
      data-task-floor="true"
      data-task-floor-key={floor.key}
      data-task-floor-role={floor.role}
      data-task-floor-terminal={terminal ?? ""}
      data-task-floor-live={live ? "true" : "false"}
    >
      {terminal ? (
        <button
          type="button" title={title} aria-label={title} data-task-floor-avatar="true"
          class="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-subtle p-0 hover:bg-accent-soft hover:ring-2 hover:ring-control"
          onClick={open}
        >{avatar}</button>
      ) : avatar}
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <div class="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted">
          {terminal ? (
            <button
              type="button" title={title} data-task-participant="true" data-task-participant-terminal={terminal}
              class="group inline-flex max-w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left font-semibold text-ink hover:text-accent"
              onClick={open}
            >
              <span class="truncate">{floor.label}</span>
              <code class="shrink-0 text-[11px] font-normal text-muted group-hover:text-accent">{terminal}</code>
            </button>
          ) : <span class="font-semibold text-ink">{floor.label}</span>}
          <span class="rounded-sm border border-hairline bg-subtle px-1.5 font-mono text-[11px] [overflow-wrap:anywhere]" data-task-floor-tag="true">{floor.tag}</span>
          {!live ? <span class="text-[11.5px]" data-task-floor-status="true">{floor.live ? "已结束" : floor.toggleLabel}</span> : null}
        </div>
        {live || steps.length ? (
          <TaskEventFlow key={live ? "live" : "ended"} steps={steps} live={live} truncated={truncated} />
        ) : null}
        {floor.trace && floor.trace.length > 1 ? (
          <TeamTraceTree key={live ? "live-team" : "ended-team"} floor={{ ...floor, live }} onOpenTerminal={onOpenTerminal} />
        ) : null}
        {floor.conclusion ? (
          <div class="text-ink" data-task-floor-conclusion="true"><CollapsibleMarkdown source={floor.conclusion} /></div>
        ) : null}
      </div>
    </div>
  );
}
