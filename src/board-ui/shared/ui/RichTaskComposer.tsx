import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { MAX_TASK_ATTACHMENTS, TASK_ATTACHMENT_MIMES } from "../../../board/shared/task-attachments.js";
import { BTN_BASE, BTN_GHOST, BTN_PRIMARY, BTN_SM } from "./classes.js";
import { Icon } from "./Icon.js";
import { ImageLightbox } from "./ImageLightbox.js";
import { clipboardFiles, stageAttachmentFiles, type StagedAttachment } from "./task-attachments.js";

const IMAGE_TYPES = TASK_ATTACHMENT_MIMES.filter(mime => mime.startsWith("image/")).join(",");
const FILE_TYPES = [...TASK_ATTACHMENT_MIMES, ".txt", ".md", ".markdown", ".json", ".pdf"].join(",");

export function useTaskComposer() {
  const [text, setText] = useState("");
  const [staged, setStaged] = useState<StagedAttachment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  async function add(files: File[], imagesOnly = false) {
    if (reading || !files.length) return;
    setReading(true);
    try {
      const result = await stageAttachmentFiles(files, staged, imagesOnly);
      setStaged([...staged, ...result.added]);
      setError(result.error);
    } finally {
      setReading(false);
    }
  }

  function remove(id: string) {
    setStaged(current => current.filter(file => file.id !== id));
    setError(null);
  }

  function reset() {
    setText("");
    setStaged([]);
    setError(null);
  }

  const attachments = staged.map(({ name, mime, data }) => ({ name, mime, data }));
  return { text, setText, staged, attachments, reading, error, add, remove, reset };
}

type Draft = ReturnType<typeof useTaskComposer>;

function Picker({ draft, disabled, imagesOnly = false }: { draft: Draft; disabled: boolean; imagesOnly?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const label = imagesOnly ? "添加图片" : "添加附件";
  return (
    <>
      <button type="button" class={`${BTN_BASE} ${BTN_GHOST} size-8`} disabled={disabled}
        aria-label={label} title={label} onClick={() => input.current?.click()}>
        <Icon name={imagesOnly ? "image" : "paperclip"} size={18} />
      </button>
      <input ref={input} type="file" hidden multiple disabled={disabled} accept={imagesOnly ? IMAGE_TYPES : FILE_TYPES}
        data-task-image-input={imagesOnly ? "true" : undefined}
        data-task-attachment-input={imagesOnly ? undefined : "true"}
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (!disabled) void draft.add(files, imagesOnly);
        }} />
    </>
  );
}

function updateEdges(strip: HTMLDivElement) {
  const end = strip.scrollWidth - strip.clientWidth - strip.scrollLeft;
  strip.style.setProperty("--fade-left", strip.scrollLeft > 2 ? "18px" : "0px");
  strip.style.setProperty("--fade-right", end > 2 ? "18px" : "0px");
}

function AttachmentStrip({ draft, busy }: { draft: Draft; busy: boolean }) {
  const [preview, setPreview] = useState<StagedAttachment | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const previousCount = useRef(0);
  const count = draft.staged.length;

  useLayoutEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    if (count > previousCount.current) strip.scrollLeft = strip.scrollWidth;
    previousCount.current = count;
    updateEdges(strip);
    const observer = new ResizeObserver(() => updateEdges(strip));
    observer.observe(strip);
    return () => observer.disconnect();
  }, [count]);

  return (
    <>
      <div ref={ref} aria-label="已添加的附件，可左右滚动" role="list"
        class="task-attachment-tags flex h-8 min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain"
        onScroll={event => updateEdges(event.currentTarget)}
        onWheel={event => {
          if (!event.deltaY || event.deltaX || event.ctrlKey) return;
          const strip = event.currentTarget;
          const max = strip.scrollWidth - strip.clientWidth;
          const unit = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? strip.clientWidth : 1;
          const next = Math.max(0, Math.min(max, strip.scrollLeft + event.deltaY * unit));
          if (next === strip.scrollLeft) return;
          strip.scrollLeft = next;
          event.preventDefault();
        }}>
        {draft.staged.map(file => (
          <span role="listitem" key={file.id} data-task-staged-attachment={file.name} title={file.name}
            class="flex h-[29px] max-w-[178px] shrink-0 items-center gap-1 rounded-sm border border-hairline bg-subtle pr-1 pl-1.5 text-[12px] text-ink-secondary">
            {file.mime.startsWith("image/") ? (
              <button type="button" aria-label={`预览 ${file.name}`} class="shrink-0 cursor-zoom-in rounded-[4px]"
                onClick={() => setPreview(file)}>
                <img data-task-staged-thumb="true" class="size-[21px] rounded-[4px] object-cover"
                  src={`data:${file.mime};base64,${file.data}`} alt={file.name} />
              </button>
            ) : <Icon name="file" size={14} class="shrink-0" />}
            <span class="truncate">{file.name}</span>
            <button type="button" class={`${BTN_BASE} ${BTN_GHOST} size-[22px] shrink-0`} disabled={busy}
              aria-label={`移除附件 ${file.name}`} onClick={() => draft.remove(file.id)}>
              <Icon name="close" size={13} />
            </button>
          </span>
        ))}
      </div>
      {preview && (
        <ImageLightbox images={[{ src: `data:${preview.mime};base64,${preview.data}`, label: preview.name }]}
          index={0} onIndexChange={() => {}} onClose={() => setPreview(null)} />
      )}
    </>
  );
}

