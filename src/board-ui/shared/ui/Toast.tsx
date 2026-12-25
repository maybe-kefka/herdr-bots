import { Icon } from "./Icon.js";

export interface ToastMessage {
  id: number;
  message: string;
  kind: "ok" | "error";
}

export function Toast({ toast }: { toast: ToastMessage | null }) {
  if (!toast) return null;
  return (
    <div class={`toast${toast.kind === "error" ? " is-error" : ""}`} role="status" aria-live="polite" key={toast.id}>
      <Icon name={toast.kind === "error" ? "alert" : "checkCircle"} size={15} />
      <span>{toast.message}</span>
    </div>
  );
}
