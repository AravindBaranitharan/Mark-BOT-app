/**
 * Generates a unique, consistent color for a user based on their ID (or name/email fallback).
 * Used for UI accents like per-creator deadline colors.
 */

// Reuse the same vibrant palette we use for teams (works well on white text).
const USER_COLOR_PALETTE = [
  "#3B82F6", // Blue
  "#10B981", // Green
  "#F59E0B", // Amber
  "#EF4444", // Red
  "#8B5CF6", // Purple
  "#EC4899", // Pink
  "#06B6D4", // Cyan
  "#14B8A6", // Teal
  "#F97316", // Orange
  "#84CC16", // Lime
  "#6366F1", // Indigo
  "#A855F7", // Violet
  "#22C55E", // Emerald
  "#0EA5E9", // Sky
  "#BE123C", // Rose
  "#9333EA", // Fuchsia
  "#1E3A8A", // Navy
  "#047857", // Dark Green
  "#DB2777", // Magenta
  "#2563EB", // Royal Blue
];

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return Math.abs(hash);
}

export function getUserColor(
  userId?: string | null,
  fallback?: string | null,
): string {
  const identifier = userId || fallback || "default";
  const hash = hashString(identifier);
  const idx = hash % USER_COLOR_PALETTE.length;
  return USER_COLOR_PALETTE[idx];
}

export function getUserDisplayColor(
  user?: {
    id?: string | null;
    name?: string | null;
    email?: string | null;
  } | null,
): string {
  if (!user) return "#3B82F6";
  return getUserColor(user.id, user.email || user.name || undefined);
}
