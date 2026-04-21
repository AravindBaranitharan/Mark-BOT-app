"use client";

import { useEffect } from "react";

const CLARITY_PROJECT_ID = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;

/**
 * Initializes Microsoft Clarity when NEXT_PUBLIC_CLARITY_PROJECT_ID is set.
 * Get your project ID from: https://clarity.microsoft.com/projects → Settings → Overview
 */
export function ClarityProvider() {
  useEffect(() => {
    if (!CLARITY_PROJECT_ID || typeof window === "undefined") return;

    import("@microsoft/clarity")
      .then(({ default: Clarity }) => {
        Clarity.init(CLARITY_PROJECT_ID);
      })
      .catch((error) => {
        console.error("[Clarity] Failed to load analytics:", error);
      });
  }, []);

  return null;
}
