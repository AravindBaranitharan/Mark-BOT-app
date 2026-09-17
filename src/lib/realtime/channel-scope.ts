/**
 * Shared channel-namespacing helpers for Redis/Ably pub-sub (BACK-01).
 *
 * Every realtime channel is namespaced by organization so that one tenant's
 * pub/sub traffic (which often carries full DB records, e.g. deadlines with
 * client/assignee names+emails) can never reach another tenant's open tab.
 *
 * This module is intentionally dependency-free (no `ioredis`, no `next-auth`
 * server config) so it can be imported from both server code (@/lib/pubsub,
 * the Ably token route) and client code (AblyProvider) without pulling
 * Node-only modules into the browser bundle.
 */

/** Sentinel prefix for SUPER_ADMIN or org-less sessions (never a real org id). */
export const GLOBAL_CHANNEL_SCOPE = "_global";

export function resolveChannelOrgPrefix(
  organizationId: string | null | undefined,
  isSuperAdmin: boolean,
): string {
  if (isSuperAdmin || !organizationId) return GLOBAL_CHANNEL_SCOPE;
  return organizationId;
}

/** Prefix a bare channel name (e.g. "clients:updated") with its org scope. */
export function scopeChannel(orgPrefix: string, channel: string): string {
  return `org:${orgPrefix}:${channel}`;
}