interface ComposerProps {
  draft: Draft;
  disabled: boolean;
  followup?: { ownerLabel: string; isDone: boolean; onSend: () => void };
}

export function RichTaskComposer({ draft, disabled, followup }: ComposerProps) {
  const [dragging, setDragging] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const input = area.current;
    if (!input) return;
    input.style.height = "";
    if (input.scrollHeight > input.clientHeight) input.style.height = `${input.scrollHeight}px`;
  }, [draft.text]);

  const count = draft.staged.length;
  const busy = disabled || draft.reading;
  const full = count >= MAX_TASK_ATTACHMENTS;
  const canSend = !busy && (count > 0 || !!draft.text.trim());
  const id = followup ? "task-followup" : "task-prompt";
  const placeholder = !followup ? "补充背景、验收标准或需要查看的内容…"
    : followup.isDone ? "任务已结单，发送新消息将重新打开…" : `发给当前 Owner (${followup.ownerLabel})…`;
  const notes = (
    <>
      {draft.error && (
        <p role="alert" id={`${id}-error`} data-task-publish-error={followup ? undefined : "true"}
          class="text-[12px] break-all text-danger">{draft.error}</p>
      )}
      <p class="text-[11.5px] text-muted">
        {followup ? "Enter 发送 · Shift + Enter 换行" : `支持 Ctrl+V 粘贴截图或拖入文件 · 最多 ${MAX_TASK_ATTACHMENTS} 个，单个 ≤5 MiB，合计 ≤8 MiB`}
      </p>
    </>
  );
  return (
    <div class="flex min-w-0 flex-col gap-1">
      <div aria-busy={busy}
        class={`flex min-w-0 flex-col rounded-[10px] border shadow-card transition-[border-color,box-shadow] focus-within:shadow-[0_0_0_3px_var(--color-focus-ring)] ${dragging ? "border-accent bg-accent-soft" : "border-control bg-surface hover:border-line-strong focus-within:border-focus"}`}
        onDragOver={event => {
          if (!event.dataTransfer?.types.includes("Files")) return;
          event.preventDefault();
          setDragging(!busy);
        }}
        onDragLeave={event => {
          if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false);
        }}
        onDrop={event => {
          setDragging(false);
          if (!event.dataTransfer?.files.length) return;
          event.preventDefault();
          if (!busy) void draft.add(Array.from(event.dataTransfer.files));
        }}
        onPaste={event => {
          if (event.defaultPrevented || busy) return;
          const files = clipboardFiles(event.clipboardData);
          if (!files.length) return;
          event.preventDefault();
          void draft.add(files);
        }}>
        <textarea ref={area} id={id} rows={followup ? 2 : 4}
          aria-label={followup ? "追信息" : "任务说明"} aria-describedby={draft.error ? `${id}-error` : undefined}
          data-task-prompt-input={followup ? undefined : "true"} data-task-followup-input={followup ? "true" : undefined}
          class="max-h-[min(20dvh,180px)] w-full min-w-0 resize-none border-0 bg-transparent px-3 pt-2.5 pb-1 text-[13.5px] text-ink outline-none placeholder:text-muted"
          value={draft.text} disabled={disabled} placeholder={placeholder}
          onInput={event => draft.setText(event.currentTarget.value)}
          onKeyDown={event => {
            if (!followup || event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            if (canSend) followup.onSend();
          }} />
        <div class="flex min-w-0 flex-nowrap items-center gap-2 px-2 pt-0.5 pb-2">
          <div class="flex shrink-0 gap-px">
            <Picker draft={draft} imagesOnly disabled={busy || full} />
            <Picker draft={draft} disabled={busy || full} />
          </div>
          <AttachmentStrip draft={draft} busy={busy} />
          {followup ? (
            <button type="button" data-task-followup-submit="true" class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY} h-8 shrink-0`}
              disabled={!canSend} onClick={() => { if (canSend) followup.onSend(); }}>
              <Icon name="send" size={15} />{disabled ? "发送中…" : followup.isDone ? "重新打开" : "发送"}
            </button>
          ) : count > 0 && (
            <span class="shrink-0 px-1 font-mono text-[11px] text-muted tabular-nums">{count}/{MAX_TASK_ATTACHMENTS}</span>
          )}
        </div>
        {followup && <div class="flex flex-col gap-1 px-3 pb-2">{notes}</div>}
      </div>
      {!followup && notes}
    </div>
  );
}
