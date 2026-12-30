import { useState } from "preact/hooks";
import { BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { MarkdownView } from "../../shared/ui/MarkdownView.js";
import { formatFileBytes } from "../../shared/lib/file.js";
import { ImageLightbox } from "../../shared/ui/ImageLightbox.js";
import { useBoardImage } from "../../entities/board-resource/Image.js";
import type { SplitFile } from "../../entities/ask-item/types.js";

export function FileSplitPane({ file, onClose }: { file: SplitFile; onClose: () => void }) {
  const [dimensions, setDimensions] = useState<{ key: string; width: number; height: number } | null>(null);
  const [imageError, setImageError] = useState<{ key: string; message: string } | null>(null);
  const [lightboxKey, setLightboxKey] = useState<string | null>(null);
  const currentDimensions = dimensions && dimensions.key === file.key ? dimensions : null;
  const currentImageError = imageError && imageError.key === file.key ? imageError.message : null;
  const imageSource = file.kind === "image" ? file.rawUrl : undefined;
  const preview = useBoardImage(imageSource);
  const lightboxOpen = Boolean(imageSource) && lightboxKey === file.key;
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
      {file.loading ? (
        <div class="min-h-0 flex-1 overflow-y-auto px-7 pt-6 pb-16">
          <div class={EMPTY_STATE}>加载文件预览…</div>
        </div>
      ) : file.error ? (
        <div class="min-h-0 flex-1 overflow-y-auto px-7 pt-6 pb-16">
          <div class={EMPTY_STATE}>{file.error}</div>
        </div>
      ) : file.kind === "image" && !imageSource ? (
        <div class="min-h-0 flex-1 overflow-y-auto px-7 pt-6 pb-16">
          <div class={EMPTY_STATE}>图片预览地址不可用。</div>
        </div>
      ) : file.kind === "image" && (currentImageError || preview?.failed) ? (
        <div class="min-h-0 flex-1 overflow-y-auto px-7 pt-6 pb-16">
          <div class={EMPTY_STATE}>{currentImageError ?? "图片加载失败"}</div>
        </div>
      ) : file.kind === "image" && imageSource ? (
        <div class="flex min-h-0 flex-1 flex-col">
          <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline bg-subtle px-[18px] py-2 font-mono text-[11.5px] tabular-nums text-muted">
            <span>{file.mime ?? "image"}</span>
            <span>{currentDimensions ? `${currentDimensions.width} × ${currentDimensions.height}` : "尺寸加载中…"}</span>
            <span>{formatFileBytes(file.size)}</span>
          </div>
          <div class="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-canvas-soft p-4">
            <img
              key={imageSource}
              src={preview ? preview.src : imageSource}
              alt={file.name}
              class="max-h-full max-w-full cursor-zoom-in object-contain"
              title="点击放大预览"
              onClick={() => setLightboxKey(file.key)}
              onLoad={event => setDimensions({
                key: file.key,
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              })}
              onError={() => setImageError({
                key: file.key,
                message: "图片加载失败，原图可能已被移除或更新。",
              })}
            />
          </div>
          <div class="flex shrink-0 items-center justify-center border-t border-hairline bg-surface px-4 py-2">
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
              aria-label="全屏放大预览"
              onClick={() => setLightboxKey(file.key)}
            >
              <Icon name="maximize" size={13} /><span>放大预览</span>
            </button>
          </div>
        </div>
      ) : (
        <div class="min-h-0 flex-1 overflow-y-auto px-7 pt-6 pb-16 [&_.md-doc]:max-w-none">
          <MarkdownView source={file.content} />
        </div>
      )}
      {lightboxOpen && imageSource ? (
        <ImageLightbox
          preview={preview}
          images={[{ src: imageSource, label: file.name }]}
          index={0}
          onIndexChange={() => undefined}
          onClose={() => setLightboxKey(null)}
        />
      ) : null}
    </aside>
  );
}
