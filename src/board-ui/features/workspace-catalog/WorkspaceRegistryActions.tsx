import { useState } from "preact/hooks";

const FIELD = "min-w-0 flex-1 rounded-[5px] border border-hairline bg-surface px-2 py-1 font-mono text-[10.5px] text-ink outline-none placeholder:text-muted focus:border-line-strong";
const ACTION = "cursor-pointer rounded-[4px] border border-hairline bg-surface px-2 py-[3px] text-[11px] text-ink-secondary hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-45";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function WorkspaceRegistryActions({
  onAdd,
  onCancel,
}: {
  onAdd: (home: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = (event: Event) => {
    event.preventDefault();
    const home = input.trim();
    if (!home) {
      setError("请输入工作区目录");
      return;
    }
    if (busy) return;
    setBusy(true);
    setError(null);
    void onAdd(home).catch((reason: unknown) => {
      setError(messageOf(reason));
    }).finally(() => {
      setBusy(false);
    });
  };
  return (
    <div data-workspace-registry="true" class="flex flex-col gap-1.5">
      {error ? <p role="alert" class="text-[11px] leading-snug text-danger">{error}</p> : null}
      <form class="flex gap-1" onSubmit={submit}>
        <input
          class={FIELD}
          aria-label="添加工作区目录"
          placeholder="/path/to/workspace"
          value={input}
          onInput={event => setInput((event.currentTarget as HTMLInputElement).value)}
        />
        <button type="button" class={ACTION} disabled={busy} onClick={submit}>添加</button>
      </form>
      <div class="flex items-center justify-between gap-1">
        <span class="text-[10.5px] leading-snug text-muted">只登记目录，不移动或改写用户文件</span>
        <button type="button" class={ACTION} onClick={onCancel}>取消</button>
      </div>
    </div>
  );
}
