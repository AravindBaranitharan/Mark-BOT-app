/**
 * @mentions inside comment bodies.
 *
 * A mention is stored in the plain-text body as `@[Display Name](userId)` so a
 * comment stays a single string. This file has no server imports: the client
 * uses it to insert and render mentions, the server to validate and notify.
 */

/** Matches one stored mention token. Group 1 = name, group 2 = user id. */
const MENTION_SOURCE = String.raw`@\[([^\]\[\n]{1,80})\]\(([A-Za-z0-9_-]{3,64})\)`;

/** Fresh RegExp each call: a shared /g regex keeps `lastIndex` between uses. */
export function mentionRegExp(): RegExp {
  return new RegExp(MENTION_SOURCE, "g");
}

/** Build the stored token for a user. Brackets in names are stripped. */
export function mentionToken(name: string, userId: string): string {
  const safeName = name.replace(/[\[\]\n]/g, "").trim().slice(0, 80) || "user";
  return `@[${safeName}](${userId})`;
}

export type CommentSegment =
  | { type: "text"; text: string }
  | { type: "mention"; name: string; userId: string };

/** Split a body into plain-text and mention segments, in order. */
export function parseCommentBody(body: string): CommentSegment[] {
  const segments: CommentSegment[] = [];
  const re = mentionRegExp();
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    if (match.index > last) {
      segments.push({ type: "text", text: body.slice(last, match.index) });
    }
    segments.push({ type: "mention", name: match[1], userId: match[2] });
    last = match.index + match[0].length;
  }
  if (last < body.length) {
    segments.push({ type: "text", text: body.slice(last) });
  }
  return segments;
}

/** Unique user ids mentioned in a body. */
export function parseMentionIds(body: string): string[] {
  const ids = new Set<string>();
  const re = mentionRegExp();
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) ids.add(match[2]);
  return [...ids];
}

/** The body as a reader sees it: each token becomes `@Name`. */
export function mentionsToPlainText(body: string): string {
  return body.replace(mentionRegExp(), (_m, name: string) => `@${name}`);
}

/** Length of the visible text, so tokens don't eat into the comment limit. */
export function plainLength(body: string): number {
  return mentionsToPlainText(body).length;
}

/**
 * Turn mention tokens whose user is not in `allowedIds` back into plain
 * `@Name` text, so a forged token can never render as a chip for someone
 * outside the client's board.
 */
export function keepOnlyAllowedMentions(
  body: string,
  allowedIds: Set<string>,
): string {
  return body.replace(mentionRegExp(), (token, name: string, id: string) =>
    allowedIds.has(id) ? token : `@${name}`,
  );
}
