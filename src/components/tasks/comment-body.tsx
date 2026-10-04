import { cn } from "@/lib/utils";
import { parseCommentBody } from "@/lib/board/mentions";

/**
 * Comment text as plain text (never HTML). Stored mention tokens render as an
 * inline `@Name` chip; a mention of the current user is tinted more strongly.
 */
/** Inline content only (no wrapper), so a clamp can sit on the parent. */
export function CommentBody({
  body,
  currentUserId,
}: {
  body: string;
  currentUserId: string | null;
}) {
  return (
    <>
      {parseCommentBody(body).map((segment, index) =>
        segment.type === "text" ? (
          <span key={index}>{segment.text}</span>
        ) : (
          <span
            key={index}
            className={cn(
              "rounded px-1 py-px font-medium",
              segment.userId === currentUserId
                ? "bg-primary/40"
                : "bg-primary/15",
            )}
          >
            @{segment.name}
          </span>
        ),
      )}
    </>
  );
}
