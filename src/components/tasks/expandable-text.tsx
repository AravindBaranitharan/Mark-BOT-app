"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

// Tailwind needs full class names, so the supported limits are listed here
const CLAMP: Record<number, string> = {
  3: "line-clamp-3",
  4: "line-clamp-4",
  5: "line-clamp-5",
  6: "line-clamp-6",
  7: "line-clamp-7",
  8: "line-clamp-8",
  10: "line-clamp-10",
  12: "line-clamp-12",
};

interface ExpandableTextProps {
  /** Lines shown while collapsed */
  lines?: 3 | 4 | 5 | 6 | 7 | 8 | 10 | 12;
  /** Classes for the text box itself (font, wrapping, colour) */
  className?: string;
  /** Surface colour the fade blends into: a `from-*` token class */
  fadeFrom?: string;
  children: ReactNode;
}

/**
 * Clamps its content to a few lines and offers "Read more" / "Show less",
 * but only when the content really overflows the clamp (measured, not
 * guessed from a character count). Display only: the content is never cut,
 * just visually hidden. The text box is the element that wraps, so children
 * should be inline (text, spans).
 *
 * Expanded state lives in this component: keep it mounted (a stable `key`)
 * when the parent re-renders and it stays expanded.
 */
export function ExpandableText({
  lines = 6,
  className,
  fadeFrom = "from-background",
  children,
}: ExpandableTextProps) {
  const ref = useRef<HTMLDivElement>(null);
  const contentId = useId();
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    let over: boolean;
    if (!expanded) {
      // Clamped: the full height is in scrollHeight
      over = el.scrollHeight > el.clientHeight + 1;
    } else {
      // Expanded: compare the natural height against `lines` line boxes
      const style = getComputedStyle(el);
      const lineHeight =
        parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.3;
      over = el.scrollHeight > lineHeight * lines + 1;
    }
    setOverflowing((prev) => (prev === over ? prev : over));
  }, [expanded, lines]);

  // Re-measure whenever the content or the toggle state changes...
  useLayoutEffect(() => {
    measure();
  });

  // ...and when the available width changes (sheet resize, rotation)
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const collapsed = !expanded;

  return (
    <div>
      <div className="relative">
        <div
          ref={ref}
          id={contentId}
          className={cn(
            "[overflow-wrap:anywhere]",
            collapsed && CLAMP[lines],
            className,
          )}
        >
          {children}
        </div>
        {collapsed && overflowing ? (
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-linear-to-t to-transparent",
              fadeFrom,
            )}
          />
        ) : null}
      </div>
      {overflowing ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={(event) => {
            // The text may sit inside a click-to-edit surface
            event.stopPropagation();
            setExpanded((value) => !value);
            if (expanded) {
              // Collapsing can leave the top off-screen: bring it back
              requestAnimationFrame(() =>
                ref.current?.scrollIntoView({ block: "nearest" }),
              );
            }
          }}
          className="mt-0.5 inline-flex min-h-6 items-center rounded px-0.5 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/60"
        >
          {expanded ? "Show less" : "Read more"}
        </button>
      ) : null}
    </div>
  );
}
