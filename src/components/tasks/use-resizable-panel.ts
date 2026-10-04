"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "wynza:tasks:panel-width";
export const PANEL_DEFAULT_WIDTH = 440;
export const PANEL_MIN_WIDTH = 380;
const PANEL_MAX_WIDTH = 900;

function maxFor(viewport: number): number {
  return Math.max(
    PANEL_MIN_WIDTH,
    Math.min(PANEL_MAX_WIDTH, Math.floor(viewport * 0.9)),
  );
}

function clamp(width: number, max: number): number {
  return Math.min(max, Math.max(PANEL_MIN_WIDTH, Math.round(width)));
}

function readSaved(): number | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function save(width: number | null) {
  try {
    if (width === null) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, String(Math.round(width)));
  } catch {
    // storage unavailable: the width just won't persist
  }
}

/**
 * Width state for the right-hand task panels (edit and create share it).
 * `open` re-reads the saved width each time a panel opens. The width is
 * always clamped to the current viewport, on read and on window resize.
 */
export function useResizablePanel(open: boolean) {
  const [desired, setDesired] = useState(PANEL_DEFAULT_WIDTH);
  const [viewport, setViewport] = useState(() =>
    typeof window === "undefined" ? 1280 : window.innerWidth,
  );
  const [dragging, setDragging] = useState(false);

  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  const lastWidth = useRef(PANEL_DEFAULT_WIDTH);
  const bodyBackup = useRef<{ userSelect: string; cursor: string } | null>(null);

  const max = maxFor(viewport);
  const width = clamp(desired, max);
  const widthRef = useRef(width);
  widthRef.current = width;
  const maxRef = useRef(max);
  maxRef.current = max;

  useEffect(() => {
    if (!open) return;
    setViewport(window.innerWidth);
    setDesired(readSaved() ?? PANEL_DEFAULT_WIDTH);
  }, [open]);

  useEffect(() => {
    const onResize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const unlockBody = useCallback(() => {
    if (!bodyBackup.current) return;
    document.body.style.userSelect = bodyBackup.current.userSelect;
    document.body.style.cursor = bodyBackup.current.cursor;
    bodyBackup.current = null;
  }, []);

  // Never leave the page unselectable if the panel unmounts mid-drag
  useEffect(() => unlockBody, [unlockBody]);

  const begin = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startWidth: widthRef.current };
    lastWidth.current = widthRef.current;
    bodyBackup.current = {
      userSelect: document.body.style.userSelect,
      cursor: document.body.style.cursor,
    };
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    setDragging(true);
  }, []);

  const move = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current) return;
    // The panel hugs the right edge: dragging left widens it
    const next = clamp(current.startWidth + (current.startX - event.clientX), maxRef.current);
    lastWidth.current = next;
    setDesired(next);
  }, []);

  const end = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!drag.current) return;
      drag.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      unlockBody();
      setDragging(false);
      save(lastWidth.current);
    },
    [unlockBody],
  );

  const set = useCallback((next: number) => {
    const value = clamp(next, maxRef.current);
    setDesired(value);
    save(value);
  }, []);

  const reset = useCallback(() => {
    setDesired(PANEL_DEFAULT_WIDTH);
    save(null);
  }, []);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      const step = event.shiftKey ? 64 : 16;
      let next: number | null = null;
      // Left widens (the handle is the panel's left edge), Right narrows
      if (event.key === "ArrowLeft") next = widthRef.current + step;
      else if (event.key === "ArrowRight") next = widthRef.current - step;
      else if (event.key === "Home") next = PANEL_MIN_WIDTH;
      else if (event.key === "End") next = maxRef.current;
      if (next === null) return;
      // Keep these keys away from the board and sheet shortcuts
      event.preventDefault();
      event.stopPropagation();
      set(next);
    },
    [set],
  );

  return {
    width,
    min: PANEL_MIN_WIDTH,
    max,
    dragging,
    /** Spread on SheetContent: the width as a CSS variable (sm and up) */
    style: { "--panel-w": `${width}px` } as React.CSSProperties,
    handlers: {
      onPointerDown: begin,
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: end,
      onDoubleClick: reset,
      onKeyDown,
    },
  };
}

export type ResizablePanel = ReturnType<typeof useResizablePanel>;
