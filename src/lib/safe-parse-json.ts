/**
 * Safely parse response body as JSON. Use when the API might return non-JSON (e.g. "Internal Server Error").
 * On parse failure returns empty object so callers can check response.ok and data.success without throwing.
 */
export async function safeParseJson<T = Record<string, unknown>>(
  response: Response
): Promise<T> {
  try {
    const text = await response.text();
    if (!text || text.trim() === "") return {} as T;
    return JSON.parse(text) as T;
  } catch {
    return {} as T;
  }
}
