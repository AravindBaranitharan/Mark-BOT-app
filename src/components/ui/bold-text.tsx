import { Fragment } from "react";

/** Renders **bold** markdown markers as <strong> instead of literal asterisks. */
export function BoldText({ text }: { text?: string | null }) {
  if (!text) return null;
  const parts = text.split(/\*\*([\s\S]+?)\*\*/);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-semibold">
            {part}
          </strong>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  );
}
