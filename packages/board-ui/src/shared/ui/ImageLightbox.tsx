import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./Icon.js";

const MIN_SCALE = 0.25;
const MAX_SCALE = 8;

function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(value * 100) / 100));
}

export interface LightboxImage {
  src: string;
  label: string;
}

interface ViewTransform {
  scale: number;
  x: number;
  y: number;
}

const DEFAULT_VIEW: ViewTransform = { scale: 1, x: 0, y: 0 };

export function ImageLightbox({
  images,
  preview,
  index,
  onIndexChange,
  onClose,
}: {
  images: LightboxImage[];
  preview?: {
    src?: string;
    failed?: boolean;
    status: "idle" | "loading" | "error";
    download: (name: string) => void;
  };
  index: number;
  onIndexChange: (next: number) => void;
  onClose: () => void;
}) {
  const safeIndex = Math.min(Math.max(0, index), Math.max(0, images.length - 1));
  const current = images[safeIndex];
  const [view, setView] = useState<ViewTransform>(DEFAULT_VIEW);
  const [dragging, setDragging] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const viewRef = useRef<ViewTransform>(DEFAULT_VIEW);
  viewRef.current = view;

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const resetView = () => setView(DEFAULT_VIEW);

  const zoomAt = (factor: number, clientX?: number, clientY?: number) => {
    setView(prev => {
      const nextScale = clampScale(prev.scale * factor);
      if (nextScale === prev.scale) return prev;
      const stage = stageRef.current;
      if (stage && clientX !== undefined && clientY !== undefined) {
        const rect = stage.getBoundingClientRect();
        const cx = clientX - (rect.left + rect.width / 2);
        const cy = clientY - (rect.top + rect.height / 2);
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: cx - (cx - prev.x) * ratio,
          y: cy - (cy - prev.y) * ratio,
        };
      }
      return { ...prev, scale: nextScale };
    });
  };

  useEffect(() => {
    resetView();
  }, [current?.src]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      // 兼容普通鼠标滚轮与触控板捏合（ctrlKey）的平滑缩放步进。
      const step = event.ctrlKey
        ? Math.exp(-event.deltaY * 0.01)
        : (event.deltaY < 0 ? 1.16 : 1 / 1.16);
      zoomAt(step, event.clientX, event.clientY);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [current?.src]);

  useLayoutEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (event.key === "ArrowLeft" && safeIndex > 0) {
        event.preventDefault();
        onIndexChange(safeIndex - 1);
      } else if (event.key === "ArrowRight" && safeIndex < images.length - 1) {
        event.preventDefault();
        onIndexChange(safeIndex + 1);
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomAt(1.25);
      } else if (event.key === "-") {
        event.preventDefault();
        zoomAt(1 / 1.25);
      } else if (event.key === "0") {
        event.preventDefault();
        resetView();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [safeIndex, images.length, onClose, onIndexChange]);

  if (!current) return null;

  const zoomNative = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.clientWidth) {
      setView({ scale: 2, x: 0, y: 0 });
      return;
    }
    const ratio = img.naturalWidth / img.clientWidth;
    setView({ scale: clampScale(ratio > 1.05 ? ratio : 2), x: 0, y: 0 });
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a")) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const currentView = viewRef.current;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: currentView.x,
      originY: currentView.y,
      moved: false,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
    setView(prev => ({ ...prev, x: drag.originX + dx, y: drag.originY + dy }));
  };

  const handlePointerUp = (event: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch { /* already released */ }
    if (!drag.moved && event.target === stageRef.current) {
      onClose();
    }
  };

  const handleDoubleClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a")) return;
    const currentView = viewRef.current;
    if (Math.abs(currentView.scale - 1) > 0.05 || Math.abs(currentView.x) > 4 || Math.abs(currentView.y) > 4) {
      resetView();
    } else {
      zoomAt(2.2, event.clientX, event.clientY);
    }
  };

  const hudBtn = "inline-flex h-8 items-center justify-center gap-1 rounded-sm border border-white/15 bg-white/10 px-2.5 text-[12px] font-medium text-slate-100 transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35";

  return (
    <div
      class="fixed inset-0 z-50 flex flex-col bg-slate-950/92 text-slate-100 backdrop-blur-[2px] select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`全屏预览 ${current.label}`}
    >
      <div class="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-slate-950/75 px-4">
        <div class="flex min-w-0 items-center gap-2.5">
          <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[12.5px] text-slate-200" title={current.label}>
            {current.label}
          </span>
          {images.length > 1 ? (
            <span class="shrink-0 rounded-pill border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-300">
              {safeIndex + 1} / {images.length}
            </span>
          ) : null}
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <button type="button" class={hudBtn} aria-label="缩小" title="缩小 (-)" onClick={() => zoomAt(1 / 1.25)}>
            <Icon name="zoomOut" size={14} />
          </button>
          <button
            type="button"
            class={`${hudBtn} min-w-[58px] font-mono tabular-nums`}
            aria-label="重置缩放"
            title="重置适应窗口 (0)"
            onClick={resetView}
          >
            {Math.round(view.scale * 100)}%
          </button>
          <button type="button" class={hudBtn} aria-label="放大" title="放大 (+)" onClick={() => zoomAt(1.25)}>
            <Icon name="zoomIn" size={14} />
          </button>
          <button type="button" class={hudBtn} aria-label="原始尺寸" title="1:1 原始像素" onClick={zoomNative}>
            1:1
          </button>
          {preview ? (
            <button type="button" class={hudBtn} aria-label="下载原图" disabled={preview.status === "loading"}
              onClick={() => preview.download(current.label)}>
              {preview.status === "loading" ? "下载中…" : preview.status === "error" ? "下载失败，点击重试" : "下载原图"}
            </button>
          ) : <a
            class={`${hudBtn} no-underline`}
            href={current.src}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="在新标签页打开原图"
            title="在新标签页打开原图"
          >
            <Icon name="arrowUpRight" size={14} />
          </a>}
          <button type="button" class={hudBtn} aria-label="关闭全屏预览" title="关闭 (Esc)" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        class={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDblClick={handleDoubleClick}
      >
        {preview?.failed && <span role="alert">图片加载失败</span>}
        <img
          ref={imgRef}
          src={preview ? preview.src : current.src}
          alt={current.label}
          draggable={false}
          class="max-h-[86vh] max-w-[92vw] object-contain will-change-transform"
          style={{
            transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
            transition: dragging ? "none" : "transform 80ms ease-out",
          }}
        />
        {images.length > 1 ? (
          <>
            <button
              type="button"
              class="absolute left-4 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-slate-900/75 text-slate-100 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-25"
              aria-label="上一张"
              title="上一张 (←)"
              disabled={safeIndex <= 0}
              onClick={() => onIndexChange(Math.max(0, safeIndex - 1))}
            >
              <Icon name="chevronLeft" size={18} />
            </button>
            <button
              type="button"
              class="absolute right-4 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-slate-900/75 text-slate-100 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-25"
              aria-label="下一张"
              title="下一张 (→)"
              disabled={safeIndex >= images.length - 1}
              onClick={() => onIndexChange(Math.min(images.length - 1, safeIndex + 1))}
            >
              <Icon name="chevronRight" size={18} />
            </button>
          </>
        ) : null}
      </div>

      <div class="flex h-9 shrink-0 items-center justify-center border-t border-white/10 bg-slate-950/75 px-4 text-[11.5px] text-slate-400">
        滚轮缩放 · 拖拽平移 · 双击放大/复位{images.length > 1 ? " · ←/→ 切图" : ""} · Esc 或点击空白关闭
      </div>
    </div>
  );
}
