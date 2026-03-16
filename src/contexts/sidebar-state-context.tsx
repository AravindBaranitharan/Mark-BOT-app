"use client";

import {
  createContext,
  useContext,
  useCallback,
  useState,
  useEffect,
} from "react";

const STORAGE_KEY = "sidebar-open";

interface SidebarStateContextType {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  resetSidebarState: () => void;
}

const SidebarStateContext = createContext<SidebarStateContextType | undefined>(
  undefined,
);

export function SidebarStateProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  // Same initial value on server and client to avoid hydration mismatch.
  // Restored from localStorage in useEffect (client-only).
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // After mount: restore from localStorage so state persists across navigations.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved !== null) {
        const parsed = JSON.parse(saved);
        if (typeof parsed === "boolean") setSidebarOpen(parsed);
      }
    } catch {
      // Ignore invalid saved value
    }
  }, []);

  // Persist when state changes (e.g. user toggles sidebar).
  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sidebarOpen));
    }
  }, [sidebarOpen]);

  const resetSidebarState = useCallback(() => {
    setSidebarOpen(true);
  }, []);

  const value: SidebarStateContextType = {
    sidebarOpen,
    setSidebarOpen,
    resetSidebarState,
  };

  return (
    <SidebarStateContext.Provider value={value}>
      {children}
    </SidebarStateContext.Provider>
  );
}

export function useSidebarState(): SidebarStateContextType {
  const context = useContext(SidebarStateContext);
  if (context === undefined) {
    throw new Error(
      "useSidebarState must be used within a SidebarStateProvider",
    );
  }
  return context;
}
