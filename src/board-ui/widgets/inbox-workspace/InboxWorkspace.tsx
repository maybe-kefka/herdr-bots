import type { BoardItem, SplitFile } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { DraftMap, ErrorMap } from "../../features/ask-form/model.js";
import { TriageList } from "./TriageList.js";
import { ItemDetail } from "./ItemDetail.js";
import { FileSplitPane } from "./FileSplitPane.js";

export function InboxWorkspace({
  listHeading,
  listItems,
  selected,
  selectedKey,
  anchorId,
  splitFile,
  drafts,
  errors,
  forwardTargets,
  visibleTerminals,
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
  selected: BoardItem | null;
  selectedKey: string | null;
  anchorId: string | null;
  splitFile: SplitFile | null;
  drafts: (key: string) => DraftMap;
  errors: (key: string) => ErrorMap;
  forwardTargets: Record<string, string>;
  visibleTerminals: TerminalView[];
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
  return (
    <div class="c-inbox-split">
      <TriageList
        heading={listHeading}
        items={listItems}
        selectedKey={selectedKeyActual}
        anchorId={anchorId}
        onSelect={onSelectItem}
      />
      <div class={`c-focus-wrap${splitFile ? " with-split-file" : ""}`}>
        <section class="c-focus-pane" aria-label="问题详情与表单">
          {selected
            ? <ItemDetail
                item={selected}
                draft={drafts(`${selected.home}|${selected.id}`)}
                errors={errors(`${selected.home}|${selected.id}`)}
                activeFileKey={splitFile ? splitFile.key : null}
                forwardTarget={forwardTargets[`${selected.home}|${selected.id}`] ?? ""}
                visibleTerminals={visibleTerminals}
                onOpenFile={onOpenFile}
                onDraftText={onDraftText}
                onDraftValue={onDraftValue}
                onSubmit={onSubmit}
                onDeliver={onDeliver}
                onForwardTargetChange={onForwardTargetChange}
                onOpenTerminal={onOpenTerminal}
                onToast={onToast}
              />
            : <div class="empty-state c-focus-empty">选择左侧条目查看详情并填写决策。</div>}
        </section>
        {splitFile ? <FileSplitPane file={splitFile} onClose={onCloseFile} /> : null}
      </div>
    </div>
  );
}
