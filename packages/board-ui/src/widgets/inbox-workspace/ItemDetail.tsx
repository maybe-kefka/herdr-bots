import { useEffect, useState } from "preact/hooks";
import { Icon } from "../../shared/ui/Icon.js";
import { Dot } from "../../shared/ui/Dot.js";
import { baseName } from "../../shared/lib/path.js";
import { relativeTime } from "../../shared/lib/text.js";
import { itemAssetScopeLabel, itemKey, itemStatusText, itemDotClass } from "../../entities/ask-item/model.js";
import type { BoardItem } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { ArtifactView } from "../../entities/artifact/types.js";
import { artifactAssetScopeLabel, artifactKey, artifactKindLabel } from "../../entities/artifact/model.js";
import { AskForm } from "../../features/ask-form/AskForm.js";
import { ArtifactPreview } from "../../features/artifact-preview/ArtifactPreview.js";
import type { DraftMap, ErrorMap } from "../../features/ask-form/model.js";
import { AnsweredDetail } from "./AnsweredDetail.js";

const FILE_CHIP = "inline-flex cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 py-[5px] font-mono text-[12px] transition-[border-color,background-color,color] duration-[140ms] ease-out";
const FILE_CHIP_ACTIVE = "border-line-strong bg-hover text-ink";
const FILE_CHIP_IDLE = "border-hairline bg-subtle text-ink-secondary hover:border-line-strong hover:bg-surface hover:text-ink";

export interface InboxTaskLink {
  title: string;
  open: () => void;
}

