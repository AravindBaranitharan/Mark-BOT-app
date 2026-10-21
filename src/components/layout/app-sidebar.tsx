"use client";

import { useMemo, useRef, useState, useEffect, useCallback } from "react";
import { logger } from "@/lib/logger";
import { useAblyChannel } from "@/contexts/ably-provider";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  BarChart3,
  Users,
  Calendar,
  DollarSign,
  Home,
  Camera,
  Play,
  ScrollText,
  User,
  History,
  UserCheck,
  LayoutDashboard,
  Video,
  Clapperboard,
  Package,
  Banknote,
  GitBranch,
  ChevronDown,
  CheckCircle2,
  Upload,
  Inbox,
  KanbanSquare,
  Target,
  Gauge,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { canAccessRoute } from "@/lib/rbac/config";
import { UserRole } from "@prisma/client";

interface NavigationSection {
  title: string;
  items: NavigationItem[];
}

interface NavigationSubItem {
  name: string;
  href: string;
  icon?: React.ComponentType<{ className?: string }>;
  itemId?: string;
}

interface NavigationItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  itemId?: string;
  children?: NavigationSubItem[];
}

const DEFAULT_ORDER = {
  Production: ["dashboard", "shoots", "assets", "scripts", "content-pipeline", "tasks", "content-dashboard", "client-requests", "calendar", "client-overview", "client-content", "client-approvals", "client-calendar", "client-invoices", "client-uploads", "client-assets"],
  Management: ["peoples", "leads", "attendance", "check-in", "billing", "salary", "reports", "logs"],
};

const ITEM_ID_MAP: Record<string, NavigationItem> = {
  dashboard: { name: "Dashboard", href: "/dashboard", icon: Home },
  shoots: { name: "Shoots", href: "/shoots", icon: Clapperboard },
  assets: { name: "Assets", href: "/assets", icon: Play },
  scripts: { name: "Scripts", href: "/scripts", icon: ScrollText },
  calendar: { name: "Calendar", href: "/calendar", icon: Calendar },
  peoples: {
    name: "Peoples",
    href: "/staff",
    icon: Users,
    children: [
      { name: "Staff", href: "/staff", icon: User, itemId: "staff" },
      { name: "Clients", href: "/clients", icon: Users, itemId: "clients" },
      { name: "Teams", href: "/teams", icon: Users, itemId: "teams" },
    ],
  },
  clients: { name: "Clients", href: "/clients", icon: Users },
  staff: { name: "Staff", href: "/staff", icon: User },
  attendance: { name: "Attendance", href: "/attendance", icon: UserCheck },
  "check-in": { name: "Check-in", href: "/check-in", icon: UserCheck },
  billing: { name: "Billing", href: "/invoicing", icon: DollarSign },
  reports: { name: "Reports", href: "/analytics", icon: BarChart3 },
  logs: { name: "Logs", href: "/logs", icon: History },
  teams: { name: "Teams", href: "/teams", icon: Users },
  "client-overview": { name: "Overview", href: "/client-portal", icon: LayoutDashboard },
  "client-content": { name: "My Content", href: "/client-portal/content", icon: Video },
  "client-approvals": { name: "Approvals", href: "/client-portal/approvals", icon: CheckCircle2 },
  "client-calendar": { name: "Calendar", href: "/client-portal/calendar", icon: Calendar },
  "client-invoices": { name: "Invoices", href: "/client-portal/invoices", icon: DollarSign },
  "client-uploads": { name: "Uploads", href: "/client-portal/uploads", icon: Upload },
  "client-assets": { name: "Deliverables", href: "/client-portal/assets", icon: Package },
  salary: { name: "Salary", href: "/salary", icon: Banknote },
  "content-pipeline": { name: "Content Flow", href: "/content-pipeline", icon: GitBranch },
  "client-requests": { name: "Client Requests", href: "/client-requests", icon: Inbox },
  tasks: { name: "Tasks", href: "/tasks", icon: KanbanSquare },
  "content-dashboard": { name: "Content Dashboard", href: "/content-dashboard", icon: Gauge },
  leads: { name: "Leads", href: "/leads", icon: Target },
};

