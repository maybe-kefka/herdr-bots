import { useEffect, useRef } from "preact/hooks";
import { BTN_BASE, BTN_GHOST, BTN_SM, CHIP_BASE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { formatFileBytes } from "../../shared/lib/file.js";
import { clipboardFiles, type StagedAttachment, type UploadFileLike } from "./model.js";

export function AttachmentPicker({
  attachments,
  onAddFiles,
  onRemove,
}: {
  attachments: readonly StagedAttachment[];
  onAddFiles: (files: UploadFileLike[]) => void;
  onRemove: (id: string) => void;
}) {
  const addFilesRef = useRef(onAddFiles);
  addFilesRef.current = onAddFiles;

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = clipboardFiles(event.clipboardData);
      if (files.length === 0) return;
      event.preventDefault();
      addFilesRef.current(files);
    };
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
  }, []);

  return (
    <section class="flex flex-col gap-2" data-task-attachments-section="true">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="m-0 text-[12px] font-semibold tracking-[0.03em] text-muted uppercase">附件</h3>
          <p class="mt-1 mb-0 text-[11.5px] text-muted">
            支持 Ctrl+V 粘贴截图或选择文件，单个 ≤5 MiB，最多 6 个（图片、文本、Markdown、JSON、PDF）
          </p>
        </div>
        <label class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST} cursor-pointer`}>
          <Icon name="file" size={13} /><span>选择文件</span>
          <input
            type="file"
            multiple
            data-task-attachment-input="true"
            class="sr-only"
            onChange={event => {
              const input = event.currentTarget as HTMLInputElement;
              const files = input.files ? Array.from(input.files) : [];
              input.value = "";
              if (files.length > 0) onAddFiles(files as unknown as UploadFileLike[]);
            }}
          />
        </label>
      </div>
      {attachments.length > 0 ? (
        <ul class="m-0 flex list-none flex-col gap-1.5 p-0">
          {attachments.map(attachment => (
            <li
              key={attachment.id}
              data-task-staged-attachment={attachment.name}
              class="flex items-center justify-between gap-2 rounded-sm border border-hairline bg-canvas-soft px-2.5 py-1.5"
            >
              <span class="flex min-w-0 items-center gap-2">
                <Icon name="file" size={13} />
                <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[12.5px] text-ink" title={attachment.name}>
                  {attachment.name}
                </span>
                <span class={`${CHIP_BASE} shrink-0 font-mono text-[10px]`}>{formatFileBytes(attachment.size)}</span>
              </span>
              <button
                type="button"
                class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
                aria-label={`移除附件 ${attachment.name}`}
                onClick={() => onRemove(attachment.id)}
              >
                <Icon name="close" size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
