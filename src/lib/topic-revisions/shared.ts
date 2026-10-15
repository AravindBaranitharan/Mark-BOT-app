// Shared by API routes and client components - keep free of Node-only imports.

export const REVISION_KINDS = ["script", "topic"] as const;
export type RevisionKind = (typeof REVISION_KINDS)[number];

export const REVISION_KIND_LABELS: Record<RevisionKind, string> = {
  script: "Script",
  topic: "Topic details",
};

/** What a "topic" revision stores in `content` (as a JSON string). */
export interface TopicRevisionContent {
  name: string;
  description: string | null;
}

export function serializeTopicContent(value: TopicRevisionContent): string {
  return JSON.stringify({ name: value.name, description: value.description ?? null });
}

/** Parse a "topic" revision's content. Returns null when it isn't the expected JSON. */
export function parseTopicContent(content: string): TopicRevisionContent | null {
  try {
    const parsed = JSON.parse(content);
    if (parsed && typeof parsed === "object" && typeof parsed.name === "string") {
      return {
        name: parsed.name,
        description: typeof parsed.description === "string" ? parsed.description : null,
      };
    }
  } catch {
    // fall through
  }
  return null;
}

/**
 * Text to show and diff for a revision: script text as is, topic details as
 * "Name: ...\nDescription: ..." lines so the line diff reads naturally.
 */
export function revisionDisplayText(kind: string, content: string): string {
  if (kind !== "topic") return content;
  const parsed = parseTopicContent(content);
  if (!parsed) return content;
  return `Name: ${parsed.name}\nDescription: ${parsed.description ?? ""}`;
}
