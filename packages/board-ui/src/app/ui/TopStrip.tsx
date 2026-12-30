import type { ComponentChildren } from "preact";
import { staleBuildNotice } from "../../shared/lib/lifecycle.js";
import { Dot } from "../../shared/ui/Dot.js";

export function TopStrip({
  title,
  subtitle,
  tabs,
  right,
  staleBuild,
}: {
  title?: ComponentChildren;
  subtitle?: string;
  tabs?: ComponentChildren;
  right?: ComponentChildren;
  staleBuild: boolean;
}) {
  const staleNotice = staleBuildNotice({ staleBuild });
  return (
    <header class="flex h-[52px] min-w-0 shrink-0 items-center border-b border-hairline bg-surface px-[22px] max-[820px]:h-auto max-[820px]:min-h-[52px] max-[820px]:px-[14px] max-[820px]:py-2">
      <div class="mx-auto flex w-full min-w-0 max-w-[1240px] items-center justify-between gap-[14px]" data-page-header="true">
        <div class="flex min-w-0 items-center gap-4">
          {title ? (
            <div class="flex min-w-0 items-baseline gap-2.5">
              <span class="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[14px] font-semibold text-ink">{title}</span>
              {subtitle ? <span class="shrink-0 text-[12.5px] text-muted">{subtitle}</span> : null}
            </div>
          ) : null}
          {tabs}
        </div>
        <div class="flex shrink-0 items-center gap-2.5">
          {staleNotice ? (
            <span
              class="inline-flex items-center gap-1.5 rounded-pill border border-line-strong bg-subtle px-2.5 py-[2px] text-[11.5px] text-ink-secondary"
              role="status"
              data-stale-build="true"
              title={staleNotice.title}
            >
              <Dot tone="idle" />
              <span>{staleNotice.text}</span>
            </span>
          ) : null}
          {right}
        </div>
      </div>
    </header>
  );
}
