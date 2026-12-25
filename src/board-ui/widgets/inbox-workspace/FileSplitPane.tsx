import { BTN_BASE, BTN_GHOST, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { MarkdownView } from "../../shared/ui/MarkdownView.js";
import type { SplitFile } from "../../entities/ask-item/types.js";

export function FileSplitPane({ file, onClose }: { file: SplitFile; onClose: () => void }) {
  return (
    <aside class="flex min-h-0 flex-col border-l border-hairline bg-pane max-[1180px]:border-l-0 max-[1180px]:border-t max-[1180px]:border-hairline" aria-label="只读文档对照">
      <div class="flex h-[46px] shrink-0 items-center justify-between gap-2.5 border-b border-hairline bg-surface px-[18px]">
        <div class="inline-flex min-w-0 items-center gap-[7px] text-[12.5px] font-semibold text-ink">
          <Icon name="file" size={14} /><span class="font-mono tabular-nums">{file.name}</span>
        </div>
        <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} aria-label="关闭文档对照" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto px-7 pt-6 pb-16 [&_.md-doc]:max-w-none">
        {file.loading
          ? <div class={EMPTY_STATE}>加载只读文档…</div>
          : file.error
            ? <div class={EMPTY_STATE}>{file.error}</div>
            : <MarkdownView source={file.content} />}
      </div>
    </aside>
  );
}
