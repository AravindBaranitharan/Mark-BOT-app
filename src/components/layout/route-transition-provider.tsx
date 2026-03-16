"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { usePathname } from "next/navigation";

interface RouteTransitionContextType {
  isNavigating: boolean;
  currentPath: string;
}

const RouteTransitionContext = createContext<RouteTransitionContextType>({
  isNavigating: false,
  currentPath: "",
});

export function RouteTransitionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [isNavigating, setIsNavigating] = useState(false);
  const [currentPath, setCurrentPath] = useState(pathname);

  useEffect(() => {
    // When pathname changes, we're navigating
    if (pathname !== currentPath) {
      setIsNavigating(true);
      // Small delay to ensure smooth transition
      const timer = setTimeout(() => {
        setCurrentPath(pathname);
        setIsNavigating(false);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [pathname, currentPath]);

  return (
    <RouteTransitionContext.Provider value={{ isNavigating, currentPath: pathname }}>
      {children}
    </RouteTransitionContext.Provider>
  );
}

export function useRouteTransition() {
  return useContext(RouteTransitionContext);
}

