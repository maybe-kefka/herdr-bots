import { useEffect, useState } from "preact/hooks";
import {
  BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM, FIELD_CONTROL, FIELD_CONTROL_BASE,
} from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import {
  createBoardTask, fetchTaskHandlerCatalog, type TaskHandlerCatalogPayload,
} from "../../shared/api/endpoints.js";
import { loadUiPreference, saveUiPreference } from "../../shared/lib/ui-persistence.js";
import { handlerKey } from "../../entities/task/model.js";
import type { TaskHandlerEntry, TaskRecord } from "../../entities/task/types.js";
import { AttachmentPicker } from "./AttachmentPicker.js";
import { HandlerPicker } from "./HandlerPicker.js";
import { clipboardFiles, stageAttachmentFiles, type StagedAttachment, type UploadFileLike } from "./model.js";

const BACKDROP = "fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,23,42,0.38)] p-4";
const CARD = "relative z-[61] flex max-h-[88vh] w-[min(620px,94vw)] flex-col overflow-hidden rounded-[14px] border border-hairline bg-surface shadow-float";
const FIELD_LABEL = "flex flex-col gap-1 text-[12px] font-medium text-ink-secondary";
const INPUT_CLASS = `${FIELD_CONTROL_BASE} ${FIELD_CONTROL} px-2.5 py-2 text-[13px]`;

const LAST_HANDLER = "herdr-bots.publish.handler";

export function PublishTaskModal({
  onClose,
  onCreated,
  onToast,
}: {
  onClose: () => void;
  onCreated: (task: TaskRecord) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const [catalog, setCatalog] = useState<TaskHandlerCatalogPayload | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selectedHandler, setSelectedHandler] = useState<TaskHandlerEntry | null>(null);
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [staged, setStaged] = useState<StagedAttachment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const reloadCatalog = () => {
    setCatalogLoading(true);
    setCatalogError(null);
    fetchTaskHandlerCatalog().then(payload => {
      const entries = payload.workspaces.flatMap(group => group.ownHandlers);
      const preferred = selectedHandler ? handlerKey(selectedHandler) : loadUiPreference(LAST_HANDLER);
      setSelectedHandler(entries.find(entry => handlerKey(entry) === preferred) ?? entries[0] ?? null);
      setCatalog(payload);
    }).catch(reason => {
      setCatalog(null);
      setSelectedHandler(null);
      setCatalogError(reason instanceof Error ? reason.message : String(reason));
    }).finally(() => {
      setCatalogLoading(false);
    });
  };

  useEffect(() => {
    reloadCatalog();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const addFiles = (files: UploadFileLike[]) => {
    if (files.length === 0) return;
    void stageAttachmentFiles(files, staged).then(result => {
      if (result.added.length > 0) {
        setStaged(current => [...current, ...result.added]);
      }
      setError(result.error);
    });
  };

  const handlePromptPaste = (event: ClipboardEvent) => {
    if (event.defaultPrevented) return;
    const files = clipboardFiles(event.clipboardData);
    if (files.length === 0) return;
    event.preventDefault();
    addFiles(files);
  };

  const submit = async () => {
    if (submitting || catalogLoading || !selectedHandler) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("请填写任务标题");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const task = await createBoardTask({
        title: trimmedTitle,
        prompt: prompt.trim(),
        handler: selectedHandler.name,
        workspace: selectedHandler.workspace,
        ...(staged.length > 0
          ? { attachments: staged.map(attachment => ({ name: attachment.name, mime: attachment.mime, data: attachment.data })) }
          : {}),
      });
      saveUiPreference(LAST_HANDLER, handlerKey(selectedHandler));
      onCreated(task);
      onClose();
      onToast("已发布任务");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class={BACKDROP} data-task-publish-modal="true">
      <div class="fixed inset-0" aria-hidden="true" onClick={onClose} />
      <div class={CARD} role="dialog" aria-modal="true" aria-label="发布任务">
        <header class="flex shrink-0 items-start justify-between gap-3 border-b border-hairline px-5 pt-4 pb-3">
          <div class="min-w-0">
            <h2 class="m-0 text-[15px] font-semibold text-ink">发布任务</h2>
            <p class="mt-0.5 mb-0 text-[11.5px] text-muted">
              选择已注册工作区的 Handler 处理此任务
            </p>
          </div>
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
            data-task-publish-close="true"
            aria-label="关闭发布任务弹窗"
            onClick={onClose}
          >
            <Icon name="close" size={15} />
          </button>
        </header>
        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <fieldset disabled={submitting} class="m-0 flex flex-col gap-3.5 border-0 p-0">
          <HandlerPicker
            catalog={catalog}
            loading={catalogLoading}
            error={catalogError}
            selected={selectedHandler}
            onSelect={entry => {
              setSelectedHandler(entry);
              if (entry) saveUiPreference(LAST_HANDLER, handlerKey(entry));
            }}
            onReload={reloadCatalog}
          />
          <label class={FIELD_LABEL}>
            <span>标题</span>
            <input
              type="text"
              data-task-title-input="true"
              class={INPUT_CLASS}
              value={title}
              placeholder="一句话说明要处理的任务"
              onInput={event => setTitle(event.currentTarget.value)}
            />
          </label>
          <label class={FIELD_LABEL}>
            <span>任务说明</span>
            <textarea
              data-task-prompt-input="true"
              class={`${INPUT_CLASS} min-h-[84px] max-h-[240px] resize-y`}
              rows={3}
              value={prompt}
              placeholder="补充背景、验收标准或需要查看的内容…（可直接 Ctrl+V 粘贴截图）"
              onInput={event => setPrompt(event.currentTarget.value)}
              onPaste={handlePromptPaste}
            />
          </label>
          <AttachmentPicker
            attachments={staged}
            onAddFiles={addFiles}
            onRemove={id => setStaged(current => current.filter(attachment => attachment.id !== id))}
          />
          {error ? (
            <p
              class="m-0 rounded-sm border border-danger-border bg-danger-soft px-3 py-2 text-[12px] text-danger"
              role="alert"
              data-task-publish-error="true"
            >
              {error}
            </p>
          ) : null}
          </fieldset>
        </div>
        <footer class="flex shrink-0 items-center justify-end gap-2 border-t border-hairline bg-canvas-soft px-5 py-3">
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={onClose}>取消</button>
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`}
            data-task-publish-submit="true"
            disabled={submitting || catalogLoading || !selectedHandler}
            onClick={() => { void submit(); }}
          >
            {submitting ? "发布中…" : "发布任务"}
          </button>
        </footer>
      </div>
    </div>
  );
}
