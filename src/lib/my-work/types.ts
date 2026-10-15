import type { BoardPriority } from "@/lib/board/types";

/** An open Tasks-board card assigned to the signed-in user. */
export interface MyWorkTask {
  id: string;
  title: string;
  priority: BoardPriority;
  /** ISO string, or null */
  dueDate: string | null;
  client: { id: string; name: string };
  column: { id: string; name: string };
  /** The client board's "done" column, so the card can be finished from the dashboard */
  doneColumnId: string | null;
}

/** A topic whose script the signed-in user is assigned to write and that isn't approved yet. */
export interface MyWorkTopic {
  id: string;
  name: string;
  /** "YYYY-MM" */
  month: string;
  /** Topic status value (draft, in_review, approved, ...) */
  status: string;
  /** Script status value */
  scriptStatus: string;
  hasScript: boolean;
  client: { id: string; name: string };
}

export interface MyWork {
  tasks: MyWorkTask[];
  scriptTopics: MyWorkTopic[];
  /** Unassigned topics on teams where the user is a script writer: the shared queue they can claim from. */
  openScriptTopics: MyWorkTopic[];
}

/** Where a script writer opens an assigned topic (works for every staff role). */
export const myWorkTopicHref = (clientId: string, topicId: string) =>
  `/my-work/topics/${clientId}/${topicId}`;
