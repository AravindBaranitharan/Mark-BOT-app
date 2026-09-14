/**
 * Shared HMAC secret used to sign/verify the mobile app's Bearer JWT
 * (see mobile/login/route.ts, mobile-auth.ts, tenant-extension.ts).
 * Centralized here so the issuer and every verifier stay in sync.
 */
export function getAuthSecretBytes(): Uint8Array {
  const secretString =
    process.env.NEXTAUTH_SECRET ||
    process.env.AUTH_SECRET ||
    "change-me-in-env";
  return new TextEncoder().encode(secretString);
}

export function isAuthSecretConfigured(): boolean {
  return !!(process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET);
}
