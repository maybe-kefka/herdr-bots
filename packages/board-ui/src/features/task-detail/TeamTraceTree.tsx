import { useState } from "preact/hooks";
import type { TaskTraceNode } from "@herdr-bots/protocol/tasks";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import { Dot } from "../../shared/ui/Dot.js";
import { Icon } from "../../shared/ui/Icon.js";
import { TaskEventFlow } from "./TaskEventFlow.js";
import type { TaskFloor } from "./floors.js";
import { useTaskSteps } from "./useTaskSteps.js";

const STATUS: Record<string, string> = {
  working: "执行中", live: "运行中", done: "已完成", idle: "空闲", blocked: "已阻塞", error: "出错",
};

type TreeProps = { floor: TaskFloor; onOpenTerminal: (id: string) => void };
type Member = { node: TaskTraceNode; children: Member[] };

function MemberSteps({ floor, node }: { floor: TaskFloor; node: TaskTraceNode }) {
  const live = floor.live && !node.endedAt;
  const { steps, finished, truncated } = useTaskSteps({ ...floor, terminalId: node.terminalId, live });
  if (!steps.length && (!live || finished)) return <span class="text-muted">暂无可用步骤</span>;
  return <TaskEventFlow steps={steps} live={live && !finished} truncated={truncated} initiallyExpanded />;
}

function MemberRow({ member, ...props }: TreeProps & { member: Member }) {
  const { floor, onOpenTerminal } = props;
  const { node, children } = member;
  const [expanded, setExpanded] = useState(false);
  const { terminalId, scope, name } = node;
  const job = node.kind === "job";
  const ended = Boolean(node.endedAt);
  const runningJobs = floor.live && !ended && !expanded
    ? children.filter(child => child.node.kind === "job" && !child.node.endedAt).length : 0;
  const state = ended ? "已结束" : STATUS[node.status] ?? node.status;
  const tone = ended ? "finished" : node.status === "blocked" || node.status === "error" ? "attention"
    : node.status === "idle" || node.status === "done" ? "idle" : "working";
  const title = `点击查看终端 ${terminalId}`;
  return (
    <div data-team-node={terminalId} class="min-w-0 text-[12px]">
      <div class="flex min-h-7 flex-wrap items-center gap-x-2 text-muted">
        <button type="button" title={title} aria-label={title} data-task-participant-terminal={terminalId}
          class="inline-flex max-w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-ink hover:text-accent"
          onClick={() => onOpenTerminal(terminalId)}>
          <BotAvatar name={name} label={title} size={18} state={ended ? "finished" : "working"} animate={false} />
          <span class="truncate font-medium">{name}</span>
        </button>
        <span class="truncate">{job ? "job" : node.role}{scope ? ` · ${scope}` : ""}</span>
        <code class="text-[11px]">{terminalId}</code>
        <Dot tone={tone} />
        {job ? <span>{state}</span> : (
          <button type="button" data-team-toggle="true" aria-expanded={expanded ? "true" : "false"}
            aria-label={`${expanded ? "收起" : "展开"} ${terminalId} 执行步骤${children.length ? "和子项" : ""}`}
            class="inline-flex cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent px-1 py-0.5 hover:bg-subtle hover:text-ink"
            onClick={() => setExpanded(value => !value)}>
            <Icon name={expanded ? "chevronDown" : "chevronRight"} size={12} />{state} · 步骤{children.length ? "和子项" : ""}
          </button>
        )}
        {runningJobs ? <span>· {runningJobs} 个作业运行中</span> : null}
      </div>
      {expanded ? <>
        <MemberSteps floor={floor} node={node} />
        {children.length ? <MemberList {...props} members={children} /> : null}
      </> : null}
    </div>
  );
}

function counts(nodes: readonly TaskTraceNode[]) {
  const jobs = nodes.filter(node => node.kind === "job").length;
  const agents = nodes.length - jobs;
  return [agents && `${agents} 个子 Agent`, jobs && `${jobs} 个作业`].filter(Boolean).join(" · ");
}

function MemberList({ members, archive, ...props }: TreeProps & { members: Member[]; archive?: readonly TaskTraceNode[] }) {
  const [expanded, setExpanded] = useState(false);
  const grouped = archive ?? members.filter(member => member.node.endedAt).map(member => member.node);
  const visible = expanded ? members : members.filter(member => !archive && !member.node.endedAt);
  return <>
    {grouped.length ? (
      <button type="button" data-team-summary={archive ? "archive" : "ended"} aria-expanded={expanded ? "true" : "false"}
        class="inline-flex cursor-pointer items-center gap-1 self-start rounded-sm border-0 bg-transparent px-1 py-0.5 text-left text-[12px] text-muted hover:bg-subtle hover:text-ink"
        onClick={() => setExpanded(value => !value)}>
        <Icon name={expanded ? "chevronDown" : "chevronRight"} size={12} />
        {archive ? "含" : "已结束"} {counts(grouped)}
      </button>
    ) : null}
    {visible.length ? <ul class="m-0 ml-2 list-none border-l border-control pl-3">
      {visible.map(member => <li key={member.node.terminalId}>
        <MemberRow {...props} member={member} />
      </li>)}
    </ul> : null}
  </>;
}

export function TeamTraceTree(props: TreeProps) {
  const { terminalId, trace } = props.floor;
  if (!terminalId || !trace) return null;
  // Board supplies parents first. Attach each terminal once to keep traversal bounded.
  const roots: Member[] = [];
  const children = new Map<string, Member[]>([[terminalId, roots]]);
  const descendants = trace.slice(1);
  for (const node of descendants) {
    const siblings = node.parent && children.get(node.parent);
    if (!siblings || children.has(node.terminalId)) continue;
    const member: Member = { node, children: [] };
    siblings.push(member);
    children.set(node.terminalId, member.children);
  }
  return <MemberList {...props} members={roots} archive={props.floor.live ? undefined : descendants} />;
}
