import { useState } from "preact/hooks";
import { BTN_BASE, BTN_DEFAULT, BTN_SM } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { copyTextToClipboard } from "../../shared/lib/clipboard.js";
import type { ArtifactView } from "../../entities/artifact/types.js";

export function UrlArtifactView({
  artifact,
  onToast,
}: {
  artifact: ArtifactView;
  onToast?: (message: string, kind?: "ok" | "error") => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const ok = await copyTextToClipboard(artifact.source);
    setCopied(ok);
    onToast?.(ok ? "已复制外链" : "复制失败，请手动复制", ok ? "ok" : "error");
  };
  return (
    <div class="min-h-0 flex-1 overflow-y-auto p-6">
      <div class="mx-auto flex max-w-[560px] flex-col gap-4 rounded-md border border-hairline bg-subtle p-5">
        <div class="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <Icon name="artifact" size={15} /><span>{artifact.title}</span>
        </div>
        <div class="break-all rounded-sm border border-hairline bg-surface px-3 py-2 font-mono text-[12px] text-ink-secondary">{artifact.source}</div>
        <div class="flex flex-wrap items-center gap-2">
          <a
            class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} no-underline`}
            href={artifact.source}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="arrowUpRight" size={13} /><span>在新标签页打开</span>
          </a>
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={() => void copy()}>
            <Icon name="copy" size={13} /><span>{copied ? "已复制" : "复制链接"}</span>
          </button>
        </div>
        <p class="m-0 text-[12px] leading-[1.6] text-muted">外部预览地址仅作为书签卡片保存，不会经过看板代理。</p>
      </div>
    </div>
  );
}
