import {
  mentionToken,
  parseCommentBody,
  plainLength,
} from "@/lib/board/mentions";
import type { BoardUser } from "@/lib/board/types";

/**
 * Textarea <-> stored body round trip.
 *
 * The textarea shows plain text where a mention is simply `@Name`. Alongside
 * it we track WHERE each mention sits as a character range. Typing shifts or
 * drops ranges (reconcile), inserting a suggestion adds one, and on submit
 * the intact ranges are written back as `@[Name](userId)` tokens. A mention
 * whose `@Name` text was edited loses its range and is sent as plain text.
 */

export interface TrackedMention {
  userId: string;
  name: string;
  /** Inclusive start, exclusive end; text.slice(start, end) === `@${name}` */
  start: number;
  end: number;
}

export interface MentionDoc {
  text: string;
  mentions: TrackedMention[];
}

export const EMPTY_DOC: MentionDoc = { text: "", mentions: [] };

/** Display name exactly as the stored token will carry it. */
function tokenName(user: Pick<BoardUser, "name" | "id">): string {
  const first = parseCommentBody(mentionToken(user.name, user.id))[0];
  return first && first.type === "mention" ? first.name : user.name;
}

/** Stored body -> display text plus tracked mention ranges. */
export function docFromBody(body: string): MentionDoc {
  let text = "";
  const mentions: TrackedMention[] = [];
  for (const segment of parseCommentBody(body)) {
    if (segment.type === "text") {
      text += segment.text;
    } else {
      const start = text.length;
      text += `@${segment.name}`;
      mentions.push({
        userId: segment.userId,
        name: segment.name,
        start,
        end: text.length,
      });
    }
  }
  return { text, mentions };
}

/** Display text + ranges -> stored body (trimmed, like the server does). */
export function docToBody(doc: MentionDoc): string {
  const sorted = [...doc.mentions].sort((a, b) => a.start - b.start);
  let out = "";
  let cursor = 0;
  for (const m of sorted) {
    // Skip anything that no longer matches the text it was tracking
    if (m.start < cursor || doc.text.slice(m.start, m.end) !== `@${m.name}`) {
      continue;
    }
    out += doc.text.slice(cursor, m.start);
    out += mentionToken(m.name, m.userId);
    cursor = m.end;
  }
  out += doc.text.slice(cursor);
  return out.trim();
}

/** Visible length as the server counts it (tokens count as `@Name`). */
export function docPlainLength(doc: MentionDoc): number {
  return plainLength(docToBody(doc));
}

/**
 * Apply a plain-text edit: find the changed region (common prefix/suffix),
 * keep mentions entirely before it, shift those entirely after it, and drop
 * any the edit touched.
 */
export function reconcile(prev: MentionDoc, nextText: string): MentionDoc {
  const a = prev.text;
  if (a === nextText) return prev;

  let prefix = 0;
  const shortest = Math.min(a.length, nextText.length);
  while (prefix < shortest && a[prefix] === nextText[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < shortest - prefix &&
    a[a.length - 1 - suffix] === nextText[nextText.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const removedEnd = a.length - suffix;
  const delta = nextText.length - a.length;

  const mentions: TrackedMention[] = [];
  for (const m of prev.mentions) {
    if (m.end <= prefix) mentions.push(m);
    else if (m.start >= removedEnd) {
      mentions.push({ ...m, start: m.start + delta, end: m.end + delta });
    }
  }
  return {
    text: nextText,
    mentions: mentions.filter(
      (m) => nextText.slice(m.start, m.end) === `@${m.name}`,
    ),
  };
}

export interface MentionTrigger {
  /** Index of the `@` */
  at: number;
  /** Text typed after the `@`, up to the caret */
  query: string;
}

const MAX_QUERY = 40;

/**
 * Is the caret inside an `@query` that should offer suggestions?
 * The `@` must start the text or follow whitespace; the query may contain
 * spaces (full names) but never a newline.
 */
export function findTrigger(doc: MentionDoc, caret: number): MentionTrigger | null {
  const { text } = doc;
  const floor = Math.max(0, caret - MAX_QUERY - 1);
  for (let i = caret - 1; i >= floor; i -= 1) {
    const ch = text[i];
    if (ch === "\n") return null;
    if (ch !== "@") continue;
    if (i > 0 && !/\s/.test(text[i - 1])) return null;
    // An inserted mention chip, not something being typed
    if (doc.mentions.some((m) => m.start === i)) return null;
    // The caret sits inside a tracked mention
    if (doc.mentions.some((m) => caret > m.start && caret <= m.end)) return null;
    return { at: i, query: text.slice(i + 1, caret) };
  }
  return null;
}

/** Case-insensitive: start of any word in the name, or an email prefix. */
export function filterMentionUsers(
  users: BoardUser[],
  query: string,
  limit = 6,
): BoardUser[] {
  const q = query.toLowerCase();
  const matches = users.filter((user) => {
    if (!q) return true;
    const name = user.name.toLowerCase();
    if (user.email.toLowerCase().startsWith(q)) return true;
    for (let i = 0; i < name.length; i += 1) {
      if ((i === 0 || /\s/.test(name[i - 1])) && name.startsWith(q, i)) return true;
    }
    return false;
  });
  return matches.slice(0, limit);
}

/** Replace `@query` with `@Name ` and track the new mention. */
export function insertMention(
  doc: MentionDoc,
  trigger: MentionTrigger,
  caret: number,
  user: BoardUser,
): { doc: MentionDoc; caret: number } {
  const name = tokenName(user);
  const after = doc.text.slice(caret);
  const needsSpace = !/^\s/.test(after);
  const inserted = `@${name}${needsSpace ? " " : ""}`;
  const text = doc.text.slice(0, trigger.at) + inserted + after;
  const delta = inserted.length - (caret - trigger.at);

  const mentions: TrackedMention[] = [];
  for (const m of doc.mentions) {
    if (m.end <= trigger.at) mentions.push(m);
    else if (m.start >= caret) {
      mentions.push({ ...m, start: m.start + delta, end: m.end + delta });
    }
  }
  mentions.push({
    userId: user.id,
    name,
    start: trigger.at,
    end: trigger.at + 1 + name.length,
  });
  mentions.sort((x, y) => x.start - y.start);

  return {
    doc: { text, mentions },
    caret: trigger.at + inserted.length + (needsSpace ? 0 : 1),
  };
}
