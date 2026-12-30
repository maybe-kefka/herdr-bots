import type { BoardTerminalView } from "@herdr-bots/protocol/terminal-types";
import { baseName } from "../../shared/lib/path.js";
import { relativeTime } from "../../shared/lib/text.js";
import { Dot } from "../../shared/ui/Dot.js";
import { isDelivering, isFailedItem, itemDotClass, itemKey } from "./model.js";
import type { BoardItem } from "./types.js";

const ROW_BASE = "relative isolate flex w-full cursor-pointer flex-col gap-1.5 border-0 border-b border-hairline px-4 py-[14px] text-left transition-colors duration-[120ms] ease-out";
const ROW_IDLE = "bg-transparent hover:bg-hover";
const ROW_ACTIVE = "bg-hover shadow-[inset_2.5px_0_0_var(--color-ink-secondary)] hover:bg-hover";

export function AskDeliveryInfo({ item, terminals }: {
  item: BoardItem;
  terminals: readonly Pick<BoardTerminalView, "address" | "name" | "state" | "status">[];
}) {
  const target = item.delivery?.target || item.replyTo;
  if (!isDelivering(item)) {
    return <>目标终端 <strong class="font-mono tabular-nums">{target || "-"}</strong> · 尝试 {item.delivery?.attempts ?? 0} 次</>;
  }
  if (!target) return <>已排队，等待确认投递目标</>;
  const terminal = terminals.find(entry => entry.address === target) ?? terminals.find(entry => entry.name === target);
  const status = terminal?.state === "live" ? terminal.status : terminal?.state;
  if (terminal?.state === "live" && status === "working") {
    return <>排队等待 {target} 空闲后自动投递（当前 working）</>;
  }
  return <>排队等待投递至 {target}（{status ? `当前 ${status}` : "终端状态暂不可用"}）</>;
}

export function AskItemRow({
  item,
  active,
  anchorHighlight,
  sseConnected = true,
  onSelect,
}: {
  item: BoardItem;
  active: boolean;
  anchorHighlight: boolean;
  sseConnected?: boolean;
  onSelect: () => void;
}) {
  const key = itemKey(item);
  const stateNote = isFailedItem(item)
    ? <span class="font-[550] text-danger">投递失败</span>
    : isDelivering(item)
      ? sseConnected
        ? <span class="font-[550] text-muted">投递中</span>
        : <span data-delivery-offline="true" class="font-[550] text-attention" title="SSE 断线，正在重连">投递中 · 看板离线 · 重连中</span>
      : null;
  return (
    <button
      type="button"
      class={`${ROW_BASE} ${active ? ROW_ACTIVE : ROW_IDLE}${anchorHighlight ? " anchor-highlight" : ""}`}
      data-item-key={key}
      onClick={onSelect}
    >
      <div class="flex items-start gap-[9px]">
        <Dot tone={itemDotClass(item)} class="mt-[6px]" />
        <span class={`line-clamp-2 text-[13.5px] leading-[1.42] text-ink ${active ? "font-semibold" : "font-[550]"}`}>{item.title}</span>
      </div>
      <div class="flex items-center justify-between gap-2 pl-4 text-[12px] text-muted">
        <span>{baseName(item.home)} · {item.bot ?? "-"}</span>
        <span class="inline-flex shrink-0 items-center gap-1.5">{stateNote}<span>{relativeTime(item.createdAt)}</span></span>
      </div>
    </button>
  );
}
