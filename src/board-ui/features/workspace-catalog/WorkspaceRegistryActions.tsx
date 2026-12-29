import { useEffect, useState } from "preact/hooks";
import {
  fetchWorkspaceBrowse, type WorkspaceBrowseEntry, type WorkspaceBrowsePayload,
} from "../../shared/api/endpoints.js";
import {
  BTN_BASE, BTN_DEFAULT, BTN_GHOST, BTN_PRIMARY, BTN_SM, CHIP_BASE, EMPTY_STATE_COMPACT,
  FIELD_CONTROL, FIELD_CONTROL_BASE,
} from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";

const BACKDROP = "fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,23,42,0.4)] p-4";
const CARD = "relative z-[61] flex max-h-[84vh] w-[min(640px,94vw)] flex-col overflow-hidden rounded-[14px] border border-hairline bg-surface shadow-float";
const INPUT_CLASS = `${FIELD_CONTROL_BASE} ${FIELD_CONTROL} flex-1 px-2.5 py-1.5 font-mono text-[12px]`;
const DEPTH_PAD = ["pl-2", "pl-6", "pl-10", "pl-14", "pl-18", "pl-22"] as const;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function depthClass(depth: number): string {
  return DEPTH_PAD[Math.min(depth, DEPTH_PAD.length - 1)] ?? DEPTH_PAD[DEPTH_PAD.length - 1];
}

function BrowseTreeRows({
  entries,
  depth,
  selectedPath,
  expanded,
  childrenByPath,
  loadingPaths,
  onSelect,
  onToggleExpand,
}: {
  entries: readonly WorkspaceBrowseEntry[];
  depth: number;
  selectedPath: string;
  expanded: ReadonlySet<string>;
  childrenByPath: Readonly<Record<string, readonly WorkspaceBrowseEntry[]>>;
  loadingPaths: ReadonlySet<string>;
  onSelect: (entry: WorkspaceBrowseEntry) => void;
  onToggleExpand: (entry: WorkspaceBrowseEntry) => void;
}) {
  return (
    <>
      {entries.map(entry => {
        const isSelected = selectedPath === entry.path;
        const isExpanded = expanded.has(entry.path);
        const isLoading = loadingPaths.has(entry.path);
        const children = childrenByPath[entry.path] ?? [];
        return (
          <div key={entry.path} role="treeitem" aria-expanded={entry.hasChildren ? isExpanded : undefined} aria-selected={isSelected}>
            <div
              data-workspace-browse-row={entry.path}
              class={`flex cursor-pointer items-center gap-1.5 rounded-[7px] py-1.5 pr-2.5 text-[12.5px] transition-colors duration-[120ms] ${depthClass(depth)} ${
                isSelected ? "bg-accent-soft font-medium text-ink" : "text-ink-secondary hover:bg-hover hover:text-ink"
              }`}
              onClick={() => onSelect(entry)}
              onDblClick={() => { if (entry.hasChildren) onToggleExpand(entry); }}
            >
              <button
                type="button"
                data-workspace-browse-toggle={entry.path}
                aria-label={isExpanded ? `收起 ${entry.name}` : `展开 ${entry.name}`}
                disabled={!entry.hasChildren}
                class="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent text-muted hover:bg-inset hover:text-ink disabled:cursor-default disabled:opacity-25"
                onClick={event => {
                  event.stopPropagation();
                  if (entry.hasChildren) onToggleExpand(entry);
                }}
              >
                <Icon
                  name="chevronDown"
                  size={12}
                  class={`transition-transform duration-[120ms] ${isExpanded ? "rotate-0" : "-rotate-90"}`}
                />
              </button>
              <Icon name="folder" size={14} class={entry.hasHerdrBots ? "shrink-0 text-accent" : "shrink-0 text-muted"} />
              <span class="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap" title={entry.path}>
                {entry.name}
              </span>
              <span class="flex shrink-0 items-center gap-1">
                {entry.hasHerdrBots ? (
                  <span class="rounded-[4px] border border-accent/25 bg-accent-soft px-1.5 py-px font-mono text-[10px] text-accent">
                    .herdr-bots
                  </span>
                ) : null}
                {entry.hasGit ? (
                  <span class={`${CHIP_BASE} font-mono text-[10px]`}>git</span>
                ) : null}
                {entry.registered ? (
                  <span class="rounded-[4px] border border-hairline bg-subtle px-1.5 py-px text-[10px] text-muted">
                    已添加
                  </span>
                ) : null}
              </span>
            </div>
            {isExpanded ? (
              isLoading ? (
                <div class={`${depthClass(depth + 1)} py-1 text-[11.5px] text-muted`}>读取子目录…</div>
              ) : children.length > 0 ? (
                <BrowseTreeRows
                  entries={children}
                  depth={depth + 1}
                  selectedPath={selectedPath}
                  expanded={expanded}
                  childrenByPath={childrenByPath}
                  loadingPaths={loadingPaths}
                  onSelect={onSelect}
                  onToggleExpand={onToggleExpand}
                />
              ) : (
                <div class={`${depthClass(depth + 1)} py-1 text-[11.5px] text-muted`}>无子目录</div>
              )
            ) : null}
          </div>
        );
      })}
    </>
  );
}

