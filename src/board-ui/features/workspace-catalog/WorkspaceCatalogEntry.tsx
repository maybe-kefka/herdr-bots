import { useEffect, useRef, useState } from "preact/hooks";
import { BTN_BASE, BTN_DEFAULT, BTN_SM } from "../../shared/ui/classes.js";
import type { CatalogTarget } from "../../entities/workspace-catalog/types.js";
import { WorkspaceCatalogPanel, type WorkspaceCatalogTargetRequest } from "./WorkspaceCatalogPanel.js";

export function WorkspaceCatalogEntry({
  home,
  onSelectTarget,
  selectedTarget = null,
}: {
  home: string | null;
  onSelectTarget: (request: WorkspaceCatalogTargetRequest) => void;
  selectedTarget?: CatalogTarget | null;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const root = containerRef.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div class="relative" ref={containerRef}>
      <button
        type="button"
        class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="查看当前工作区的 Bot、Team、启动预设与受控工作树"
        onClick={() => setOpen(prev => !prev)}
      >
        <span>快捷启动</span>
      </button>
      {open ? (
        <div class="absolute top-[calc(100%+8px)] right-0 z-30">
          <WorkspaceCatalogPanel
            home={home}
            selectedTarget={selectedTarget}
            onSelectTarget={request => {
              setOpen(false);
              onSelectTarget(request);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
