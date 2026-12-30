import { useState } from "preact/hooks";
import { isProtectedResource } from "../../shared/api/client.js";
import { useBoardDownload } from "../../shared/api/useBoardDownload.js";
import { taskAttachmentView } from "../../entities/task/model.js";
import type { TaskAttachmentView, TaskMessageEvent } from "../../entities/task/types.js";
import { Icon } from "../../shared/ui/Icon.js";
import { BoardImage, ImageLightbox } from "../../entities/board-resource/Image.js";

export function TaskFileLink({ file }: { file: TaskAttachmentView }) {
  const { download, status } = useBoardDownload(file.url);
  const props = {
    title: file.name,
    "data-task-attachment": file.name,
    class: "inline-flex max-w-full items-center gap-1.5 rounded-[6px] border border-hairline bg-subtle px-2 py-1 text-[12px] text-ink-secondary no-underline hover:border-line-strong",
  };
  const label = <><Icon name="file" size={13} /><span class="truncate">{file.name}</span></>;
  if (!isProtectedResource(file.url)) {
    return <a {...props} href={file.url} target="_blank" rel="noopener noreferrer">{label}</a>;
  }
  return (
    <button {...props} type="button" onClick={() => void download(file.name)} disabled={status === "loading"}>
      {label}{status === "loading" && "下载中…"}{status === "error" && "下载失败，点击重试"}
    </button>
  );
}

export function MessageAttachments({ event }: { event: TaskMessageEvent }) {
  const [imageIndex, setImageIndex] = useState<number | null>(null);
  const files = (event.attachments ?? []).map(file => taskAttachmentView(event.taskId, file.storageName, file.name));
  const images = files.filter(file => file.isImage).map(file => ({ src: file.url, label: file.name }));
  return (
    <div class="flex min-w-0 flex-wrap items-center gap-1.5">
      {images.map((image, index) => (
        <button
          key={image.src}
          type="button"
          title={`放大查看 ${image.label}`}
          class="cursor-zoom-in overflow-hidden rounded-[6px] border border-control bg-surface p-0 hover:border-line-strong"
          onClick={() => setImageIndex(index)}
        >
          <BoardImage src={image.src} alt={image.label} loading="lazy" class="block h-16 w-24 object-cover" />
        </button>
      ))}
      {files.filter(file => !file.isImage).map(file => <TaskFileLink key={file.url} file={file} />)}
      {imageIndex !== null ? (
        <ImageLightbox images={images} index={imageIndex} onIndexChange={setImageIndex} onClose={() => setImageIndex(null)} />
      ) : null}
    </div>
  );
}
