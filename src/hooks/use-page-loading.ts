"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Hook that automatically manages loading state for pages
 * Sets loading to true immediately on mount and when pathname changes
 * Pages should set loading to false when their data is loaded
 */
export function usePageLoading() {
  const pathname = usePathname();
  const [loading, setLoading] = useState(true);

  // Reset loading when route changes
  useEffect(() => {
    setLoading(true);
  }, [pathname]);

  // Also set loading to true on initial mount
  useEffect(() => {
    setLoading(true);
  }, []);

  return { loading, setLoading };
}

