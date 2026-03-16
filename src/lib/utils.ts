import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { format, startOfDay } from "date-fns"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Get today's date in local timezone (IST for Indian users)
 * Returns a Date object set to midnight in local timezone
 * This ensures the date matches what the user sees on their calendar
 */
export function getTodayLocal(): Date {
  const now = new Date();
  // Create a new date using local year, month, and day
  // This ensures we use the local timezone, not UTC
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return today;
}

/**
 * Get today's date as YYYY-MM-DD string in local timezone
 * This format is timezone-agnostic and works correctly with APIs
 */
export function getTodayLocalString(): string {
  const today = getTodayLocal();
  // Format as YYYY-MM-DD using local timezone
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Format a date to YYYY-MM-DD string in local timezone
 */
export function formatDateLocal(date: Date): string {
  const localDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const year = localDate.getFullYear();
  const month = String(localDate.getMonth() + 1).padStart(2, "0");
  const day = String(localDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Check if two dates are the same day in local timezone
 */
export function isSameDayLocal(date1: Date, date2: Date): boolean {
  return formatDateLocal(date1) === formatDateLocal(date2);
}

/**
 * Create a date from YYYY-MM-DD string in local timezone
 * This ensures the date is interpreted correctly regardless of UTC conversion
 * Also handles ISO strings by extracting just the date part
 */
export function parseDateLocal(dateString: string): Date {
  // Validate input
  if (!dateString || typeof dateString !== "string") {
    throw new Error(`Invalid date string: ${dateString} (must be a non-empty string)`);
  }

  // Extract just the date part (YYYY-MM-DD) from ISO strings or date strings
  const datePart = dateString.trim().split("T")[0].split(" ")[0];
  
  // Validate format
  if (!datePart || !datePart.includes("-")) {
    throw new Error(`Invalid date format: ${dateString} (expected YYYY-MM-DD)`);
  }
  
  const parts = datePart.split("-");
  if (parts.length !== 3) {
    throw new Error(`Invalid date format: ${dateString} (expected YYYY-MM-DD, got ${parts.length} parts)`);
  }
  
  const [year, month, day] = parts.map(Number);
  
  // Validate that we have valid numbers
  if (isNaN(year) || isNaN(month) || isNaN(day)) {
    throw new Error(`Invalid date string: ${dateString} (could not parse as numbers)`);
  }
  
  // Validate reasonable date ranges
  if (year < 1900 || year > 2100) {
    throw new Error(`Invalid year: ${year} (must be between 1900 and 2100)`);
  }
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month: ${month} (must be between 1 and 12)`);
  }
  if (day < 1 || day > 31) {
    throw new Error(`Invalid day: ${day} (must be between 1 and 31)`);
  }
  
  // Create date in local timezone (not UTC)
  const date = new Date(year, month - 1, day);
  
  // Validate the date is valid (catches cases like Feb 30)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error(`Invalid date: ${year}-${month}-${day} (date does not exist)`);
  }
  
  return date;
}

/**
 * Format a date to ISO string but in local timezone (IST for Indian users)
 * This preserves the local date/time values instead of converting to UTC
 * Returns format: YYYY-MM-DDTHH:mm:ss (without Z, indicating local time)
 */
export function formatDateTimeLocal(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
}

/**
 * Format a date to ISO string for API calls, preserving local timezone
 * This is a safer alternative to toISOString() which converts to UTC
 * For dates only (no time), use formatDateLocal() instead
 */
export function toLocalISOString(date: Date): string {
  // If it's a date-only (midnight), use date format
  if (date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0) {
    return formatDateLocal(date);
  }
  // Otherwise include time in local timezone
  return formatDateTimeLocal(date);
}

/**
 * Parse a datetime string (ISO or local format) to local timezone Date
 * Handles both YYYY-MM-DD and YYYY-MM-DDTHH:mm:ss formats
 */
export function parseDateTimeLocal(dateTimeString: string): Date {
  // If it's just a date (YYYY-MM-DD)
  if (!dateTimeString.includes("T")) {
    return parseDateLocal(dateTimeString);
  }
  
  // If it has time, parse it preserving local timezone
  const [datePart, timePart] = dateTimeString.split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  
  if (timePart) {
    const [time, ...rest] = timePart.split(/[Z+-]/); // Remove timezone indicators
    const [hours = 0, minutes = 0, seconds = 0] = time.split(":").map(Number);
    return new Date(year, month - 1, day, hours, minutes, seconds);
  }
  
  return new Date(year, month - 1, day);
}

/**
 * Get current date and time in local timezone (IST for Indian users)
 */
export function getNowLocal(): Date {
  return new Date(); // JavaScript Date already uses local timezone
}

/**
 * Normalize a date to start of day in local timezone
 */
export function startOfDayLocal(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Normalize a date to end of day in local timezone (23:59:59.999)
 */
export function endOfDayLocal(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    23,
    59,
    59,
    999,
  );
}

/**
 * Find the nearest scrollable parent (overflow auto/scroll) and scroll it so the element's top is at the top of the visible area.
 * Falls back to element.scrollIntoView({ block: "start" }) if no scrollable parent is found (e.g. window scroll).
 */
export function scrollElementToTopOfScrollParent(
  element: HTMLElement | null,
  options?: { behavior?: ScrollBehavior },
): void {
  if (!element) return;

  const behavior = options?.behavior ?? "smooth";
  let parent: HTMLElement | null = element.parentElement;

  while (parent) {
    const style = getComputedStyle(parent);
    const overflowY = style.overflowY;
    const isScrollable =
      (overflowY === "auto" ||
        overflowY === "scroll" ||
        overflowY === "overlay") &&
      parent.scrollHeight > parent.clientHeight;

    if (isScrollable) {
      const rect = element.getBoundingClientRect();
      const parentRect = parent.getBoundingClientRect();
      const delta = rect.top - parentRect.top;
      parent.scrollTo({ top: parent.scrollTop + delta, behavior });
      return;
    }
    parent = parent.parentElement;
  }

  element.scrollIntoView({ behavior, block: "start" });
}