export function WorkspaceRegistryActions({
  onAdd,
  onCancel,
}: {
  onAdd: (home: string, setDefault?: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const [input, setInput] = useState("");
  const [setDefault, setSetDefault] = useState(false);
  const [includeHidden, setIncludeHidden] = useState(false);
  const [rootData, setRootData] = useState<WorkspaceBrowsePayload | null>(null);
  const [loadingRoot, setLoadingRoot] = useState(true);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [childrenByPath, setChildrenByPath] = useState<Record<string, readonly WorkspaceBrowseEntry[]>>({});
  const [loadingPaths, setLoadingPaths] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadRoot = (targetPath?: string | null, hidden = includeHidden) => {
    setLoadingRoot(true);
    setBrowseError(null);
    fetchWorkspaceBrowse(targetPath, { includeHidden: hidden }).then(payload => {
      setRootData(payload);
      setExpanded(new Set());
      setChildrenByPath({});
      setLoadingPaths(new Set());
      setInput(current => (targetPath ? payload.path : current || payload.path));
    }).catch(reason => {
      setBrowseError(messageOf(reason));
    }).finally(() => {
      setLoadingRoot(false);
    });
  };

  useEffect(() => {
    loadRoot(null, false);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onCancel]);

  const toggleExpand = (entry: WorkspaceBrowseEntry) => {
    if (expanded.has(entry.path)) {
      setExpanded(prev => {
        const next = new Set(prev);
        next.delete(entry.path);
        return next;
      });
      return;
    }
    setExpanded(prev => new Set([...prev, entry.path]));
    if (childrenByPath[entry.path]) return;
    setLoadingPaths(prev => new Set([...prev, entry.path]));
    fetchWorkspaceBrowse(entry.path, { includeHidden }).then(payload => {
      setChildrenByPath(prev => ({ ...prev, [entry.path]: payload.entries }));
    }).catch(reason => {
      setBrowseError(messageOf(reason));
    }).finally(() => {
      setLoadingPaths(prev => {
        const next = new Set(prev);
        next.delete(entry.path);
        return next;
      });
    });
  };

  const toggleHidden = (next: boolean) => {
    setIncludeHidden(next);
    loadRoot(rootData?.path ?? null, next);
  };

  const submit = (event?: Event) => {
    event?.preventDefault();
    const home = input.trim();
    if (!home) {
      setError("请选择或输入工作区目录");
      return;
    }
    if (busy) return;
    setBusy(true);
    setError(null);
    void onAdd(home, setDefault).catch((reason: unknown) => {
      setError(messageOf(reason));
    }).finally(() => {
      setBusy(false);
    });
  };

  return (
    <div class={BACKDROP} data-workspace-add-modal="true" data-workspace-registry="true">
      <div class="fixed inset-0" aria-hidden="true" onClick={onCancel} />
      <div class={CARD} role="dialog" aria-modal="true" aria-label="添加工作区">
        <header class="flex items-start justify-between gap-3 border-b border-hairline px-5 pt-4 pb-3">
          <div class="min-w-0">
            <h2 class="m-0 text-[15px] font-semibold text-ink">添加工作区</h2>
            <p class="mt-0.5 mb-0 text-[11.5px] text-muted">
              从本机目录树选择或输入路径，只登记目录，不移动或改写用户文件
            </p>
          </div>
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`}
            aria-label="关闭添加工作区弹窗"
            onClick={onCancel}
          >
            <Icon name="close" size={15} />
          </button>
        </header>

        <div class="flex min-h-0 flex-1 flex-col gap-3 p-4">
          {rootData?.roots.length ? (
            <div class="flex flex-wrap items-center gap-1.5" data-workspace-browse-roots="true">
              <span class="text-[11.5px] text-muted">快捷根目录</span>
              {rootData.roots.map(root => {
                const active = rootData.path === root.path;
                return (
                  <button
                    key={root.path}
                    type="button"
                    data-workspace-browse-root={root.path}
                    class={`${BTN_BASE} ${BTN_SM} ${active ? BTN_DEFAULT : BTN_GHOST} font-mono text-[11.5px]`}
                    onClick={() => loadRoot(root.path)}
                  >
                    {root.label}
                  </button>
                );
              })}
              <label class="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] text-muted">
                <input
                  type="checkbox"
                  checked={includeHidden}
                  onChange={event => toggleHidden((event.currentTarget as HTMLInputElement).checked)}
                />
                <span>隐藏目录</span>
              </label>
            </div>
          ) : null}

          <form
            class="flex items-center gap-2"
            onSubmit={event => {
              event.preventDefault();
              if (input.trim()) loadRoot(input.trim());
            }}
          >
            <input
              class={INPUT_CLASS}
              aria-label="添加工作区目录"
              placeholder="/path/to/workspace"
              value={input}
              onInput={event => {
                setInput((event.currentTarget as HTMLInputElement).value);
                setError(null);
              }}
            />
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
              disabled={!input.trim()}
              onClick={() => { if (input.trim()) loadRoot(input.trim()); }}
            >
              定位
            </button>
          </form>

          <section
            class="flex min-h-[240px] max-h-[340px] flex-1 flex-col overflow-hidden rounded-[10px] border border-hairline bg-canvas-soft"
            aria-label="工作区目录树"
          >
            <div class="flex items-center justify-between gap-2 border-b border-hairline bg-subtle px-3 py-2 text-[11.5px]">
              <span class="min-w-0 flex-1 overflow-hidden font-mono text-ellipsis whitespace-nowrap text-ink-secondary" title={rootData?.path ?? ""}>
                {rootData?.path ?? "加载目录中…"}
              </span>
              {rootData?.parent ? (
                <button
                  type="button"
                  data-workspace-browse-up="true"
                  class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST} shrink-0`}
                  onClick={() => loadRoot(rootData.parent)}
                >
                  ↑ 上级
                </button>
              ) : null}
            </div>
            <div class="min-h-0 flex-1 overflow-y-auto p-2" role="tree" data-workspace-browse-tree="true">
              {loadingRoot && !rootData ? (
                <div class={EMPTY_STATE_COMPACT}>正在读取目录…</div>
              ) : browseError ? (
                <p role="status" class="m-2 rounded-sm border border-danger-border bg-danger-soft px-3 py-2 text-[12px] text-danger">
                  {browseError}
                </p>
              ) : rootData && rootData.entries.length > 0 ? (
                <>
                  <BrowseTreeRows
                    entries={rootData.entries}
                    depth={0}
                    selectedPath={input.trim()}
                    expanded={expanded}
                    childrenByPath={childrenByPath}
                    loadingPaths={loadingPaths}
                    onSelect={entry => {
                      setInput(entry.path);
                      setError(null);
                    }}
                    onToggleExpand={toggleExpand}
                  />
                  {rootData.truncated ? (
                    <p class="px-2 pt-2 pb-1 text-[11px] text-muted">目录较多，已仅显示前 250 项，可直接输入路径定位。</p>
                  ) : null}
                </>
              ) : (
                <div class={EMPTY_STATE_COMPACT}>当前目录下没有子目录</div>
              )}
            </div>
          </section>

          {error ? (
            <p role="alert" class="m-0 rounded-sm border border-danger-border bg-danger-soft px-3 py-2 text-[12px] text-danger">
              {error}
            </p>
          ) : null}
        </div>

        <footer class="flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-canvas-soft px-4 py-3">
          <label class="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-ink-secondary">
            <input
              type="checkbox"
              data-workspace-add-default="true"
              checked={setDefault}
              onChange={event => setSetDefault((event.currentTarget as HTMLInputElement).checked)}
            />
            <span>同时设为默认工作区</span>
          </label>
          <div class="flex items-center gap-2">
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={onCancel}>取消</button>
            <button
              type="button"
              data-workspace-add-submit="true"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_PRIMARY}`}
              disabled={busy}
              onClick={submit}
            >
              {busy ? "添加中…" : "添加"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
