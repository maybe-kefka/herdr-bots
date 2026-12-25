export function legacyCopyText(text: string): boolean {
  if (typeof document === "undefined" || !document.body) return false;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.setAttribute("aria-hidden", "true");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "-9999px";
  textarea.style.width = "1px";
  textarea.style.height = "1px";
  textarea.style.padding = "0";
  textarea.style.border = "0";
  textarea.style.opacity = "0";
  const previousFocus = typeof document.activeElement === "object" ? document.activeElement as HTMLElement | null : null;
  document.body.appendChild(textarea);
  let copied = false;
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  document.body.removeChild(textarea);
  if (previousFocus && typeof previousFocus.focus === "function") {
    try { previousFocus.focus(); } catch { /* previous focus unavailable */ }
  }
  return copied;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  const nav = typeof navigator !== "undefined" ? navigator : null;
  const secureContext = typeof window === "undefined" || window.isSecureContext !== false;
  if (secureContext && nav?.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through to the textarea fallback */
    }
  }
  return legacyCopyText(text);
}
