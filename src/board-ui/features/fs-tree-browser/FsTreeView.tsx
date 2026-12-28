import { BTN_BASE, BTN_GHOST, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { fsEntrySummary } from "../../entities/fs-tree/model.js";
import type { FsTreeEntry, FsWatchState } from "../../entities/fs-tree/types.js";
import { buildFsRows, isExpanded, type FsBrowserState, type FsTreeRow } from "./model.js";
import { fsWatchStateLabel, isFsHighlighted, type FsLiveState } from "./events.js";

function rowIndent(depth: number): { paddingLeft: string } {
  return { paddingLeft: `${10 + depth * 14}px` };
}

const NOTICE_TONES: Record<NonNullable<FsTreeRow["tone"]>, string> = {
  muted: "text-muted",
  error: "text-danger",
  warn: "text-attention",
};

function EntryRow({
  entry,
  depth,
  expanded,
  selected,
  highlighted,
  watchState,
  onToggleDir,
  onRefreshDir,
  onOpenFile,
}: {
  entry: FsTreeEntry;
  depth: number;
  expanded: boolean;
  selected: boolean;
  highlighted: boolean;
  watchState?: FsWatchState;
  onToggleDir: (path: string) => void;
  onRefreshDir: (path: string) => void;
  onOpenFile: (path: string) => void;
}) {
  const isDir = entry.kind === "dir";
  const nameClass = entry.heavy ? "text-muted" : "text-ink";
  const activeClass = selected
    ? "bg-hover shadow-[inset_2.5px_0_0_var(--color-ink-secondary)]"
    : "hover:bg-hover";
  return (
    <div
      class={`flex min-w-0 items-center gap-1 pr-1.5 transition-colors duration-[120ms] ease-out ${activeClass}${highlighted ? " fs-change-highlight" : ""}`}
      style={rowIndent(depth)}
      data-fs-path={entry.path}
      data-fs-kind={entry.kind}
      data-fs-heavy={entry.heavy ? "true" : undefined}
      data-fs-hidden={entry.hidden ? "true" : undefined}
      data-fs-symlink={entry.symlink ? "true" : undefined}
      data-fs-highlight={highlighted ? "true" : undefined}
    >
      <button
        type="button"
        role="treeitem"
        aria-level={depth + 1}
        aria-expanded={isDir ? expanded : undefined}
        class="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 border-0 bg-transparent py-[5px] text-left text-[12.5px]"
        title={entry.path}
        onClick={() => (isDir ? onToggleDir(entry.path) : onOpenFile(entry.path))}
      >
        {isDir ? (
          <Icon name={expanded ? "chevronDown" : "chevronRight"} size={12} class="text-muted" />
        ) : (
          <span class="w-3 shrink-0" aria-hidden="true" />
        )}
        <Icon name={isDir ? "folder" : "file"} size={13} class={isDir ? "text-ink-secondary" : "text-muted"} />
        <span class={`min-w-0 overflow-hidden text-ellipsis whitespace-nowrap ${nameClass} ${isDir ? "font-medium" : ""}`}>
          {entry.name}
        </span>
        {entry.heavy ? (
          <span
            class="shrink-0 rounded-[4px] border border-hairline bg-subtle px-1 text-[10px] leading-[1.4] text-muted"
            title="重目录：可展开浏览，建议按需刷新"
          >
            重目录
          </span>
        ) : null}
        {entry.symlink ? (
          <span
            class="inline-flex shrink-0 items-center gap-0.5 rounded-[4px] border border-hairline bg-subtle px-1 text-[10px] leading-[1.4] text-muted"
            title="符号链接：读取与展开受工作区根内真实路径约束"
          >
            <Icon name="link" size={9} />链接
          </span>
        ) : null}
        {isDir && watchState && watchState !== "watched" ? (
          <span
            class="shrink-0 rounded-[4px] border border-hairline bg-subtle px-1 text-[10px] leading-[1.4] text-attention"
            data-fs-watch-state={watchState}
            title={`${fsWatchStateLabel(watchState)}；可展开浏览并手动刷新`}
          >
            {fsWatchStateLabel(watchState)}
          </span>
        ) : null}
      </button>
      {isDir ? (
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST} shrink-0 px-1.5 py-0.5`}
          title={`刷新目录 ${entry.path}`}
          aria-label={`刷新目录 ${entry.path}`}
          onClick={event => {
            event.stopPropagation();
            onRefreshDir(entry.path);
          }}
        >
          <Icon name="refresh" size={11} />
        </button>
      ) : (
        <span class="shrink-0 font-mono text-[10.5px] tabular-nums text-muted">{fsEntrySummary(entry)}</span>
      )}
    </div>
  );
}

export function FsTreeView({
  state,
  live,
  onToggleDir,
  onRefreshDir,
  onOpenFile,
}: {
  state: FsBrowserState;
  live?: FsLiveState;
  onToggleDir: (path: string) => void;
  onRefreshDir: (path: string) => void;
  onOpenFile: (path: string) => void;
}) {
  if (!state.home) {
    return <div class={`${EMPTY_STATE} m-3`}>尚未注册工作区，无法浏览文件。</div>;
  }
  const rows = buildFsRows(state);
  const empty = rows.length === 1 && rows[0]?.kind === "notice" && rows[0].path === "" && rows[0].notice === "空目录";
  const rootWatchState = live?.watchStates[""];
  return (
    <div class="min-h-0 flex-1 overflow-y-auto py-1 pb-16" role="tree" aria-label="工作区文件树">
      {rootWatchState && rootWatchState !== "watched" ? (
        <div
          class="mx-2 mb-1 flex items-center justify-between gap-2 rounded-sm border border-hairline bg-subtle px-2 py-1 text-[11px] text-muted"
          data-fs-watch-root="true"
          data-fs-watch-state={rootWatchState}
          title={`根目录${fsWatchStateLabel(rootWatchState)}，可展开浏览并手动刷新`}
        >
          <span>根目录{fsWatchStateLabel(rootWatchState)}</span>
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST} shrink-0 px-1.5 py-0.5`}
            onClick={() => onRefreshDir("")}
          >
            刷新
          </button>
        </div>
      ) : null}
      {rows.map(row => {
        if (row.kind === "notice") {
          return (
            <div
              key={`notice:${row.path}:${row.notice}`}
              class={`py-1.5 pr-3 text-[11.5px] ${NOTICE_TONES[row.tone ?? "muted"]}`}
              style={rowIndent(row.depth)}
              data-fs-notice={row.tone ?? "muted"}
              data-fs-notice-path={row.path}
              title={row.notice}
            >
              {row.notice}
            </div>
          );
        }
        const entry = row.entry!;
        return (
          <EntryRow
            key={entry.path}
            entry={entry}
            depth={row.depth}
            expanded={isExpanded(state, entry.path)}
            selected={state.preview?.path === entry.path}
            highlighted={live ? isFsHighlighted(live, entry.path) : false}
            watchState={entry.kind === "dir" ? live?.watchStates[entry.path] : undefined}
            onToggleDir={onToggleDir}
            onRefreshDir={onRefreshDir}
            onOpenFile={onOpenFile}
          />
        );
      })}
      {empty ? <div class="px-3 py-2 text-[11px] text-muted">此目录没有文件或子目录。</div> : null}
    </div>
  );
}
