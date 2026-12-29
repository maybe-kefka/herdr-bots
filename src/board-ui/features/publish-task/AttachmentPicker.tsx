import { useEffect, useRef } from "preact/hooks";
import { BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_SM, CHIP_BASE } from "../../shared/ui/classes.js";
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
      if (event.defaultPrevented) return;
      const files = clipboardFiles(event.clipboardData);
      if (files.length === 0) return;
      event.preventDefault();
      addFilesRef.current(files);
    };
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
  }, []);

  return (
    <section class="flex flex-col gap-2 rounded-[10px] border border-hairline bg-canvas-soft px-3 py-2.5" data-task-attachments-section="true">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <label class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} cursor-pointer`}>
            <Icon name="file" size={13} /><span>选择图片或文件</span>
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
          <span class="text-[11.5px] text-muted">
            支持直接 Ctrl+V 粘贴截图 · 单个 ≤5 MiB，最多 6 个
          </span>
        </div>
        {attachments.length > 0 ? (
          <span class={`${CHIP_BASE} font-mono text-[10.5px] tabular-nums`}>{attachments.length}/6</span>
        ) : null}
      </div>
      {attachments.length > 0 ? (
        <ul class="m-0 flex list-none flex-wrap gap-2 p-0">
          {attachments.map(attachment => {
            const isImage = attachment.mime.startsWith("image/");
            return (
              <li
                key={attachment.id}
                data-task-staged-attachment={attachment.name}
                class="flex max-w-full items-center gap-2 rounded-[8px] border border-hairline bg-surface px-2 py-1.5"
              >
                {isImage ? (
                  <img
                    src={`data:${attachment.mime};base64,${attachment.data}`}
                    alt={attachment.name}
                    data-task-staged-thumb="true"
                    class="block h-9 w-9 shrink-0 rounded-[5px] border border-hairline object-cover"
                  />
                ) : (
                  <Icon name="file" size={14} class="shrink-0 text-muted" />
                )}
                <div class="flex min-w-0 flex-col">
                  <span class="max-w-[160px] overflow-hidden text-ellipsis whitespace-nowrap text-[12px] font-medium text-ink" title={attachment.name}>
                    {attachment.name}
                  </span>
                  <span class="font-mono text-[10px] text-muted">{formatFileBytes(attachment.size)}</span>
                </div>
                <button
                  type="button"
                  class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST} h-6 w-6 px-0`}
                  aria-label={`移除附件 ${attachment.name}`}
                  onClick={() => onRemove(attachment.id)}
                >
                  <Icon name="close" size={12} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