export function ItemDetail({
  item,
  taskLink,
  draft,
  errors,
  activeFileKey,
  forwardTarget,
  terminals,
  sseConnected,
  artifacts,
  onOpenFile,
  onDraftText,
  onDraftValue,
  onSubmit,
  onDeliver,
  onForwardTargetChange,
  onOpenTerminal,
  onToast,
}: {
  item: BoardItem;
  taskLink: InboxTaskLink | null;
  draft: DraftMap;
  errors: ErrorMap;
  activeFileKey: string | null;
  forwardTarget: string;
  terminals: TerminalView[];
  sseConnected: boolean;
  artifacts: ArtifactView[];
  onOpenFile: (item: BoardItem, path: string) => void;
  onDraftText: (key: string, fieldName: string, value: string) => void;
  onDraftValue: (key: string, fieldName: string, value: unknown) => void;
  onSubmit: (item: BoardItem) => void;
  onDeliver: (item: BoardItem, replyTo: string | null) => void;
  onForwardTargetChange: (key: string, target: string) => void;
  onOpenTerminal: (idOrName: string | null) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const key = itemKey(item);
  const itemFiles = item.files ?? [];
  const linkedArtifacts = (item.artifacts ?? [])
    .map(id => artifacts.find(artifact => artifact.home === item.home && artifact.id === id))
    .filter((artifact): artifact is ArtifactView => Boolean(artifact));
  const [openArtifactKey, setOpenArtifactKey] = useState<string | null>(null);
  useEffect(() => {
    setOpenArtifactKey(null);
  }, [item.home, item.id]);
  const activeArtifact = linkedArtifacts.find(artifact => artifactKey(artifact) === openArtifactKey) ?? null;
  const metaParts = [
    item.id,
    baseName(item.home),
    `${item.bot ?? "-"}${item.team ? ` · ${item.team}${item.runId ? `/${item.runId.slice(0, 8)}` : ""}` : ""}`,
    relativeTime(item.createdAt),
  ];
  return (
    <div class="mx-auto flex max-w-[650px] flex-col gap-[22px] rounded-[10px]" data-item-key={key}>
      <header class="flex flex-col gap-2.5 border-b border-hairline pb-[18px]">
        <h1 class="m-0 text-[21px] leading-[1.32] font-[680] tracking-[-0.022em] text-ink">{item.title}</h1>
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[12.5px] text-muted">
          <span class="inline-flex items-center gap-1.5 font-[550] text-ink-secondary">
            <Dot tone={itemDotClass(item)} /><span>{itemStatusText(item)}</span>
          </span>
          <span class="text-line-strong" aria-hidden="true">·</span>
          <span class="text-muted">{metaParts.join(" · ")}</span>
          <span class="rounded-[5px] border border-hairline bg-subtle px-1.5 py-px font-mono text-[10.5px] text-muted" data-item-asset-scope={itemAssetScopeLabel(item)} data-item-scope-kind={item.assetScope.kind}>
            {itemAssetScopeLabel(item)}
          </span>
          {item.scope ? <span class="rounded-[5px] border border-hairline bg-subtle px-1.5 py-px text-[10.5px] text-muted" data-item-scope-label={item.scope}>{item.scope}</span> : null}
          {item.replyTo ? (
            <button
              type="button"
              class="inline-flex cursor-pointer items-center gap-[5px] rounded-[5px] border border-hairline bg-subtle px-[7px] py-[2px] font-mono text-[11.5px] tabular-nums text-ink-secondary transition-[border-color,color,background-color] duration-[140ms] ease-out hover:border-line-strong hover:bg-surface hover:text-ink"
              title="检视发起终端"
              onClick={() => onOpenTerminal(item.replyTo)}
            >
              <Icon name="terminal" size={12} /><span>{item.replyTo}</span>
            </button>
          ) : null}
        </div>
        {taskLink && (
          <button
            type="button"
            class="inline-flex max-w-full cursor-pointer items-center gap-1.5 self-start rounded-md border border-hairline bg-subtle px-2.5 py-1.5 text-[13px] font-medium text-ink-secondary hover:border-line-strong hover:bg-hover hover:text-ink"
            title={taskLink.title}
            onClick={taskLink.open}
          >
            <span class="truncate">查看任务 · {taskLink.title}</span>
            <Icon name="arrowUpRight" size={14} />
          </button>
        )}
      </header>

      {item.summary ? <p class="m-0 max-w-[66ch] text-[14px] leading-[1.7] text-ink-secondary">{item.summary}</p> : null}

      {linkedArtifacts.length ? (
        <div class="flex flex-col gap-2" aria-label="关联制品">
          <div class="flex flex-wrap items-center gap-2">
            {linkedArtifacts.map(artifact => {
              const linkedKey = artifactKey(artifact);
              const active = activeArtifact !== null && artifactKey(activeArtifact) === linkedKey;
              return (
                <button
                  type="button"
                  key={linkedKey}
                  class={`${FILE_CHIP} ${active ? FILE_CHIP_ACTIVE : FILE_CHIP_IDLE}`}
                  title="点击展开或收起制品内联预览"
                  onClick={() => setOpenArtifactKey(active ? null : linkedKey)}
                >
                  <Icon name="artifact" size={13} />
                  <span>{artifact.title}</span>
                  <span class="text-[10.5px] text-muted">{artifactKindLabel(artifact.kind)}</span>
                  <span class="font-mono text-[10.5px] text-muted" data-artifact-asset-scope={artifactAssetScopeLabel(artifact)} data-artifact-scope-kind={artifact.assetScope.kind}>
                    {artifactAssetScopeLabel(artifact)}
                  </span>
                  {artifact.scope ? <span class="text-[10.5px] text-muted" data-artifact-scope-label={artifact.scope}>{artifact.scope}</span> : null}
                </button>
              );
            })}
          </div>
          {activeArtifact ? (
            <div class="h-[420px] min-h-[280px] overflow-hidden rounded-md border border-hairline bg-surface">
              <ArtifactPreview artifact={activeArtifact} compact onToast={onToast} />
            </div>
          ) : null}
        </div>
      ) : null}

      {itemFiles.length ? (
        <div class="flex flex-wrap items-center gap-2" aria-label="关联只读文档">
          {itemFiles.map(path => {
            const fileKey = `${key}|${path}`;
            const active = activeFileKey === fileKey;
            return (
              <button
                type="button"
                key={path}
                class={`${FILE_CHIP} ${active ? FILE_CHIP_ACTIVE : FILE_CHIP_IDLE}`}
                title="点击展开只读文档对照"
                onClick={() => onOpenFile(item, path)}
              >
                <Icon name="file" size={13} /><span>{baseName(path)}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {item.status === "open" ? (
        <AskForm
          item={item}
          draft={draft}
          errors={errors}
          onTextChange={(fieldName, value) => onDraftText(key, fieldName, value)}
          onValueChange={(fieldName, value) => onDraftValue(key, fieldName, value)}
          onSubmit={() => onSubmit(item)}
          onOpenTerminal={onOpenTerminal}
        />
      ) : (
        <AnsweredDetail
          item={item}
          forwardTarget={forwardTarget}
          sseConnected={sseConnected}
          onForwardTargetChange={target => onForwardTargetChange(key, target)}
          onDeliver={onDeliver}
          terminals={terminals}
          onToast={onToast}
        />
      )}
    </div>
  );
}
