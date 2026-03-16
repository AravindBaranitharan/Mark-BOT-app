"use client";

import { SidebarStateProvider } from "@/contexts/sidebar-state-context";

interface ConditionalLayoutWrapperProps {
  children: React.ReactNode;
}

export function ConditionalLayoutWrapper({
  children,
}: ConditionalLayoutWrapperProps) {
  // Sidebar state lives here so it persists across navigations (DashboardLayout
  // remounts per page; this provider does not, so no collapse animation on nav).
  return <SidebarStateProvider>{children}</SidebarStateProvider>;
}
