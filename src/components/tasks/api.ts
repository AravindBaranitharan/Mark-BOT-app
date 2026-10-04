import type { BoardApiResponse } from "@/lib/board/types";

export class BoardApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "BoardApiError";
    this.status = status;
  }
}

export function toBoardApiError(error: unknown): BoardApiError {
  if (error instanceof BoardApiError) return error;
  return new BoardApiError(
    error instanceof Error ? error.message : "Something went wrong",
    0,
  );
}

/**
 * Call a board endpoint and unwrap the `{ success, data | error }` envelope.
 * Throws BoardApiError carrying the API's own message and HTTP status.
 */
export async function boardRequest<T>(
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init?.method ?? "GET",
      headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new BoardApiError(
      "Can't reach the server. Check your connection and try again.",
      0,
    );
  }

  let payload: BoardApiResponse<T> | null = null;
  try {
    payload = (await response.json()) as BoardApiResponse<T>;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || payload.success !== true) {
    const apiMessage = (payload as { error?: string } | null)?.error;
    const message =
      apiMessage ||
      (response.status === 403
        ? "You don't have permission to do that"
        : "Something went wrong. Please try again.");
    throw new BoardApiError(message, response.status);
  }
  return (payload as { data: T }).data;
}
