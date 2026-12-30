import { useEffect, useState } from "preact/hooks";
import { BTN_BASE, BTN_DEFAULT, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { copyTextToClipboard } from "../../shared/lib/clipboard.js";
import { fetchArtifactEntries } from "../../shared/api/endpoints.js";
import { artifactEntryUrl, artifactOpenHref } from "../../entities/artifact/model.js";
import type { ArtifactEntry, ArtifactView } from "../../entities/artifact/types.js";

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "-";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
}

export function FileArtifactView({
  artifact,
  revision,
  onToast,
}: {
  artifact: ArtifactView;
  revision: number;
  onToast?: (message: string, kind?: "ok" | "error") => void;
}) {
  const [entries, setEntries] = useState<ArtifactEntry[] | null>(artifact.isDirectory ? null : []);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    if (!artifact.isDirectory) {
      setEntries([]);
      return () => { cancelled = true; };
    }
    setEntries(null);
    fetchArtifactEntries<ArtifactEntry>(artifact.home, artifact.id).then(data => {
      if (!cancelled) setEntries(data.entries);
    }).catch(errorValue => {
      if (cancelled) return;
      setEntries([]);
      setError(errorValue instanceof Error ? errorValue.message : String(errorValue));
    });
    return () => { cancelled = true; };
  }, [artifact.home, artifact.id, artifact.isDirectory, revision]);

  const href = artifactOpenHref(artifact);
  const copy = async () => {
    const absolute = new URL(href, window.location.origin).href;
    const ok = await copyTextToClipboard(absolute);
    onToast?.(ok ? "已复制文件链接" : "复制失败，请手动复制", ok ? "ok" : "error");
  };

  return (
    <div class="min-h-0 flex-1 overflow-y-auto p-6">
      <div class="mx-auto flex max-w-[680px] flex-col gap-4">
        <div class="flex flex-col gap-3 rounded-md border border-hairline bg-subtle px-4 py-4">
          <div class="inline-flex items-center gap-2 text-[13.5px] font-semibold text-ink">
            <Icon name="file" size={15} /><span>{artifact.title}</span>
          </div>
          <dl class="m-0 grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[12.5px] max-[820px]:grid-cols-1">
            <dt class="text-muted">类型</dt>
            <dd class="m-0 break-all text-ink">{artifact.isDirectory ? "目录" : "文件"} · {artifact.kind}</dd>
            <dt class="text-muted">工作区</dt>
            <dd class="m-0 break-all font-mono text-[11.5px] text-ink-secondary">{baseName(artifact.home)}</dd>
            <dt class="text-muted">源路径</dt>
            <dd class="m-0 break-all font-mono text-[11.5px] text-ink-secondary">{artifact.source}</dd>
            <dt class="text-muted">状态</dt>
            <dd class="m-0 text-ink">{artifact.exists ? "可用" : "源文件缺失"}</dd>
          </dl>
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <a class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} no-underline`} href={href} target="_blank" rel="noopener noreferrer">
              <Icon name="arrowUpRight" size={13} /><span>新标签页打开</span>
            </a>
            {!artifact.isDirectory ? (
              <a class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT} no-underline`} href={href} download={baseName(artifact.source)}>
                <Icon name="file" size={13} /><span>下载文件</span>
              </a>
            ) : null}
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={() => void copy()}>
              <Icon name="copy" size={13} /><span>复制链接</span>
            </button>
          </div>
        </div>
        {artifact.isDirectory ? (
          <div class="flex flex-col gap-2">
            <div class="text-[12px] font-[550] text-muted">目录文件{entries ? `（${entries.length}）` : ""}</div>
            {error ? <div class={`${EMPTY_STATE}`}>{error}</div> : entries === null ? <div class={EMPTY_STATE}>加载目录…</div> : entries.length === 0 ? <div class={EMPTY_STATE}>目录为空</div> : (
              <div class="overflow-hidden rounded-md border border-hairline">
                {entries.map(entry => (
                  <a
                    key={entry.path}
                    class="flex items-center justify-between gap-3 border-b border-hairline px-3 py-2 text-[12.5px] text-ink-secondary no-underline last:border-b-0 hover:bg-hover hover:text-ink"
                    href={artifactEntryUrl(artifact, entry.path)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={entry.path}
                  >
                    <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[11.5px]">{entry.path}</span>
                    <span class="shrink-0 font-mono text-[11px] tabular-nums text-muted">{formatBytes(entry.size)}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
