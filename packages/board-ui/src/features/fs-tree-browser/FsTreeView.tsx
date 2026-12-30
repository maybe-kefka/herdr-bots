import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { BTN_BASE, BTN_GHOST, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { fsEntrySummary } from "../../entities/fs-tree/model.js";
import { FS_TREE_ROW_HEIGHT, contextMenuAnchorForRow } from "../../entities/fs-tree/anchor.js";
import type { FsTreeEntry, FsWatchState } from "../../entities/fs-tree/types.js";
import { fsWatchStateLabel, type FsLiveState } from "./events.js";
import {
  activeFlashPaths,
  buildVisibleRows,
  type FsBrowserState,
  type VisibleTreeNoticeRow,
  type VisibleTreeRow,
} from "./model.js";
import {
  DEFAULT_TREE_VIEWPORT_HEIGHT,
  createTreeScrollState,
  resizeTreeViewport,
  revealTreeRow,
  scrollTreeTo,
  virtualTreeSlice,
  visibleWindowRows,
  type TreeScrollState,
} from "./visible-tree.js";
import {
  closeTreeContextMenu,
  createTreeNavigation,
  findEntryRow,
  openTreeContextMenu,
  reconcileTreeNavigation,
  reduceTreeKey,
  rowIndexForPath,
  selectTreeRow,
  type TreeContextMenuState,
  type TreeKeyInput,
  type TreeNavigationState,
} from "./tree-navigation.js";

function rowStyle(depth: number): { paddingLeft: string; height: string } {
  return { paddingLeft: `${10 + depth * 14}px`, height: `${FS_TREE_ROW_HEIGHT}px` };
}

const NOTICE_TONES: Record<VisibleTreeNoticeRow["tone"], string> = {
  muted: "text-muted",
  error: "text-danger",
  warn: "text-attention",
};

function EntryRow({
  entry,
  depth,
  expanded,
  selected,
  flashing,
  watchState,
  watchReason,
  onToggleDir,
  onLaunchDir,
  onOpenFile,
  onSelect,
  onContextMenu,
}: {
  entry: FsTreeEntry;
  depth: number;
  expanded: boolean;
  selected: boolean;
  flashing: boolean;
  watchState?: FsWatchState;
  watchReason?: string;
  onToggleDir: (path: string) => void;
  onLaunchDir: (path: string) => void;
  onOpenFile: (path: string) => void;
  onSelect: (path: string) => void;
  onContextMenu: (path: string, x: number, y: number) => void;
}) {
  const isDir = entry.kind === "dir";
  const nameClass = entry.heavy ? "text-muted" : "text-ink";
  const activeClass = selected
    ? "bg-hover shadow-[inset_2.5px_0_0_var(--color-ink-secondary)]"
    : "hover:bg-hover";
  const flashClass = flashing ? " fs-row-flash" : "";
  return (
    <div
      class={`group flex min-w-0 shrink-0 items-center gap-1 pr-1.5 transition-colors duration-[120ms] ease-out${flashClass} ${activeClass}`}
      style={rowStyle(depth)}
      data-fs-path={entry.path}
      data-fs-kind={entry.kind}
      data-fs-heavy={entry.heavy ? "true" : undefined}
      data-fs-hidden={entry.hidden ? "true" : undefined}
      data-fs-symlink={entry.symlink ? "true" : undefined}
      data-fs-selected={selected ? "true" : undefined}
      data-fs-flash={flashing ? "true" : undefined}
      onContextMenu={event => {
        event.preventDefault();
        onContextMenu(entry.path, event.clientX, event.clientY);
      }}
    >
      <button
        type="button"
        role="treeitem"
        aria-level={depth + 1}
        aria-expanded={isDir ? expanded : undefined}
        aria-selected={selected ? true : undefined}
        tabIndex={-1}
        class="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 border-0 bg-transparent py-0 text-left text-[12.5px]"
        title={entry.path}
        onClick={() => {
          onSelect(entry.path);
          if (isDir) onToggleDir(entry.path);
          else onOpenFile(entry.path);
        }}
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
            data-fs-watch-reason={watchReason}
            title={`${fsWatchStateLabel(watchState, watchReason)}${watchReason ? `（${watchReason}）` : ""}；可展开浏览并手动刷新`}
          >
            {fsWatchStateLabel(watchState, watchReason)}
          </span>
        ) : null}
      </button>
      {isDir ? (
        <button
          type="button"
          class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST} shrink-0 px-1.5 py-0.5 opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100 focus-visible:opacity-100`}
          data-fs-dir-launch={entry.path}
          title="在此目录启动 Bot"
          aria-label={`在此目录启动 Bot ${entry.path}`}
          onKeyDown={event => event.stopPropagation()}
          onClick={event => {
            event.stopPropagation();
            onLaunchDir(entry.path);
          }}
        >
          <Icon name="terminal" size={11} />
        </button>
      ) : (
        <span class="shrink-0 font-mono text-[10.5px] tabular-nums text-muted">{fsEntrySummary(entry)}</span>
      )}
    </div>
  );
}

function NoticeRow({ row }: { row: VisibleTreeNoticeRow }) {
  return (
    <div
      class={`flex min-w-0 shrink-0 items-center pr-3 text-[11.5px] ${NOTICE_TONES[row.tone]}`}
      style={rowStyle(row.depth)}
      data-fs-notice={row.tone}
      data-fs-notice-path={row.path}
      title={row.notice}
    >
      <span class="truncate">{row.notice}</span>
    </div>
  );
}

export function FsTreeView({
  state,
  live,
  onToggleDir,
  onLaunchDir,
  onOpenFile,
  onSelectPath,
  onContextMenuRequest,
  onContextMenuClose,
  contextMenu,
  treeRef,
}: {
  state: FsBrowserState;
  live?: FsLiveState;
  onToggleDir: (path: string) => void;
  onLaunchDir: (path: string) => void;
  onOpenFile: (path: string) => void;
  onSelectPath?: (selection: { readonly path: string; readonly kind: "dir" | "file" } | null) => void;
  onContextMenuRequest: (menu: TreeContextMenuState, anchor: { readonly x: number; readonly y: number } | null) => void;
  onContextMenuClose?: () => void;
  contextMenu?: TreeContextMenuState | null;
  treeRef?: { current: HTMLDivElement | null };
}) {
  const rows = useMemo(() => buildVisibleRows(state), [state]);
  const [navigation, setNavigation] = useState<TreeNavigationState>(() => createTreeNavigation());
  const onContextMenuCloseRef = useRef(onContextMenuClose);
  onContextMenuCloseRef.current = onContextMenuClose;
  const onSelectPathRef = useRef(onSelectPath);
  onSelectPathRef.current = onSelectPath;
  const previousMenuRef = useRef<TreeContextMenuState | null>(null);
  const [scrollState, setScrollState] = useState<TreeScrollState>(() => createTreeScrollState(DEFAULT_TREE_VIEWPORT_HEIGHT));
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<readonly VisibleTreeRow[]>(rows);
  const navigationRef = useRef(navigation);
  const scrollStateRef = useRef(scrollState);
  rowsRef.current = rows;
  navigationRef.current = navigation;
  scrollStateRef.current = scrollState;
  const resetKey = `${state.home ?? ""}:${state.epoch}`;

  useEffect(() => {
    setNavigation(createTreeNavigation());
    navigationRef.current = createTreeNavigation();
    const nextScroll = createTreeScrollState(scrollStateRef.current.viewportHeight);
    scrollStateRef.current = nextScroll;
    setScrollState(nextScroll);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [resetKey]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => {
      const height = element.clientHeight;
      if (height <= 0) return;
      const next = resizeTreeViewport(scrollStateRef.current, height, rowsRef.current.length);
      if (next === scrollStateRef.current) return;
      scrollStateRef.current = next;
      setScrollState(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [state.home]);

  useEffect(() => {
    setNavigation(current => {
      const next = reconcileTreeNavigation(current, rows);
      if (next !== current) navigationRef.current = next;
      return next;
    });
  }, [rows]);

  useEffect(() => {
    const selected = navigation.selectedPath ? findEntryRow(rows, navigation.selectedPath) : null;
    onSelectPathRef.current?.(selected ? { path: selected.path, kind: selected.entry.kind } : null);
  }, [navigation.selectedPath, rows]);

  useEffect(() => {
    const previous = previousMenuRef.current;
    const current = navigation.contextMenu;
    previousMenuRef.current = current;
    if (previous && !current) onContextMenuCloseRef.current?.();
  }, [navigation.contextMenu]);

  useEffect(() => {
    if (contextMenu === undefined) return;
    const current = navigationRef.current;
    if (contextMenu === null) {
      if (!current.contextMenu) return;
      const next = closeTreeContextMenu(current);
      navigationRef.current = next;
      setNavigation(next);
      return;
    }
    const internal = current.contextMenu;
    if (internal
      && internal.path === contextMenu.path
      && internal.kind === contextMenu.kind
      && internal.source === contextMenu.source
      && internal.x === contextMenu.x
      && internal.y === contextMenu.y) return;
    const next: TreeNavigationState = { ...current, selectedPath: contextMenu.path, contextMenu };
    navigationRef.current = next;
    setNavigation(next);
  }, [contextMenu]);

  useEffect(() => {
    if (!navigation.contextMenu) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      const next = closeTreeContextMenu(navigationRef.current);
      navigationRef.current = next;
      setNavigation(next);
    };
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [navigation.contextMenu]);

  const applyNavigation = (next: TreeNavigationState) => {
    if (next === navigationRef.current) return;
    navigationRef.current = next;
    setNavigation(next);
  };

  const applyScroll = (next: TreeScrollState) => {
    if (next === scrollStateRef.current) return;
    scrollStateRef.current = next;
    setScrollState(next);
    if (scrollRef.current) scrollRef.current.scrollTop = next.scrollTop;
  };

  const revealPath = (path: string) => {
    const currentRows = rowsRef.current;
    const index = rowIndexForPath(currentRows, path);
    if (index < 0) return;
    applyScroll(revealTreeRow(scrollStateRef.current, index, currentRows.length));
  };

  const handleSelect = (path: string) => {
    applyNavigation(selectTreeRow(navigationRef.current, path));
  };

  const handleContextMenu = (path: string, x: number, y: number) => {
    const next = openTreeContextMenu(navigationRef.current, rowsRef.current, path, "pointer", { x, y });
    if (next === navigationRef.current) return;
    applyNavigation(next);
    if (next.contextMenu) onContextMenuRequest(next.contextMenu, { x, y });
  };

  const anchorForPath = (path: string) => {
    const element = scrollRef.current;
    const index = rowIndexForPath(rowsRef.current, path);
    if (!element || index < 0) return null;
    return contextMenuAnchorForRow(
      index,
      scrollStateRef.current.scrollTop,
      FS_TREE_ROW_HEIGHT,
      element.getBoundingClientRect(),
    );
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const input: TreeKeyInput = {
      key: event.key,
      shiftKey: event.shiftKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
    };
    const result = reduceTreeKey(navigationRef.current, rowsRef.current, input);
    if (!result.handled) return;
    event.preventDefault();
    event.stopPropagation();
    applyNavigation(result.navigation);
    const command = result.command;
    if (command.type === "toggle-dir") onToggleDir(command.path);
    else if (command.type === "preview-file") onOpenFile(command.path);
    else if (command.type === "select") revealPath(command.path);
    else if (command.type === "open-menu") onContextMenuRequest(command.menu, anchorForPath(command.menu.path));
  };

  if (!state.home) {
    return <div class={`${EMPTY_STATE} m-3`}>尚未注册工作区，无法浏览文件。</div>;
  }
  const flashes = activeFlashPaths(state, Date.now());
  const slice = virtualTreeSlice(rows.length, scrollState.scrollTop, scrollState.viewportHeight);
  const windowRows = visibleWindowRows(rows, slice);
  const selectedPath = navigation.selectedPath;
  const watchStateFor = (path: string): FsWatchState | undefined => {
    if (!live) return undefined;
    const state = live.watchStates[path];
    if (state) return state;
    return live.watchReasons[path] ? "unsupported" : undefined;
  };
  const rootWatchState = live ? watchStateFor("") : undefined;
  const rootWatchReason = live?.watchReasons[""];
  const empty = rows.length === 1 && rows[0]?.kind === "notice" && rows[0].path === "" && rows[0].notice === "空目录";
  const renderRow = (row: VisibleTreeRow) => {
    if (row.kind === "notice") return <NoticeRow key={row.key} row={row} />;
    return (
      <EntryRow
        key={row.key}
        entry={row.entry}
        depth={row.depth}
        expanded={row.expanded}
        selected={selectedPath === row.path}
        flashing={flashes.has(row.path)}
        watchState={row.entry.kind === "dir" ? watchStateFor(row.path) : undefined}
        watchReason={row.entry.kind === "dir" ? live?.watchReasons[row.path] : undefined}
        onToggleDir={onToggleDir}
        onLaunchDir={onLaunchDir}
        onOpenFile={onOpenFile}
        onSelect={handleSelect}
        onContextMenu={handleContextMenu}
      />
    );
  };
  return (
    <div class="relative flex min-h-0 flex-1 flex-col">
      {rootWatchState && rootWatchState !== "watched" ? (
        <div
          class="mx-2 mb-1 flex items-center justify-between gap-2 rounded-sm border border-hairline bg-subtle px-2 py-1 text-[11px] text-muted"
          data-fs-watch-root="true"
          data-fs-watch-state={rootWatchState}
          title={`根目录${fsWatchStateLabel(rootWatchState, rootWatchReason)}${rootWatchReason ? `（${rootWatchReason}）` : ""}，可展开浏览并通过树头刷新`}
        >
          <span>根目录{fsWatchStateLabel(rootWatchState, rootWatchReason)}</span>
        </div>
      ) : null}
      <div
        ref={element => {
          scrollRef.current = element;
          if (treeRef) treeRef.current = element;
        }}
        class="min-h-0 flex-1 overflow-y-auto py-1 pb-16"
        role="tree"
        aria-label="工作区文件树"
        tabIndex={0}
        data-fs-virtualized={slice.virtualized ? "true" : undefined}
        data-fs-row-count={rows.length}
        onKeyDown={event => handleKeyDown(event)}
        onScroll={event => {
          const target = event.currentTarget;
          const next = scrollTreeTo(scrollStateRef.current, target.scrollTop, rowsRef.current.length);
          if (next === scrollStateRef.current) return;
          scrollStateRef.current = next;
          setScrollState(next);
        }}
      >
        {slice.virtualized && slice.topSpacer > 0 ? (
          <div aria-hidden="true" style={{ height: `${slice.topSpacer}px` }} />
        ) : null}
        {windowRows.map(renderRow)}
        {slice.virtualized && slice.bottomSpacer > 0 ? (
          <div aria-hidden="true" style={{ height: `${slice.bottomSpacer}px` }} />
        ) : null}
        {empty ? <div class="px-3 py-2 text-[11px] text-muted">此目录没有文件或子目录。</div> : null}
      </div>
    </div>
  );
}
