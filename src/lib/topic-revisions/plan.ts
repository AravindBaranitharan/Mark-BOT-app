import { serializeTopicContent, type RevisionKind } from "./shared";

/** The topic fields revision history cares about. */
export interface TopicSnapshot {
  name: string;
  description: string | null;
  status: string;
  script: string | null;
  scriptStatus: string;
}

export interface RevisionDraft {
  content: string;
  status: string | null;
}

export interface PlannedRevisionChange {
  kind: RevisionKind;
  /** The content before the edit; written as version 1 only if the topic has no history yet. */
  previous: RevisionDraft | null;
  /** The content after the edit. */
  next: RevisionDraft;
}

/**
 * Work out which revisions an edit calls for. Pure: no database. A "script" change
 * needs the script text to differ; a "topic" change needs name or description to.
 */
export function planTopicRevisions(
  before: TopicSnapshot,
  after: TopicSnapshot,
): PlannedRevisionChange[] {
  const planned: PlannedRevisionChange[] = [];

  const beforeScript = before.script ?? "";
  const afterScript = after.script ?? "";
  if (beforeScript !== afterScript) {
    planned.push({
      kind: "script",
      // A topic that never had a script has no original worth keeping
      previous: beforeScript === "" ? null : { content: beforeScript, status: before.scriptStatus },
      next: { content: afterScript, status: after.scriptStatus },
    });
  }

  const beforeDescription = before.description ?? null;
  const afterDescription = after.description ?? null;
  if (before.name !== after.name || beforeDescription !== afterDescription) {
    planned.push({
      kind: "topic",
      previous: {
        content: serializeTopicContent({ name: before.name, description: beforeDescription }),
        status: before.status,
      },
      next: {
        content: serializeTopicContent({ name: after.name, description: afterDescription }),
        status: after.status,
      },
    });
  }

  return planned;
}
