import { useEffect, useState } from "preact/hooks";
import { EMPTY_STATE, BTN_BASE, BTN_DEFAULT, BTN_SM } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { fetchArtifactEntries } from "../../shared/api/endpoints.js";
import { artifactEntryUrl } from "../../entities/artifact/model.js";
import type { ArtifactEntry, ArtifactView } from "../../entities/artifact/types.js";
import { ImageLightbox, type LightboxImage } from "../../shared/ui/ImageLightbox.js";

export function ImageGallery({
  artifact,
  revision,
  compact,
}: {
  artifact: ArtifactView;
  revision: number;
  compact: boolean;
}) {
  const [entries, setEntries] = useState<ArtifactEntry[] | null>(artifact.isDirectory ? null : []);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState("");
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    setLightboxOpen(false);
  }, [artifact.home, artifact.id]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    if (!artifact.isDirectory) {
      setEntries([]);
      setSelected(artifact.sandboxPath ?? "");
      return () => { cancelled = true; };
    }
    setEntries(null);
    fetchArtifactEntries<ArtifactEntry>(artifact.home, artifact.id).then(data => {
      if (cancelled) return;
      const images = data.entries.filter(entry => entry.image);
      setEntries(images);
      setSelected(previous => images.some(entry => entry.path === previous) ? previous : (images[0]?.path ?? ""));
    }).catch(errorValue => {
      if (cancelled) return;
      setEntries([]);
      setError(errorValue instanceof Error ? errorValue.message : String(errorValue));
    });
    return () => { cancelled = true; };
  }, [artifact.home, artifact.id, artifact.isDirectory, artifact.sandboxPath, revision]);

  if (!artifact.exists) return <div class={`${EMPTY_STATE} m-4`}>图片源文件或目录已不存在。</div>;
  if (artifact.isDirectory && entries === null) return <div class={`${EMPTY_STATE} m-4`}>加载图片目录…</div>;
  if (error) return <div class={`${EMPTY_STATE} m-4`}>{error}</div>;

  const images = entries ?? [];
  const currentPath = artifact.isDirectory
    ? (images.some(entry => entry.path === selected) ? selected : (images[0]?.path ?? ""))
    : "";
  const currentUrl = artifact.isDirectory
    ? (currentPath ? artifactEntryUrl(artifact, currentPath) : "")
    : (artifact.sandboxPath ?? "");
  if (!currentUrl) return <div class={`${EMPTY_STATE} m-4`}>目录中没有可预览的图片。</div>;
  const currentIndex = images.findIndex(entry => entry.path === currentPath);
  const thumbHeight = compact ? "max-h-[118px]" : "max-h-[170px]";
  const lightboxImages: LightboxImage[] = artifact.isDirectory
    ? images.map(entry => ({ src: artifactEntryUrl(artifact, entry.path), label: entry.path }))
    : [{ src: currentUrl, label: artifact.title }];

  return (
    <div class="flex min-h-0 flex-1 flex-col bg-pane">
      <div class="flex min-h-0 flex-1 flex-col gap-2.5 p-3">
        <div class="group relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-sm border border-hairline bg-surface">
          <img
            key={currentUrl}
            src={currentUrl}
            alt={currentPath || artifact.title}
            title="点击全屏预览（支持缩放与拖拽）"
            class="max-h-full max-w-full cursor-zoom-in object-contain"
            onClick={() => setLightboxOpen(true)}
          />
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} absolute right-2.5 bottom-2.5 bg-surface/90 opacity-0 shadow-sm backdrop-blur-[2px] transition-opacity group-hover:opacity-100 focus-visible:opacity-100`}
            aria-label="全屏放大预览"
            title="全屏放大预览"
            onClick={() => setLightboxOpen(true)}
          >
            <Icon name="maximize" size={13} /><span>放大预览</span>
          </button>
        </div>
        {artifact.isDirectory ? (
          <>
            <div class="flex shrink-0 flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
                  aria-label="上一张"
                  disabled={currentIndex <= 0}
                  onClick={() => setSelected(images[Math.max(0, currentIndex - 1)].path)}
                >
                  <Icon name="chevronLeft" size={13} /><span>上一张</span>
                </button>
                <button
                  type="button"
                  class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
                  aria-label="下一张"
                  disabled={currentIndex < 0 || currentIndex >= images.length - 1}
                  onClick={() => setSelected(images[Math.min(images.length - 1, currentIndex + 1)].path)}
                >
                  <span>下一张</span><Icon name="chevronRight" size={13} />
                </button>
                <span class="font-mono text-[11.5px] tabular-nums text-muted">
                  {currentIndex >= 0 ? `${currentIndex + 1}/${images.length}` : `0/${images.length}`}
                </span>
              </div>
              {currentPath ? (
                <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[11.5px] text-muted" title={currentPath}>{currentPath}</span>
              ) : null}
            </div>
            <div class={`grid shrink-0 grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2 overflow-y-auto ${thumbHeight}`}>
              {images.map(entry => {
                const active = entry.path === currentPath;
                return (
                  <button
                    type="button"
                    key={entry.path}
                    title={entry.path}
                    aria-label={`查看图片 ${entry.path}`}
                    onClick={() => setSelected(entry.path)}
                    class={`cursor-pointer overflow-hidden rounded-sm border p-1 transition-[border-color,background-color] duration-[120ms] ease-out ${active ? "border-line-strong bg-surface shadow-[inset_2.5px_0_0_var(--color-ink-secondary)]" : "border-hairline bg-subtle hover:border-line-strong hover:bg-surface"}`}
                  >
                    <img src={artifactEntryUrl(artifact, entry.path)} alt={entry.path} loading="lazy" class="h-[58px] w-full object-cover" />
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
      </div>
      {lightboxOpen ? (
        <ImageLightbox
          images={lightboxImages}
          index={artifact.isDirectory ? Math.max(0, currentIndex) : 0}
          onIndexChange={next => {
            if (artifact.isDirectory && images[next]) setSelected(images[next].path);
          }}
          onClose={() => setLightboxOpen(false)}
        />
      ) : null}
    </div>
  );
}
