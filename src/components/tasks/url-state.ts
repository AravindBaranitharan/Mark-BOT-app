/** Read/write one query parameter without adding history entries. */

export function readUrlParam(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return new URL(window.location.href).searchParams.get(key);
  } catch {
    return null;
  }
}

export function writeUrlParam(key: string, value: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
    if (url.toString() === window.location.href) return;
    window.history.replaceState(window.history.state, "", url.toString());
  } catch {
    // history unavailable: the URL just won't reflect the state
  }
}
