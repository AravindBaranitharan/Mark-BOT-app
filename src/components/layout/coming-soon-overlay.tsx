"use client";

import { cn } from "@/lib/utils";

interface ComingSoonOverlayProps {
  children: React.ReactNode;
  title?: string;
  message?: string;
  description?: string;
  className?: string;
  show?: boolean; // Control whether to show the overlay
}

export function ComingSoonOverlay({
  children,
  title = "Coming Soon",
  message = "We're polishing this experience for you. Check back again shortly.",
  description,
  className,
  show = true, // Default to true for backward compatibility
}: ComingSoonOverlayProps) {
  // If show is false, just render children without overlay
  if (!show) {
    return <>{children}</>;
  }

  return (
    <div className={cn("relative", className)}>
      <div
        className="pointer-events-none select-none blur-sm opacity-60"
        aria-hidden="true"
      >
        {children}
      </div>

      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-6 py-12">
        <div className="pointer-events-auto w-full max-w-xl rounded-3xl border border-border/60 bg-background/85 backdrop-blur-xl shadow-2xl shadow-black/10 dark:shadow-black/40 px-10 py-12 text-center space-y-4">
          <span className="text-xs font-semibold uppercase tracking-[0.4em] text-muted-foreground">
            {title}
          </span>
          <h2 className="text-2xl font-semibold leading-tight text-foreground">
            {message}
          </h2>
          {description ? (
            <p className="text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}


