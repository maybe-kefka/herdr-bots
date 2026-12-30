export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export function defaultUiStorage(): StorageLike | null {
  try {
    const scope = globalThis as unknown as { localStorage?: StorageLike };
    return scope.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadUiPreference(key: string): string | null {
  try {
    return defaultUiStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function saveUiPreference(key: string, value: string): void {
  try {
    defaultUiStorage()?.setItem(key, value);
  } catch {
    // A blocked or full store must not interrupt the current interaction.
  }
}
