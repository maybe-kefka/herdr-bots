import { useState } from "preact/hooks";
import { BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { MarkdownView } from "../../shared/ui/MarkdownView.js";
import { formatFileBytes } from "../../shared/lib/file.js";
import { isMarkdownPath } from "../../entities/fs-tree/model.js";
import { ImageLightbox } from "../../shared/ui/ImageLightbox.js";
import { useBoardImage } from "../../entities/board-resource/Image.js";
import type { FsPreviewState } from "../../features/fs-tree-browser/model.js";

function PreviewImage({
  path,
  src,
  mime,
  size,
}: {
  path: string;
  src: string;
  mime: string;
  size: number;
}) {
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const preview = useBoardImage(src);
  if (imageError || preview?.failed) {
    return <div class="p-6"><div class={EMPTY_STATE}>{imageError ?? "图片加载失败"}</div></div>;
  }
  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline bg-subtle px-4 py-2 font-mono text-[11.5px] tabular-nums text-muted">
        <span>{mime}</span>
        <span>{dimensions ? `${dimensions.width} × ${dimensions.height}` : "尺寸加载中…"}</span>
        <span>{formatFileBytes(size)}</span>
      </div>
      <div class="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-canvas-soft p-4">
        <img
          src={preview ? preview.src : src}
          alt={path}
          class="max-h-full max-w-full cursor-zoom-in object-contain"
          title="点击放大预览"
          onClick={() => setLightboxOpen(true)}
          onLoad={event => setDimensions({
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          })}
          onError={() => setImageError("图片加载失败，原文件可能已被移除或更新。")}
        />
      </div>
      <div class="flex shrink-0 items-center justify-center border-t border-hairline bg-surface px-4 py-2">
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
          aria-label="全屏放大预览"
          onClick={() => setLightboxOpen(true)}
        >
          <Icon name="maximize" size={13} /><span>放大预览</span>
        </button>
      </div>
      {lightboxOpen ? (
        <ImageLightbox
          preview={preview}
          images={[{ src, label: path }]}
          index={0}
          onIndexChange={() => undefined}
          onClose={() => setLightboxOpen(false)}
        />
      ) : null}
    </div>
  );
}

export function FsPreviewPane({
  preview,
  workspaceName,
  displayPath,
  onCopyPath,
  onLaunchDirectory,
  onClose,
  onRetry,
}: {
  preview: FsPreviewState | null;
  workspaceName: string;
  displayPath: string;
  onCopyPath: () => void;
  onLaunchDirectory: () => void;
  onClose: () => void;
  onRetry: () => void;
}) {
  const data = preview?.data ?? null;
  return (
    <div class="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <div
        class="flex min-h-[46px] shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-hairline bg-surface px-5 py-1.5"
        data-fs-preview-head="true"
      >
        <div class="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden font-mono text-[12px]" title={displayPath}>
          <span class="shrink-0 text-muted">{workspaceName}</span>
          <span class="shrink-0 text-line-strong">/</span>
          <span
            class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-medium text-ink"
            data-fs-preview-breadcrumb="true"
          >
            {displayPath}
          </span>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} data-fs-copy-path="true" onClick={onCopyPath}>
            <Icon name="copy" size={12} /><span>复制路径</span>
          </button>
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
            data-fs-preview-launch="true"
            title={`在此目录启动：${displayPath}`}
            onClick={onLaunchDirectory}
          >
            <Icon name="terminal" size={12} /><span>在此目录启动…</span>
          </button>
          {preview ? (
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} aria-label="关闭文件预览" title="关闭预览" onClick={onClose}>
              <Icon name="close" size={14} />
            </button>
          ) : null}
        </div>
      </div>
      {!preview ? (
        <div class="flex min-h-0 flex-1 items-center justify-center p-6">
          <div class={`${EMPTY_STATE} max-w-[420px]`}>选择左侧文件查看只读预览，或右键目录快捷启动 Bot。</div>
        </div>
      ) : preview.status === "loading" ? (
        <div class="min-h-0 flex-1 overflow-y-auto p-6"><div class={EMPTY_STATE}>加载文件预览…</div></div>
      ) : preview.status === "error" ? (
        <div class="flex min-h-0 flex-1 flex-col items-start gap-2 overflow-y-auto p-6" data-fs-preview-error={preview.missing ? "missing" : "error"}>
          <div class="w-full text-[12px] text-muted">
            {preview.missing ? "该文件已被删除或不存在，预览已失效，可重新加载或关闭。" : "文件过大或不可读，无法显示预览。"}
          </div>
          <div class={`w-full ${EMPTY_STATE}`}>{preview.error ?? "文件预览失败"}</div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={onRetry}>
              <Icon name="refresh" size={13} /><span>{preview.missing ? "重新加载" : "重试"}</span>
            </button>
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} onClick={onClose}>
              <span>关闭预览</span>
            </button>
          </div>
        </div>
      ) : data ? (
        data.kind === "image" && data.rawUrl ? (
          <PreviewImage
            key={preview.path}
            path={preview.path}
            src={data.rawUrl}
            mime={data.mime}
            size={data.size}
          />
        ) : isMarkdownPath(preview.path) ? (
          <div class="min-h-0 flex-1 overflow-y-auto px-6 py-5 [&_.md-doc]:max-w-none">
            <MarkdownView source={data.content ?? ""} />
          </div>
        ) : (
          <pre class="m-0 min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words bg-canvas-soft px-5 py-4 font-mono text-[12px] leading-[1.6] text-ink">
            {data.content ?? ""}
          </pre>
        )
      ) : (
        <div class="min-h-0 flex-1 overflow-y-auto p-6"><div class={EMPTY_STATE}>没有可预览的内容。</div></div>
      )}
    </div>
  );
}
