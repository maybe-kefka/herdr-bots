export function parseHashParam(hash: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^#|&)${escaped}=([^&]+)`).exec(hash || "");
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function parseHashItem(): string | null {
  return parseHashParam(window.location.hash || "", "item");
}

export function parseHashArtifact(): string | null {
  return parseHashParam(window.location.hash || "", "artifact");
}

export function artifactHash(id: string): string {
  return `#artifact=${encodeURIComponent(id)}`;
}
