import { Icon } from "../../shared/ui/Icon.js";

export function ProtocolGate({ error }: { error: string | null }) {
  const incompatible = error !== null;
  return (
    <div class="flex min-h-screen items-center justify-center bg-canvas px-6" data-protocol-gate="true">
      <div
        class={`flex w-full max-w-[560px] flex-col gap-3 rounded-[12px] border px-5 py-5 ${incompatible
          ? "border-danger-border bg-danger-soft"
          : "border-hairline bg-surface"}`}
        role={incompatible ? "alert" : "status"}
        data-protocol-error={incompatible ? "true" : "false"}
      >
        <div class={`flex items-center gap-2 text-[15px] font-semibold ${incompatible ? "text-danger" : "text-ink"}`}>
          <Icon name={incompatible ? "alert" : "refresh"} size={17} />
          <span>{incompatible ? "Board 协议不兼容或无法连接" : "正在校验 Board 协议…"}</span>
        </div>
        <p class="m-0 whitespace-pre-wrap break-words text-[13px] leading-[1.65] text-ink-secondary">
          {error ?? "正在请求 /api/health 确认 protocolMajor=2 与 scoped-assets 能力…"}
        </p>
        {incompatible ? (
          <p class="m-0 text-[12.5px] leading-[1.6] text-ink-secondary">
            升级或重启 Board 后刷新此页面：先执行 board stop，再重新启动 board。
          </p>
        ) : null}
      </div>
    </div>
  );
}
