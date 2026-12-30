import { useId, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { SafeMarkdown } from "./MarkdownView.js";

const PREVIEW_LINES = 3;

export function CollapsibleMarkdown({ source }: { source: string }) {
  const id = useId();
  const content = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const markdown = useMemo(() => <SafeMarkdown source={source} />, [source]);

  useLayoutEffect(() => {
    const element = content.current;
    if (!element || typeof getComputedStyle !== "function") return;
    setExpanded(false);
    // The inner box stays unclipped. clientHeight reports integer CSS pixels even under zoom.
    const measure = () => {
      const height = parseFloat(getComputedStyle(element).lineHeight) * PREVIEW_LINES;
      const overflows = height > 0 && element.clientHeight > Math.round(height);
      setLimit(overflows ? height : null);
      if (!overflows) setExpanded(false);
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [source]);

  const collapsed = limit !== null && !expanded;
  return (
    <div class="min-w-0">
      <div
        id={id}
        class={`md-compact${collapsed ? " md-collapsed" : ""}`}
        style={collapsed ? { maxHeight: `${limit}px` } : undefined}
        onFocusIn={({ target, currentTarget }) => {
          if (!collapsed || !(target instanceof Element)) return;
          if (target.getBoundingClientRect().bottom > currentTarget.getBoundingClientRect().bottom) setExpanded(true);
        }}
      >
        <div ref={content}>{markdown}</div>
      </div>
      {limit !== null ? (
        <button
          type="button" aria-controls={id} aria-expanded={expanded}
          class="mt-0.5 cursor-pointer rounded-sm border-0 bg-transparent py-1 text-[12px] font-medium text-accent hover:underline"
          onClick={() => setExpanded(open => !open)}
        >{expanded ? "收起" : "展开全文"}</button>
      ) : null}
    </div>
  );
}
