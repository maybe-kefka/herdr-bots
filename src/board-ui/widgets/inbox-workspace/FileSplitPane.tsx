import { Icon } from "../../shared/ui/Icon.js";
import { MarkdownView } from "../../shared/ui/MarkdownView.js";
import type { SplitFile } from "../../entities/ask-item/types.js";

export function FileSplitPane({ file, onClose }: { file: SplitFile; onClose: () => void }) {
  return (
    <aside class="c-inline-file-pane" aria-label="只读文档对照">
      <div class="c-file-pane-head">
        <div class="c-file-pane-title">
          <Icon name="file" size={14} /><span class="mono">{file.name}</span>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" aria-label="关闭文档对照" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div class="c-file-pane-body">
        {file.loading
          ? <div class="empty-state">加载只读文档…</div>
          : file.error
            ? <div class="empty-state">{file.error}</div>
            : <MarkdownView source={file.content} />}
      </div>
    </aside>
  );
}