export function AppSidebar() {
  const pathname = usePathname();
  const { state } = useSidebar();
  const { data: session } = useSession();
  const navRef = useRef<HTMLElement>(null);
  const sidebarContentRef = useRef<HTMLDivElement>(null);

  const isPeoplesActive =
    pathname === "/staff" ||
    pathname.startsWith("/staff/") ||
    pathname === "/clients" ||
    pathname.startsWith("/clients/") ||
    pathname === "/teams" ||
    pathname.startsWith("/teams/");

  const [peoplesOpen, setPeoplesOpen] = useState(isPeoplesActive);

  // Leads are for sales people and management only; /leads is open to every team role at the
  // route level, so the menu entry depends on the work function (the API enforces it too)
  const [canSeeLeads, setCanSeeLeads] = useState(false);
  useEffect(() => {
    if (!session?.user?.id) return;
    let cancelled = false;
    fetch("/api/work-roles/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d?.success) return;
        setCanSeeLeads(!!d.data?.isManagement || (d.data?.functions ?? []).includes("sales"));
      })
      .catch(() => {
        // the entry just stays hidden
      });
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  // Pending client requests (badge on the "Client Requests" item)
  const [pendingRequests, setPendingRequests] = useState(0);
  const sessionRole = session?.user?.role as UserRole | undefined;
  const canSeeClientRequests =
    !!sessionRole && canAccessRoute(sessionRole, "/client-requests");

  const fetchPendingRequests = useCallback(() => {
    if (!canSeeClientRequests) return;
    fetch("/api/client-requests/count")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.success) setPendingRequests(d.data?.pending ?? 0);
      })
      .catch(() => {
        // badge is best-effort
      });
  }, [canSeeClientRequests]);

  // Refetch on navigation, and when the Client Requests page reports a change
  useEffect(() => {
    fetchPendingRequests();
  }, [fetchPendingRequests, pathname]);

  useEffect(() => {
    window.addEventListener("client-requests-updated", fetchPendingRequests);
    return () =>
      window.removeEventListener("client-requests-updated", fetchPendingRequests);
  }, [fetchPendingRequests]);

  useEffect(() => {
    if (isPeoplesActive) {
      setPeoplesOpen(true);
    }
  }, [isPeoplesActive]);

  const [sidebarPreferences, setSidebarPreferences] = useState<{
    itemOrder: Record<string, string[]>;
    hiddenItems: string[];
  } | null>(null);
  const [preferencesLoading, setPreferencesLoading] = useState(true);
  const preferencesFetchingRef = useRef<boolean>(false);
  const lastUserIdRef = useRef<string | null>(null);

  const SIDEBAR_LAST_ROLE_KEY = "sidebar-last-role";

  // Only use persisted role after mount to avoid hydration mismatch (server never has sessionStorage)
  const [allowPersistedRole, setAllowPersistedRole] = useState(false);

  useEffect(() => {
    setAllowPersistedRole(true);
  }, []);

  // Persist role when session is available so on refresh we can show the same nav until session loads
  useEffect(() => {
    const role = session?.user?.role;
    if (role && typeof role === "string" && Object.values(UserRole).includes(role as UserRole)) {
      try {
        sessionStorage.setItem(SIDEBAR_LAST_ROLE_KEY, role);
      } catch {
        // ignore
      }
    }
  }, [session?.user?.role]);

  const fetchPreferences = useCallback(async () => {
    if (!session?.user?.id) {
      setPreferencesLoading(false);
      return;
    }

    // Reset if userId changed
    if (
      session?.user?.id != null &&
      lastUserIdRef.current !== session.user.id
    ) {
      lastUserIdRef.current = session.user.id;
      preferencesFetchingRef.current = false;
    }

    // Skip if already fetching
    if (preferencesFetchingRef.current) {
      return;
    }

    preferencesFetchingRef.current = true;

    try {
      setPreferencesLoading(true);
      const response = await fetch("/api/user/sidebar-preferences");
      let data: {
        success?: boolean;
        data?: {
          itemOrder?: Record<string, string[]>;
          hiddenItems?: string[];
        };
      };
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (data.success && data.data) {
        setSidebarPreferences({
          itemOrder: data.data.itemOrder || DEFAULT_ORDER,
          hiddenItems: data.data.hiddenItems || [],
        });
      }
    } catch (error: any) {
      // Silently fall back to defaults for network errors (e.g. tab switch, offline)
      if (error?.name !== "AbortError") {
        setSidebarPreferences({
          itemOrder: DEFAULT_ORDER,
          hiddenItems: [],
        });
      }
    } finally {
      setPreferencesLoading(false);
      preferencesFetchingRef.current = false;
    }
  }, [session?.user?.id]);

  useEffect(() => {
    fetchPreferences();
  }, [fetchPreferences]);

  // Real-time: when sidebar preferences are updated (e.g. from another tab), refetch
  useAblyChannel(
    session?.user?.id ? `user:${session.user.id}:sidebar` : "",
    useCallback(() => {
      fetchPreferences();
    }, [fetchPreferences]),
  );

  // Listen for local preference updates (e.g. from settings page in same tab)
  useEffect(() => {
    const handlePreferencesUpdate = () => {
      if (!document.hidden && !preferencesFetchingRef.current) {
        fetchPreferences();
      }
    };

    window.addEventListener("sidebar-preferences-updated", handlePreferencesUpdate);
    return () => {
      window.removeEventListener("sidebar-preferences-updated", handlePreferencesUpdate);
    };
  }, [fetchPreferences]);

  // Memoize navigation sections to prevent unnecessary re-renders
  const navigationSections: NavigationSection[] = useMemo(() => {
    const savedItemOrder = sidebarPreferences?.itemOrder || {};
    const hiddenItems = sidebarPreferences?.hiddenItems || [];
    // Use session role when available. Only use persisted role after mount (allowPersistedRole)
    // so server and client first render match and we avoid hydration errors.
    let userRole: UserRole = (session?.user?.role as UserRole) || UserRole.UNASSIGNED;
    if (allowPersistedRole && !session?.user?.role && typeof window !== "undefined") {
      try {
        const last = sessionStorage.getItem(SIDEBAR_LAST_ROLE_KEY);
        if (last && Object.values(UserRole).includes(last as UserRole)) {
          userRole = last as UserRole;
        }
      } catch {
        // ignore
      }
    }

    // Merge saved preferences with default order, ensuring new items added to defaults are included
    const mergeSection = (saved: string[] | undefined, defaults: string[]) => {
      if (!saved) return defaults;
      const missing = defaults.filter((id) => !saved.includes(id));
      return [...saved, ...missing];
    };
    const itemOrder: Record<string, string[]> = {
      Production: mergeSection(savedItemOrder.Production, DEFAULT_ORDER.Production),
      Management: mergeSection(savedItemOrder.Management, DEFAULT_ORDER.Management),
    };

    // Helper function to check if user can access a route
    const canAccess = (href: string) => {
      return canAccessRoute(userRole, href);
    };

    // Ensure "attendance" is in Management section if user has access and it's not hidden
    if (
      !hiddenItems.includes("attendance") &&
      canAccessRoute(userRole, "/attendance") &&
      !itemOrder.Management.includes("attendance")
    ) {
      const peoplesIndex = itemOrder.Management.indexOf("peoples");
      const staffIndex = itemOrder.Management.indexOf("staff");
      const targetIndex = peoplesIndex >= 0 ? peoplesIndex : staffIndex;
      if (targetIndex >= 0) {
        itemOrder.Management.splice(targetIndex + 1, 0, "attendance");
      } else {
        itemOrder.Management.push("attendance");
      }
    }
    // Ensure "check-in" is in Management section if user has access and it's not hidden
    if (
      !hiddenItems.includes("check-in") &&
      canAccessRoute(userRole, "/check-in") &&
      !itemOrder.Management.includes("check-in")
    ) {
      const peoplesIndex = itemOrder.Management.indexOf("peoples");
      const staffIndex = itemOrder.Management.indexOf("staff");
      const targetIndex = peoplesIndex >= 0 ? peoplesIndex : staffIndex;
      if (targetIndex >= 0) {
        itemOrder.Management.splice(targetIndex + 1, 0, "check-in");
      } else {
        itemOrder.Management.push("check-in");
      }
    }

    // Keep "attendance" and "check-in" in a stable order (Attendance then Check-in)
    // so they don't swap when preferences load or when navigating between the two pages
    const mgmt = itemOrder.Management;
    const idxAttendance = mgmt.indexOf("attendance");
    const idxCheckIn = mgmt.indexOf("check-in");
    if (idxAttendance >= 0 && idxCheckIn >= 0 && idxCheckIn < idxAttendance) {
      mgmt.splice(idxCheckIn, 1);
      mgmt.splice(mgmt.indexOf("attendance") + 1, 0, "check-in");
    }

    // Normalize "clients" and "staff" into "peoples" dropdown
    const rawMgmt = itemOrder.Management || DEFAULT_ORDER.Management;
    const normalizedMgmt: string[] = [];
    let addedPeoples = false;
    for (const id of rawMgmt) {
      if (id === "clients" || id === "staff" || id === "peoples") {
        if (!addedPeoples) {
          normalizedMgmt.push("peoples");
          addedPeoples = true;
        }
      } else {
        normalizedMgmt.push(id);
      }
    }
    if (!addedPeoples) {
      normalizedMgmt.unshift("peoples");
    }
    itemOrder.Management = normalizedMgmt;

    // Build sections based on preferences
    const sections: NavigationSection[] = [];

    // Production section
    const productionItems = (itemOrder.Production || DEFAULT_ORDER.Production)
      .map((itemId) => {
        const item = ITEM_ID_MAP[itemId];
        if (!item || hiddenItems.includes(itemId)) return null;
        // Filter by RBAC permissions
        if (!canAccess(item.href)) return null;
        return { ...item, itemId };
      })
      .filter(
        (item): item is NavigationItem & { itemId: string } => item !== null,
      );

    if (productionItems.length > 0) {
      sections.push({
        title: "Production",
        items: productionItems,
      });
    }

    // Management section
    const managementItems = (itemOrder.Management || DEFAULT_ORDER.Management)
      .map((itemId) => {
        const item = ITEM_ID_MAP[itemId];
        if (!item || hiddenItems.includes(itemId)) return null;
        if (itemId === "leads" && !canSeeLeads) return null;

        // If item has children (e.g. Peoples dropdown)
        if (item.children && item.children.length > 0) {
          const accessibleChildren = item.children.filter(
            (child) => canAccess(child.href) && !hiddenItems.includes(child.itemId || ""),
          );
          if (accessibleChildren.length === 0) return null;
          return { ...item, itemId, children: accessibleChildren };
        }

        // Filter by RBAC permissions
        if (!canAccess(item.href)) return null;
        return { ...item, itemId };
      })
      .filter(
        (item): item is NavigationItem & { itemId: string } => item !== null,
      );

    if (managementItems.length > 0) {
      sections.push({
        title: "Management",
        items: managementItems,
      });
    }

    return sections;
  }, [
    sidebarPreferences,
    session?.user?.role,
    session?.user?.id,
    allowPersistedRole,
    canSeeLeads,
  ]);

  const isActive = (href: string) => {
    // "/client-portal" is the portal home; its sub-pages have their own entries
    if (href === "/teams" || href === "/client-portal") {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(href + "/");
  };

  // Save scroll position when it changes
  useEffect(() => {
    const contentElement = sidebarContentRef.current;
    if (!contentElement) return;

    const handleScroll = () => {
      sessionStorage.setItem(
        "sidebar-scroll-position",
        contentElement.scrollTop.toString(),
      );
    };

    contentElement.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      contentElement.removeEventListener("scroll", handleScroll);
    };
  }, []);

  // Restore scroll position only on initial mount (not on pathname change)
  // Restoring on every navigation caused the sidebar to jump when switching between links
  const hasRestoredScrollRef = useRef(false);
  useEffect(() => {
    const contentElement = sidebarContentRef.current;
    if (!contentElement || hasRestoredScrollRef.current) return;

    const savedScrollPosition = sessionStorage.getItem(
      "sidebar-scroll-position",
    );
    if (savedScrollPosition !== null) {
      hasRestoredScrollRef.current = true;
      requestAnimationFrame(() => {
        if (contentElement) {
          contentElement.scrollTop = parseInt(savedScrollPosition, 10);
        }
      });
    }
  }, []);

  // Save scroll position before navigation (on link click)
  const handleLinkClick = useCallback(() => {
    const contentElement = sidebarContentRef.current;
    if (contentElement) {
      sessionStorage.setItem(
        "sidebar-scroll-position",
        contentElement.scrollTop.toString(),
      );
    }
  }, []);

  // Simplified approach: CSS handles all transitions
  // No GSAP needed - cleaner and more maintainable

  return (
    <Sidebar collapsible="icon">
      <SidebarContent ref={sidebarContentRef}>
        <nav ref={navRef} className="flex flex-col gap-1 relative">
          {navigationSections.map((section) => (
            <div key={section.title} className="pb-3 sidebar-section">
              {/* Section Title - Maintains height even when collapsed */}
              <h3
                className={cn(
                  "text-[10px] sm:text-[11px] font-medium text-sidebar-foreground/60 uppercase tracking-wider",
                  "h-[1.5rem] min-h-[1.5rem] flex items-center", // Fixed height
                  "pb-2 mb-1 px-3",
                  state === "collapsed"
                    ? "opacity-0 pointer-events-none"
                    : "opacity-100",
                )}
                style={{
                  transition: "opacity 0.2s ease-in",
                }}
              >
                {section.title}
              </h3>

              {/* Navigation Links */}
              <div className="flex flex-col gap-1">
                {section.items.map((item) => {
                  const uniqueKey =
                    item.itemId || item.href || `${section.title}-${item.name}`;

                  // If item has children (e.g. Peoples dropdown)
                  if (item.children && item.children.length > 0) {
                    const hasActiveChild = item.children.some((c) => isActive(c.href));

                    if (state === "collapsed") {
                      return (
                        <DropdownMenu key={uniqueKey}>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className={cn(
                                "relative flex items-center justify-center rounded-md h-9 w-full",
                                "text-sidebar-foreground hover:bg-sidebar-accent",
                                "focus-visible:outline-none focus-visible:ring-0",
                                "px-3 mx-0 cursor-pointer transition-colors",
                                hasActiveChild &&
                                  "bg-[rgba(22,51,0,0.08)] text-[#163300] font-semibold hover:bg-[rgba(22,51,0,0.12)]",
                              )}
                              title={item.name}
                            >
                              <span className="flex items-center justify-center flex-shrink-0 w-5 h-5">
                                <item.icon className="h-5 w-5 flex-shrink-0 text-inherit" />
                              </span>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            side="right"
                            align="start"
                            className="min-w-[150px] z-50 bg-popover shadow-md rounded-md border"
                          >
                            <DropdownMenuLabel className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 py-1.5">
                              {item.name}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            {item.children.map((child) => {
                              const childActive = isActive(child.href);
                              const ChildIcon = child.icon || User;
                              return (
                                <DropdownMenuItem key={child.href} asChild>
                                  <Link
                                    href={child.href}
                                    onClick={handleLinkClick}
                                    className={cn(
                                      "flex items-center gap-2 cursor-pointer w-full text-xs sm:text-sm px-2 py-1.5 rounded-md",
                                      childActive &&
                                        "bg-[rgba(22,51,0,0.08)] text-[#163300] font-semibold",
                                    )}
                                  >
                                    <ChildIcon className="h-4 w-4 flex-shrink-0" />
                                    <span>{child.name}</span>
                                  </Link>
                                </DropdownMenuItem>
                              );
                            })}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      );
                    }

                    // Expanded sidebar: render collapsible accordion
                    return (
                      <div key={uniqueKey} className="flex flex-col">
                        <button
                          type="button"
                          onClick={() => setPeoplesOpen((prev) => !prev)}
                          className={cn(
                            "relative flex items-center justify-between rounded-md h-9 w-full",
                            "text-sidebar-foreground hover:bg-sidebar-accent",
                            "focus-visible:outline-none focus-visible:ring-0",
                            "px-3 mx-0 cursor-pointer transition-colors select-none",
                            hasActiveChild &&
                              !peoplesOpen &&
                              "bg-[rgba(22,51,0,0.08)] text-[#163300] font-semibold hover:bg-[rgba(22,51,0,0.12)]",
                          )}
                          aria-expanded={peoplesOpen}
                        >
                          <div className="flex items-center">
                            <span className="absolute flex items-center justify-center flex-shrink-0 z-10 w-5 h-5">
                              <item.icon className="h-5 w-5 flex-shrink-0 text-inherit" />
                            </span>
                            <span className="text-xs sm:text-sm font-normal whitespace-nowrap ml-8">
                              {item.name}
                            </span>
                          </div>
                          <ChevronDown
                            className={cn(
                              "h-4 w-4 text-sidebar-foreground/60 transition-transform duration-200",
                              peoplesOpen && "rotate-180 text-sidebar-foreground",
                            )}
                          />
                        </button>

                        {peoplesOpen && (
                          <div className="flex flex-col gap-0.5 ml-5 pl-3 border-l border-sidebar-border/60 my-1">
                            {item.children.map((child) => {
                              const childActive = isActive(child.href);
                              const ChildIcon = child.icon || User;
                              return (
                                <Link
                                  key={child.href}
                                  href={child.href}
                                  onClick={handleLinkClick}
                                  className={cn(
                                    "flex items-center gap-2.5 rounded-md h-8 px-2 text-xs sm:text-sm",
                                    "text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent",
                                    "transition-colors",
                                    childActive &&
                                      "bg-[rgba(22,51,0,0.08)] text-[#163300] font-semibold hover:bg-[rgba(22,51,0,0.12)]",
                                  )}
                                  aria-current={childActive ? "page" : undefined}
                                >
                                  <ChildIcon className="h-4 w-4 flex-shrink-0" />
                                  <span className="truncate">{child.name}</span>
                                </Link>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const active = isActive(item.href);
                  const badgeCount =
                    item.itemId === "client-requests" ? pendingRequests : 0;
                  return (
                    <Link
                      key={uniqueKey}
                      href={item.href}
                      onClick={handleLinkClick}
                      className={cn(
                        "relative flex items-center rounded-md h-9",
                        "w-full", // Always full width; collapsed width is handled by global CSS to avoid a jump
                        "text-sidebar-foreground",
                        "hover:bg-sidebar-accent",
                        "focus-visible:outline-none focus-visible:ring-0",
                        active && "bg-[rgba(22,51,0,0.08)] text-[#163300] font-semibold hover:bg-[rgba(22,51,0,0.12)]",
                        // Fixed padding and margin - same in both states
                        "px-3", // Same left and right padding always (12px each)
                        "mx-0", // No horizontal margin
                      )}
                      aria-current={active ? "page" : undefined}
                    >
                      {/* Icon - Fixed position at left padding, NEVER moves */}
                      <span className="absolute flex items-center justify-center flex-shrink-0 z-10 w-5 h-5">
                        <item.icon className="h-5 w-5 flex-shrink-0 text-inherit" />
                      </span>
                      {/* Text - Positioned after icon, fades in/out */}
                      <span
                        className={cn(
                          "text-xs sm:text-sm font-normal whitespace-nowrap",
                          state === "collapsed"
                            ? "opacity-0 overflow-hidden pointer-events-none"
                            : "opacity-100 ml-8", // ml-8 = left padding (12px) + icon width (20px) + gap (12px)
                        )}
                      >
                        {item.name || "Untitled"}
                      </span>
                      {badgeCount > 0 &&
                        (state === "collapsed" ? (
                          <span
                            className="absolute top-1.5 right-2 z-20 h-2 w-2 rounded-full bg-[#9FE870] ring-2 ring-sidebar"
                            aria-label={`${badgeCount} pending`}
                          />
                        ) : (
                          <span
                            className="ml-auto min-w-5 rounded-full bg-[#163300] px-1.5 text-center text-[10px] font-semibold leading-5 text-white"
                            aria-label={`${badgeCount} pending`}
                          >
                            {badgeCount > 99 ? "99+" : badgeCount}
                          </span>
                        ))}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </SidebarContent>

      <SidebarFooter className="px-2 py-4">
        <div className="flex items-center justify-start px-1">
          <SidebarTrigger />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
