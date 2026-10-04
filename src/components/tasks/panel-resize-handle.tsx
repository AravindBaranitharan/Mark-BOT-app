"use client";

import { cn } from "@/lib/utils";
import type { ResizablePanel } from "./use-resizable-panel";

/**
 * Drag handle along a right-hand panel's left edge. Lives inside the sheet
 * content, so dragging it never counts as an outside click. Hidden below 640px,
 * where the panel is full width.
 */
export function PanelResizeHandle({ panel }: { panel: ResizablePanel }) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize panel"
      aria-valuemin={panel.min}
      aria-valuemax={panel.max}
      aria-valuenow={panel.width}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      data-dragging={panel.dragging || undefined}
      {...panel.handlers}
      className="group/handle absolute inset-y-0 left-0 z-20 hidden w-1.5 cursor-col-resize touch-none outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 sm:block"
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0 left-0 w-px bg-border transition-colors duration-100 group-hover/handle:w-[3px] group-hover/handle:bg-primary/40 group-focus-visible/handle:bg-primary/40 motion-reduce:transition-none",
          panel.dragging && "w-[3px] bg-primary/40",
        )}
      />
    </div>
  );
}
