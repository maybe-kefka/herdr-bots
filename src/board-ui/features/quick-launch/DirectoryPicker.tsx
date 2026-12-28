import { useEffect, useRef, useState } from "preact/hooks";
import { fetchFsTree } from "../../shared/api/endpoints.js";
import { joinWorkspacePath, relativeToWorkspace } from "../../shared/lib/path.js";
import { BTN_BASE, BTN_DEFAULT, BTN_SM } from "../../shared/ui/classes.js";

interface PickerEntry {
  readonly name: string;
  readonly path: string;
}

interface PickerListing {
  readonly status: "loading" | "ready" | "error";
  readonly entries: readonly PickerEntry[];
  readonly truncated: boolean;
  readonly error: string | null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function DirectoryPicker({
  home, currentCwd, onSelect,
}: {
  home: string;
  currentCwd: string;
  onSelect: (absoluteCwd: string) => void;
}) {
  const initial = relativeToWorkspace(home, currentCwd) ?? "";
  const [browsePath, setBrowsePath] = useState(initial);
  const [tick, setTick] = useState(0);
  const [listing, setListing] = useState<PickerListing>({
    status: "loading", entries: [], truncated: false, error: null,
  });
  const seqRef = useRef(0);

  useEffect(() => {
    setBrowsePath(relativeToWorkspace(home, currentCwd) ?? "");
  }, [home]);

  useEffect(() => {
    seqRef.current += 1;
    const seq = seqRef.current;
    setListing({ status: "loading", entries: [], truncated: false, error: null });
    void fetchFsTree(home, browsePath).then(result => {
      if (seqRef.current !== seq) return;
      const entries = (result.data?.entries ?? [])
        .filter(entry => entry.kind === "dir")
        .slice(0, 200)
        .map(entry => ({ name: entry.name, path: entry.path }));
      setListing({ status: "ready", entries, truncated: Boolean(result.data?.truncated), error: null });
    }).catch((error: unknown) => {
      if (seqRef.current !== seq) return;
      setListing({ status: "error", entries: [], truncated: false, error: errorMessage(error) });
    });
  }, [home, browsePath, tick]);

  const parent = browsePath ? browsePath.split("/").slice(0, -1).join("/") : null;
  const absolute = joinWorkspacePath(home, browsePath);

  return (
    <div class="flex flex-col gap-2 rounded-sm border border-hairline bg-canvas-soft p-2.5" data-directory-picker="true">
      <div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="text-[11px] font-semibold tracking-wide text-muted uppercase">逐级选择目录</p>
          <p class="truncate font-mono text-[11px] text-ink-secondary" title={absolute}>{absolute}</p>
        </div>
        <div class="flex items-center gap-1.5">
          {parent !== null ? (
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={() => setBrowsePath(parent)}>上一级</button>
          ) : null}
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
            data-picker-select="true"
            onClick={() => onSelect(absolute)}
          >
            选择此目录
          </button>
        </div>
      </div>
      {listing.status === "loading" ? (
        <p class="text-[11.5px] text-muted" role="status">正在读取目录…</p>
      ) : listing.status === "error" ? (
        <div class="flex items-center justify-between gap-2" role="alert">
          <span class="text-[11.5px] text-danger">目录读取失败：{listing.error}</span>
          <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={() => setTick(value => value + 1)}>重试</button>
        </div>
      ) : listing.entries.length === 0 ? (
        <p class="text-[11.5px] text-muted">此目录没有子目录，可直接选择。</p>
      ) : (
        <div class="flex max-h-[150px] flex-wrap gap-1 overflow-auto">
          {listing.entries.map(entry => (
            <button
              key={entry.path}
              type="button"
              title={entry.path}
              data-picker-dir={entry.path}
              class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
              onClick={() => setBrowsePath(entry.path)}
            >
              {entry.name}
            </button>
          ))}
        </div>
      )}
      {listing.status === "ready" && listing.truncated ? (
        <p class="text-[10.5px] text-attention">子目录较多，仅显示前 200 项。</p>
      ) : null}
    </div>
  );
}
