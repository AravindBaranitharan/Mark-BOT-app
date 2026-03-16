/**
 * Fetch a URL and parse the response as JSON in a single, safe way.
 * Use instead of manual fetch + response.json() to avoid SyntaxError on non-JSON responses.
 * Returns a consistent shape so callers can handle !ok and error without try/catch around .json().
 */
export async function fetchJson<T = unknown>(
  url: string,
  options?: RequestInit
): Promise<{
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}> {
  let response: Response;
  try {
    response = await fetch(url, options);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { ok: false, status: 0, error: message };
  }

  let text: string;
  try {
    text = await response.text();
  } catch {
    return {
      ok: false,
      status: response.status,
      error: "Failed to read response",
    };
  }

  let data: T | undefined;
  if (text && text.trim() !== "") {
    try {
      data = JSON.parse(text) as T;
    } catch {
      return {
        ok: response.ok,
        status: response.status,
        error: text.slice(0, 200) || "Invalid JSON",
      };
    }
  }

  const error =
    !response.ok && data && typeof data === "object" && "error" in data
      ? String((data as { error?: string }).error)
      : undefined;

  return {
    ok: response.ok,
    status: response.status,
    data,
    error: error || (!response.ok ? text.slice(0, 200) || "Request failed" : undefined),
  };
}
