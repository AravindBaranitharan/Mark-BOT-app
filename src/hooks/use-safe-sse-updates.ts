"use client";

import { useEffect, useRef, useCallback } from "react";

/**
 * Hook to safely handle SSE updates without interfering with user interactions
 *
 * Features:
 * - Queues updates when user is actively interacting (dialogs open, forms being filled)
 * - Applies queued updates when safe
 * - Prevents state updates during critical operations
 * - Debounces rapid updates
 */
export function useSafeSSEUpdates<T>(
  onUpdate: (data: T) => void,
  options: {
    /**
     * Function that returns true if user is currently interacting
     * (e.g., dialog is open, form is being filled)
     */
    isUserInteracting?: () => boolean;
    /**
     * Debounce delay in milliseconds (default: 500ms)
     */
    debounceMs?: number;
    /**
     * Maximum queue size before forcing update (default: 10)
     */
    maxQueueSize?: number;
    /**
     * Whether to enable safe updates (default: true)
     */
    enabled?: boolean;
  } = {},
) {
  const {
    isUserInteracting = () => false,
    debounceMs = 500,
    maxQueueSize = 10,
    enabled = true,
  } = options;

  const updateQueueRef = useRef<T[]>([]);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isProcessingRef = useRef(false);

  /**
   * Safely apply an update, either immediately or queue it
   */
  const safeUpdate = useCallback(
    (data: T) => {
      if (!enabled) {
        onUpdate(data);
        return;
      }

      // If user is interacting, queue the update
      if (isUserInteracting()) {
        updateQueueRef.current.push(data);

        // Prevent queue from growing too large
        if (updateQueueRef.current.length > maxQueueSize) {
          // Force apply oldest update
          const oldest = updateQueueRef.current.shift();
          if (oldest) {
            onUpdate(oldest);
          }
        }
        return;
      }

      // User is not interacting, apply update with debouncing
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = setTimeout(() => {
        onUpdate(data);
        debounceTimerRef.current = null;
      }, debounceMs);
    },
    [onUpdate, isUserInteracting, debounceMs, maxQueueSize, enabled],
  );

  /**
   * Process queued updates when safe
   */
  const processQueue = useCallback(() => {
    if (isProcessingRef.current || !enabled) return;
    if (updateQueueRef.current.length === 0) return;
    if (isUserInteracting()) return; // Still interacting, wait

    isProcessingRef.current = true;

    // Process all queued updates
    const updates = [...updateQueueRef.current];
    updateQueueRef.current = [];

    // Apply updates in order
    updates.forEach((update) => {
      onUpdate(update);
    });

    isProcessingRef.current = false;
  }, [onUpdate, isUserInteracting, enabled]);

  /**
   * Check periodically if we can process queued updates (every 3s to reduce CPU)
   */
  useEffect(() => {
    if (!enabled) return;

    const interval = setInterval(() => {
      processQueue();
    }, 3000);

    return () => clearInterval(interval);
  }, [processQueue, enabled]);

  /**
   * Process queue when component unmounts or when explicitly called
   */
  useEffect(() => {
    return () => {
      // Clear debounce timer
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      // Process any remaining queued updates
      if (updateQueueRef.current.length > 0 && !isUserInteracting()) {
        updateQueueRef.current.forEach((update) => {
          onUpdate(update);
        });
        updateQueueRef.current = [];
      }
    };
  }, [onUpdate, isUserInteracting, enabled]);

  return {
    safeUpdate,
    processQueue,
    queueSize: updateQueueRef.current.length,
  };
}
