import { NextResponse } from "next/server";

/**
 * Returns a consistent JSON error response for API routes.
 * Use in catch blocks so clients always receive { success: false, error: string } instead of plain text.
 */
export function apiError(
  status: number,
  message: string,
  options?: { details?: string }
): NextResponse {
  const body: { success: false; error: string; details?: string } = {
    success: false,
    error: message,
  };
  if (options?.details) {
    body.details = options.details;
  }
  return NextResponse.json(body, { status });
}
