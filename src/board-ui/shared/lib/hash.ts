export function parseHashItem(): string | null {
  const match = /(?:^#|&)item=([^&]+)/.exec(window.location.hash || "");
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}
