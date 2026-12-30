import type { ComponentProps } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useBoardDownload } from "../../shared/api/useBoardDownload.js";
import { boardImageUrl, isProtectedResource } from "../../shared/api/client.js";
import { ImageLightbox as Lightbox } from "../../shared/ui/ImageLightbox.js";

interface Preview {
  url: string;
  src?: string;
  failed?: boolean;
}

export function useBoardImage(url: string | undefined) {
  const [loaded, setLoaded] = useState<Preview>();
  const protectedUrl = url && isProtectedResource(url) ? url : undefined;
  const actions = useBoardDownload(protectedUrl);
  useEffect(() => {
    if (!protectedUrl) return;
    const controller = new AbortController();
    const { signal } = controller;
    void boardImageUrl(protectedUrl, signal).then(src => {
      if (!signal.aborted) setLoaded({ url: protectedUrl, src });
    }).catch(() => {
      if (!signal.aborted) setLoaded({ url: protectedUrl, failed: true });
    });
    return () => controller.abort();
  }, [protectedUrl]);
  if (!protectedUrl) return undefined;
  return loaded?.url === protectedUrl ? { ...loaded, ...actions } : { url: protectedUrl, src: undefined, failed: false, ...actions };
}

export function BoardImage({ src, ...props }: ComponentProps<"img"> & { src: string }) {
  const preview = useBoardImage(src);
  if (preview?.failed) return <span role="alert">图片加载失败</span>;
  return <img {...props} src={preview ? preview.src : src} />;
}

export function ImageLightbox(props: ComponentProps<typeof Lightbox>) {
  const index = Math.min(Math.max(0, props.index), props.images.length - 1);
  const preview = useBoardImage(props.images[index]?.src);
  return <Lightbox {...props} preview={preview} />;
}
