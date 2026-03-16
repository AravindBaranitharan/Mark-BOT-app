/**
 * Lightweight logger that no-ops in production to reduce CPU and log volume.
 * Use in SSE, polling, and other hot paths instead of console.log/warn/error.
 */

const isDev =
  typeof process !== "undefined" && process.env.NODE_ENV !== "production";

export const devLog = {
  log: (...args: unknown[]) => {
    if (isDev) {
      console.log(...args);
    }
  },
  warn: (...args: unknown[]) => {
    if (isDev) {
      console.warn(...args);
    }
  },
};

/** In production: no-op. In development: console.error. Use instead of console.error to reduce Vercel fluid compute. */
export const logger = {
  error: (...args: unknown[]) => {
    if (isDev) {
      console.error(...args);
    }
  },
};
