import { Fragment } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { Icon } from "../../shared/ui/Icon.js";
import {
  FS_CONTEXT_MENU_WIDTH,
  estimateContextMenuHeight,
  planFsContextMenu,
  positionContextMenu,
  type FsContextMenuAction,
  type FsContextMenuKind,
  type FsContextMenuPlan,
  type FsContextMenuPoint,
  type FsContextMenuSize,
  type FsContextMenuSource,
} from "./model.js";

const MENU_CLASS = "fixed z-[70] w-[232px] rounded-md border border-hairline bg-surface p-1.5 shadow-card";
const MENU_HEADER = "min-w-0 truncate px-2 pt-1 pb-1.5 font-mono text-[10.5px] text-muted";
const ITEM_BASE = "flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-[12px] transition-colors duration-100 ease-out";
const ITEM_ACTIVE = "bg-hover text-ink";
const ITEM_IDLE = "text-ink-secondary";

function viewportSize(): FsContextMenuSize {
  if (typeof window === "undefined") return { width: 1024, height: 768 };
  return { width: window.innerWidth, height: window.innerHeight };
}

export function FsContextMenu({
  target,
  anchor,
  home,
  onAction,
  onClose,
}: {
  target: { readonly path: string; readonly kind: FsContextMenuKind; readonly source: FsContextMenuSource };
  anchor: FsContextMenuPoint;
  home: string;
  onAction: (action: FsContextMenuAction, plan: FsContextMenuPlan) => void;
  onClose: (restoreFocus?: boolean) => void;
}) {
  const plan = useMemo(
    () => planFsContextMenu(home, { path: target.path, kind: target.kind }),
    [home, target.path, target.kind],
  );
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<FsContextMenuPoint>(() => positionContextMenu(
    anchor,
    viewportSize(),
    { width: FS_CONTEXT_MENU_WIDTH, height: estimateContextMenuHeight(plan.items.length) },
  ));

  useLayoutEffect(() => {
    const element = menuRef.current;
    const width = element?.offsetWidth || FS_CONTEXT_MENU_WIDTH;
    const height = element?.offsetHeight || estimateContextMenuHeight(plan.items.length);
    setPosition(positionContextMenu(anchor, viewportSize(), { width, height }));
  }, [anchor.x, anchor.y, plan.items.length]);

  useEffect(() => {
    const element = itemRefs.current[activeIndex];
    if (element && typeof element.focus === "function") element.focus();
  }, [activeIndex]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const element = menuRef.current;
      const node = typeof Node !== "undefined" && event.target instanceof Node ? event.target : null;
      if (element && node && element.contains(node)) return;
      onCloseRef.current(false);
    };
    const dismiss = () => onCloseRef.current(false);
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current(true);
    };
    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("keydown", handleEscape, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("keydown", handleEscape, true);
    };
  }, []);

  const activate = (index: number) => {
    const item = plan.items[index];
    if (!item) return;
    onAction(item.action, plan);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const count = plan.items.length;
    if (count === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(index => (index + 1) % count);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(index => (index - 1 + count) % count);
    } else if (event.key === "Home") {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(count - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      activate(activeIndex);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current(true);
    } else if (event.key === "Tab") {
      event.stopPropagation();
      onCloseRef.current(false);
    }
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`${target.path || "."} 操作菜单`}
      data-fs-context-menu={target.source}
      data-fs-menu-path={target.path}
      data-fs-menu-kind={target.kind}
      data-fs-menu-launch-dir={plan.launchDir}
      class={MENU_CLASS}
      style={{ left: `${position.x}px`, top: `${position.y}px` }}
      onKeyDown={event => handleKeyDown(event)}
      onContextMenu={event => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <div class={MENU_HEADER} title={target.path || plan.launchCwd}>
        {target.path || "工作区根目录"}
      </div>
      {plan.items.map((item, index) => (
        <Fragment key={item.action}>
          {item.action === "launch-bot" ? <div role="separator" class="my-1 h-px bg-hairline" /> : null}
          <button
            ref={element => { itemRefs.current[index] = element; }}
            type="button"
            role="menuitem"
            tabIndex={activeIndex === index ? 0 : -1}
            data-fs-menu-item={item.action}
            title={item.group === "launch" ? plan.launchCwd : (plan.path || plan.absoluteCopy)}
            class={`${ITEM_BASE} ${activeIndex === index ? ITEM_ACTIVE : ITEM_IDLE}`}
            onMouseEnter={() => setActiveIndex(index)}
            onFocus={() => setActiveIndex(index)}
            onClick={() => activate(index)}
          >
            <Icon name={item.group === "copy" ? "copy" : "terminal"} size={12} />
            <span class="min-w-0 flex-1 truncate">{item.label}</span>
          </button>
        </Fragment>
      ))}
    </div>
  );
}
