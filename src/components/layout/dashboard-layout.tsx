"use client";

import { useSession } from "next-auth/react";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState, useMemo } from "react";
import { AppSidebar } from "./app-sidebar";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { PageLoading } from "./page-loading";
import { UserMenu } from "@/components/auth/user-menu";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { useSidebarState } from "@/contexts/sidebar-state-context";

interface DashboardLayoutProps {
  children: React.ReactNode;
  loading?: boolean;
  skeleton?: React.ReactNode;
}

export function DashboardLayout({
  children,
  loading = false,
  skeleton,
}: DashboardLayoutProps) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [isNavigating, setIsNavigating] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);
  // Persists across navigations (provider in root layout), so no collapse animation on nav.
  const { sidebarOpen, setSidebarOpen, resetSidebarState } = useSidebarState();

  const [isMounted, setIsMounted] = useState(false);

  // Mark as mounted after initial render to enable transitions
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsMounted(true);
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  // Track route changes to show skeleton during navigation
  useEffect(() => {
    if (pathname !== prevPathname) {
      setIsNavigating(true);
      setPrevPathname(pathname);
    }
  }, [pathname, prevPathname]);

  // Reset navigation state when page loading completes
  useEffect(() => {
    if (!loading && isNavigating) {
      const timer = setTimeout(() => {
        setIsNavigating(false);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [loading, isNavigating]);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/login");
    }
  }, [status, router]);

  // Expose reset function globally if needed
  useEffect(() => {
    if (typeof window !== "undefined") {
      (
        window as Window & { resetSidebarState?: () => void }
      ).resetSidebarState = resetSidebarState;
    }
  }, [resetSidebarState]);

  // Memoize the header to prevent unnecessary re-renders
  const header = useMemo(
    () => (
      <header className="flex h-14 sm:h-16 shrink-0 items-center justify-between gap-2 sm:gap-4 px-2 sm:px-4 bg-sidebar z-50 w-full border-b border-[#D4A843]/10">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-sm sm:text-base lg:text-lg font-semibold truncate">
            <span className="text-sidebar-foreground">Wynza</span>
            <span className="text-[#D4A843] ml-1.5">Digital Marketing</span>
          </h1>
        </div>
        <div className="flex items-center gap-2 sm:gap-4 flex-shrink-0">
          <NotificationBell />
          <UserMenu />
        </div>
      </header>
    ),
    [],
  );

  // Memoize the sidebar to prevent unnecessary re-renders during navigation
  // But allow it to update when needed (like when teams change in context)
  const sidebar = useMemo(() => <AppSidebar />, []);

  // Only show skeleton for initial authentication check (when status is loading and no session yet)
  // For normal page navigation, just render children (pages should handle their own loading states)
  const isInitialAuthLoading = status === "loading" && !session;

  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={setSidebarOpen}
      defaultOpen={true}
      data-mounting={!isMounted ? "true" : undefined}
    >
      <div className="flex h-screen flex-col overflow-hidden w-full">
        {/* Full-width Header at the top - Stable across navigation */}
        {header}

        {/* Sidebar + Content Layout below header */}
        <div className="flex flex-1 overflow-hidden bg-sidebar w-full">
          {/* Sidebar - Stable across navigation */}
          {sidebar}
          <SidebarInset className="flex-1 overflow-auto bg-sidebar">
            <main className="bg-background rounded-lg p-4 h-full shadow-sm shadow-[#D4A843]/5 ml-0 mr-4 mt-0 mb-4 border border-[#D4A843]/8">
              {isInitialAuthLoading ? (
                skeleton || <PageLoading />
              ) : !session && status !== "loading" ? (
                <div className="flex items-center justify-center h-full min-h-[400px]">
                  <p className="text-sm sm:text-base text-muted-foreground">
                    Redirecting to login...
                  </p>
                </div>
              ) : loading || isNavigating ? (
                // Show loading state during navigation or when page is loading
                <div className="relative w-full h-full">
                  {/* If we have a page-specific skeleton and the page is loading, show it */}
                  {/* Otherwise, show generic loading during navigation */}
                  {loading && skeleton ? skeleton : <PageLoading />}
                </div>
              ) : (
                children
              )}
            </main>
          </SidebarInset>
        </div>
      </div>
    </SidebarProvider>
  );
}
