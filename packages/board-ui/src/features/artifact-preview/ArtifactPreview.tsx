import { useState } from "preact/hooks";
import { BTN_BASE, BTN_DEFAULT, BTN_SM } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { copyTextToClipboard } from "../../shared/lib/clipboard.js";
import { artifactAssetScopeLabel, artifactKindLabel, artifactOpenHref } from "../../entities/artifact/model.js";
import type { ArtifactView } from "../../entities/artifact/types.js";
import { HtmlArtifactView } from "./HtmlArtifactView.js";
import { ImageGallery } from "./ImageGallery.js";
import { MarkdownArtifactView } from "./MarkdownArtifactView.js";
import { UrlArtifactView } from "./UrlArtifactView.js";
import { FileArtifactView } from "./FileArtifactView.js";

export function ArtifactPreview({
  artifact,
  compact = false,
  onToast,
}: {
  artifact: ArtifactView;
  compact?: boolean;
  onToast?: (message: string, kind?: "ok" | "error") => void;
}) {
  const [revision, setRevision] = useState(0);
  const openHref = artifactOpenHref(artifact);
  const copyLink = () => {
    const absolute = new URL(openHref, window.location.origin).href;
    void copyTextToClipboard(absolute).then(ok => {
      onToast?.(ok ? "已复制制品链接" : "复制失败，请手动复制", ok ? "ok" : "error");
    });
  };
  return (
    <div class="flex h-full min-h-0 min-w-0 flex-col bg-surface" data-artifact-preview={artifact.id}>
      <div class={`flex shrink-0 items-center justify-between gap-2 border-b border-hairline bg-surface ${compact ? "h-[38px] px-3" : "h-[46px] px-3.5"}`}>
        <div class="flex min-w-0 items-center gap-1.5 overflow-hidden">
          <Icon name="artifact" size={14} />
          <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold text-ink">{artifact.title}</span>
          <span class="shrink-0 rounded-[5px] border border-hairline bg-subtle px-1.5 py-px font-mono text-[10.5px] leading-[1.4] text-muted">
            {artifactKindLabel(artifact.kind)}
          </span>
          <span
            class="shrink-0 rounded-[5px] border border-hairline bg-subtle px-1.5 py-px font-mono text-[10.5px] leading-[1.4] text-muted"
            data-artifact-asset-scope={artifactAssetScopeLabel(artifact)}
            data-artifact-scope-kind={artifact.assetScope.kind}
          >
            {artifactAssetScopeLabel(artifact)}
          </span>
          {artifact.scope ? (
            <span
              class="hidden shrink-0 rounded-[5px] border border-hairline bg-subtle px-1.5 py-px text-[10.5px] leading-[1.4] text-muted min-[1180px]:inline"
              data-artifact-scope-label={artifact.scope}
            >
              {artifact.scope}
            </span>
          ) : null}
          {artifact.name ? (
            <span class="hidden shrink-0 rounded-[5px] border border-hairline bg-subtle px-1.5 py-px font-mono text-[10.5px] leading-[1.4] text-muted min-[1180px]:inline" data-artifact-name={artifact.name}>
              name: {artifact.name}
            </span>
          ) : null}
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <a
            class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} no-underline`}
            href={openHref}
            target="_blank"
            rel="noopener noreferrer"
            title="在新标签页打开"
            aria-label="在新标签页打开"
          >
            <Icon name="arrowUpRight" size={13} />
            <span class="max-[1180px]:hidden">新标签页</span>
          </a>
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={copyLink} title="复制链接" aria-label="复制链接">
            <Icon name="copy" size={13} />
          </button>
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
            onClick={() => setRevision(value => value + 1)}
            title="刷新预览"
            aria-label="刷新预览"
          >
            <Icon name="refresh" size={13} />
          </button>
        </div>
      </div>
      <div class="flex min-h-0 min-w-0 flex-1 flex-col">
        {artifact.kind === "html" ? <HtmlArtifactView artifact={artifact} revision={revision} compact={compact} />
          : artifact.kind === "images" ? <ImageGallery artifact={artifact} revision={revision} compact={compact} />
            : artifact.kind === "markdown" ? <MarkdownArtifactView artifact={artifact} revision={revision} />
              : artifact.kind === "url" ? <UrlArtifactView artifact={artifact} onToast={onToast} />
                : <FileArtifactView artifact={artifact} revision={revision} onToast={onToast} />}
      </div>
    </div>
  );
}
