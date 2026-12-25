import { Icon } from "./Icon.js";

export interface ToastMessage {
  id: number;
  message: string;
  kind: "ok" | "error";
}

export function Toast({ toast }: { toast: ToastMessage | null }) {
  if (!toast) return null;
  return (
    <div
      class={`fixed right-5 bottom-[18px] z-[90] inline-flex max-w-[calc(100vw-32px)] items-center gap-2 rounded-md border px-[14px] py-[9px] text-[13px] font-medium shadow-[0_10px_28px_rgba(0,0,0,0.28)] ${toast.kind === "error" ? "border-[#7f1d1d] bg-[#3b1214] text-[#f3f6fa]" : "border-[#2b3646] bg-[#141a24] text-[#f3f6fa]"}`}
      role="status"
      aria-live="polite"
      key={toast.id}
    >
      <Icon name={toast.kind === "error" ? "alert" : "checkCircle"} size={15} />
      <span>{toast.message}</span>
    </div>
  );
}
