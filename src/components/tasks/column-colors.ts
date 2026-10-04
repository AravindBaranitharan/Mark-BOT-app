export const COLUMN_COLORS: { name: string; value: string }[] = [
  { name: "Slate", value: "#64748B" },
  { name: "Blue", value: "#3B82F6" },
  { name: "Indigo", value: "#6366F1" },
  { name: "Violet", value: "#8B5CF6" },
  { name: "Pink", value: "#EC4899" },
  { name: "Red", value: "#EF4444" },
  { name: "Orange", value: "#F97316" },
  { name: "Amber", value: "#F59E0B" },
  { name: "Lime", value: "#84CC16" },
  { name: "Green", value: "#16A34A" },
  { name: "Teal", value: "#14B8A6" },
  { name: "Cyan", value: "#06B6D4" },
];

/** Used when a column has no colour */
export const FALLBACK_COLUMN_COLOR = "#64748B";

export function columnColor(color: string | null | undefined): string {
  return color || FALLBACK_COLUMN_COLOR;
}
