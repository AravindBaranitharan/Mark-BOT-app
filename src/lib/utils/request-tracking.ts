import { NextRequest } from "next/server";

export interface RequestMetadata {
  platform: "mobile" | "web";
  appVersion?: string;
  deviceType?: string;
  deviceId?: string;
  requestId?: string;
  userId?: string;
  teamId?: string;
  timestamp: string;
}

/**
 * Extracts request metadata from headers and pathname
 */
export function extractRequestMetadata(
  request: NextRequest
): RequestMetadata {
  const pathname = request.nextUrl.pathname;
  const isMobile = pathname.startsWith("/api/mobile/");

  return {
    platform: isMobile ? "mobile" : "web",
    appVersion: request.headers.get("X-App-Version") || undefined,
    deviceType: request.headers.get("X-Device-Type") || undefined,
    deviceId: request.headers.get("X-Device-ID") || undefined,
    requestId: request.headers.get("X-Request-ID") || undefined,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Logs request with metadata
 */
export function logRequest(
  request: NextRequest,
  metadata: RequestMetadata,
  userId?: string
) {
  const logData = {
    type: `${metadata.platform}_request`,
    timestamp: metadata.timestamp,
    method: request.method,
    path: request.nextUrl.pathname,
    ...metadata,
    ...(userId && { userId }),
  };

  // Log to console in development
  if (process.env.NODE_ENV === "development") {
    console.log(`[${metadata.platform.toUpperCase()} Request]`, logData);
  }

  // In production, you can send to a logging service
  // await sendToLoggingService(logData);
}

/**
 * Generates a standard error response with metadata
 */
export function createErrorResponse(
  error: string,
  status: number,
  code?: string,
  requestId?: string,
  details?: any
) {
  return {
    success: false,
    error,
    code,
    ...(details && { details }),
    meta: {
      version: "1.0",
      platform: "mobile",
      ...(requestId && { requestId }),
    },
  };
}

/**
 * Generates a standard success response with metadata
 */
export function createSuccessResponse(
  data: any,
  requestId?: string,
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  },
  cached?: boolean
) {
  return {
    success: true,
    data,
    ...(cached && { cached: true }),
    meta: {
      version: "1.0",
      platform: "mobile",
      ...(requestId && { requestId }),
      ...(pagination && { pagination }),
    },
  };
}

