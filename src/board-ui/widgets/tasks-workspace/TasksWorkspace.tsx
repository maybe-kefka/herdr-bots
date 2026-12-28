const PAGE_WIDTH = "mx-auto flex min-h-0 w-full max-w-[1240px] flex-1 flex-col";

export function TasksWorkspace() {
  return (
    <div class="min-h-0 flex-1 overflow-y-auto bg-canvas px-[22px] pt-6 pb-20 max-[820px]:px-[14px]">
      <div class={PAGE_WIDTH} data-page-content="true" data-tasks-placeholder="true">
        <section class="rounded-[14px] border border-dashed border-line-strong bg-surface px-6 py-10 text-center">
          <h2 class="m-0 text-[16px] font-semibold text-ink">任务信息流即将上线</h2>
          <p class="mt-2 text-[13px] text-muted">本票先完成导航与工作区骨架，Task Feed、Timeline 与发布流程由后续任务协议票接入。</p>
        </section>
      </div>
    </div>
  );
}
