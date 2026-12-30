import type { BoardItem, SplitFile } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { ArtifactView } from "../../entities/artifact/types.js";
import { EMPTY_STATE, SPLIT_VIEWPORT } from "../../shared/ui/classes.js";
import type { DraftMap, ErrorMap } from "../../features/ask-form/model.js";
import { TriageList } from "./TriageList.js";
import { ItemDetail, type InboxTaskLink } from "./ItemDetail.js";
import { FileSplitPane } from "./FileSplitPane.js";

export function InboxWorkspace({
  listHeading,
  listItems,
  artifacts,
  selected,
  taskLink,
  selectedKey,
  anchorId,
  splitFile,
  drafts,
  errors,
  forwardTargets,
  visibleTerminals,
  sseConnected,
  onSelectItem,
  onCloseFile,
  onOpenFile,
  onDraftText,
  onDraftValue,
  onSubmit,
  onDeliver,
  onForwardTargetChange,
  onOpenTerminal,
  onToast,
}: {
  listHeading: string;
  listItems: BoardItem[];
  artifacts: ArtifactView[];
  selected: BoardItem | null;
  taskLink: InboxTaskLink | null;
  selectedKey: string | null;
  anchorId: string | null;
  splitFile: SplitFile | null;
  drafts: (key: string) => DraftMap;
  errors: (key: string) => ErrorMap;
  forwardTargets: Record<string, string>;
  visibleTerminals: TerminalView[];
  sseConnected: boolean;
  onSelectItem: (key: string) => void;
  onCloseFile: () => void;
  onOpenFile: (item: BoardItem, path: string) => void;
  onDraftText: (key: string, fieldName: string, value: string) => void;
  onDraftValue: (key: string, fieldName: string, value: unknown) => void;
  onSubmit: (item: BoardItem) => void;
  onDeliver: (item: BoardItem, replyTo: string | null) => void;
  onForwardTargetChange: (key: string, target: string) => void;
  onOpenTerminal: (idOrName: string | null) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const selectedKeyActual = selected ? `${selected.home}|${selected.id}` : null;
  const focusWrap = splitFile
    ? "grid min-h-0 flex-1 grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)] overflow-hidden bg-canvas max-[1180px]:grid-cols-[minmax(0,1fr)]"
    : "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-hidden bg-canvas";
  return (
    <div class={SPLIT_VIEWPORT}>
    <div class="grid min-h-0 w-full flex-1 grid-cols-[296px_minmax(0,1fr)] max-[1180px]:grid-cols-[256px_minmax(0,1fr)] max-[820px]:grid-cols-[minmax(0,1fr)]" data-page-content="true">
      <TriageList
        heading={listHeading}
        items={listItems}
        selectedKey={selectedKeyActual}
        anchorId={anchorId}
        sseConnected={sseConnected}
        onSelect={onSelectItem}
      />
      <div class={focusWrap}>
        <section class="overflow-y-auto px-11 pt-9 pb-20 max-[1180px]:px-7 max-[1180px]:pt-7 max-[1180px]:pb-[72px] max-[820px]:px-4 max-[820px]:pt-5 max-[820px]:pb-[76px]" aria-label="问题详情与表单">
          {selected
            ? <ItemDetail
                item={selected}
                taskLink={taskLink}
                draft={drafts(`${selected.home}|${selected.id}`)}
                errors={errors(`${selected.home}|${selected.id}`)}
                activeFileKey={splitFile ? splitFile.key : null}
                forwardTarget={forwardTargets[`${selected.home}|${selected.id}`] ?? ""}
                visibleTerminals={visibleTerminals}
                sseConnected={sseConnected}
                artifacts={artifacts}
                onOpenFile={onOpenFile}
                onDraftText={onDraftText}
                onDraftValue={onDraftValue}
                onSubmit={onSubmit}
                onDeliver={onDeliver}
                onForwardTargetChange={onForwardTargetChange}
                onOpenTerminal={onOpenTerminal}
                onToast={onToast}
              />
            : <div class={`${EMPTY_STATE} m-4`}>选择左侧条目查看详情并填写决策。</div>}
        </section>
        {splitFile ? <FileSplitPane file={splitFile} onClose={onCloseFile} /> : null}
      </div>
    </div>
    </div>
  );
}
