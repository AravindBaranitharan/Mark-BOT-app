"use client";

import { SidebarProvider } from "@/components/ui/sidebar";

interface SidebarLayoutWrapperProps {
  children: React.ReactNode;
}

export function SidebarLayoutWrapper({ children }: SidebarLayoutWrapperProps) {
  // The Shadcn SidebarProvider already handles reading the cookie internally
  // and managing its own state. We don't need to pass defaultOpen based on a cookie read here.
  // The `defaultOpen` prop is only for the initial useState value if no cookie is found.
  // The internal useEffect in SidebarProvider will handle loading from cookie.

  return <SidebarProvider>{children}</SidebarProvider>;
}
