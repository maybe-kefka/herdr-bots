import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { relativeTime } from "../../shared/lib/text.js";
import { itemKey, itemStatusText, itemDotClass } from "../../entities/ask-item/model.js";
import type { BoardItem } from "../../entities/ask-item/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import { AskForm } from "../../features/ask-form/AskForm.js";
import type { DraftMap, ErrorMap } from "../../features/ask-form/model.js";
import { AnsweredDetail } from "./AnsweredDetail.js";

export function ItemDetail({
  item,
  draft,
  errors,
  activeFileKey,
  forwardTarget,
  visibleTerminals,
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
  draft: DraftMap;
  errors: ErrorMap;
  activeFileKey: string | null;
  forwardTarget: string;
  visibleTerminals: TerminalView[];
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
  const metaParts = [
    item.id,
    baseName(item.home),
    `${item.bot ?? "-"}${item.team ? ` · ${item.team}${item.runId ? `/${item.runId.slice(0, 8)}` : ""}` : ""}`,
    relativeTime(item.createdAt),
  ];
  return (
    <div class="c-focus-inner" data-item-key={key}>
      <header class="c-focus-header">
        <h1 class="c-focus-title">{item.title}</h1>
        <div class="c-focus-meta-row">
          <span class="c-focus-status">
            <span class={`dot ${itemDotClass(item)}`} /><span>{itemStatusText(item)}</span>
          </span>
          <span class="c-meta-dot" aria-hidden="true">·</span>
          <span class="c-focus-meta-text">{metaParts.join(" · ")}</span>
          {item.replyTo ? (
            <button type="button" class="c-term-link mono" title="检视发起终端" onClick={() => onOpenTerminal(item.replyTo)}>
              <Icon name="terminal" size={12} /><span>{item.replyTo}</span>
            </button>
          ) : null}
        </div>
      </header>

      {item.summary ? <p class="ask-summary">{item.summary}</p> : null}

      {itemFiles.length ? (
        <div class="files-strip" aria-label="关联只读文档">
          {itemFiles.map(path => {
            const fileKey = `${key}|${path}`;
            return (
              <button
                type="button"
                key={path}
                class={`file-chip-btn${activeFileKey === fileKey ? " active" : ""}`}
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
          onForwardTargetChange={target => onForwardTargetChange(key, target)}
          onDeliver={onDeliver}
          visibleTerminals={visibleTerminals}
          onToast={onToast}
        />
      )}
    </div>
  );
}
