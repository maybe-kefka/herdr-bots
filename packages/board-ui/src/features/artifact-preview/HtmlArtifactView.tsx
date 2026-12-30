import { EMPTY_STATE } from "../../shared/ui/classes.js";
import { artifactOpenHref } from "../../entities/artifact/model.js";
import type { ArtifactView } from "../../entities/artifact/types.js";

export function HtmlArtifactView({
  artifact,
  revision,
  compact,
}: {
  artifact: ArtifactView;
  revision: number;
  compact: boolean;
}) {
  if (!artifact.exists) {
    return <div class={`${EMPTY_STATE} m-4`}>源文件或目录已不存在，请检查磁盘后重新登记。</div>;
  }
  if (!artifact.sandboxPath) {
    return <div class={`${EMPTY_STATE} m-4`}>该制品缺少本地沙箱入口。</div>;
  }
  return (
    <div class="flex min-h-0 flex-1 flex-col bg-pane">
      <iframe
        key={revision}
        class="min-h-0 w-full flex-1 border-0 bg-white"
        src={artifactOpenHref(artifact)}
        title={`${artifact.title} 沙箱预览`}
        sandbox="allow-scripts allow-forms"
        loading="lazy"
      />
      {compact ? null : (
        <div class="shrink-0 border-t border-hairline bg-subtle px-3.5 py-1.5 text-[11.5px] text-muted">
          不透明源沙箱预览：iframe 运行在独立 null 源，可加载同目录相对资源，但无法读取看板 Cookie 或 /api/*
        </div>
      )}
    </div>
  );
}
