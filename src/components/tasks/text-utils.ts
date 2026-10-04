/** Words a card shows of a task description before cutting it off */
export const CARD_DESCRIPTION_MAX_WORDS = 20;

/**
 * Collapse whitespace and keep only the first `maxWords` words, adding an
 * ellipsis when something was cut. Text at or under the limit is returned
 * as-is (whitespace collapsed), without an ellipsis.
 */
export function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(" ");
  return `${words.slice(0, maxWords).join(" ")}…`;
}
