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
} from "lucide-react";
import { getTeamTypeIconComponent } from "@/lib/icons/team-type-icon";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useTeams } from "@/contexts/team-context";
import { canAccessRoute } from "@/lib/rbac/config";
import { UserRole } from "@prisma/client";
import { getTeamRoute } from "@/lib/utils/team-slug";

interface NavigationSection {
  title: string;
  items: NavigationItem[];
}

interface NavigationItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  itemId?: string;
}

const DEFAULT_ORDER = {
  Production: ["dashboard", "shoots", "assets", "scripts", "content-pipeline", "calendar", "client-overview", "client-content", "client-assets"],
  Management: ["clients", "staff", "attendance", "check-in", "billing", "salary", "reports", "logs"],
  Teams: ["teams"],
};

const ITEM_ID_MAP: Record<string, NavigationItem> = {
  dashboard: { name: "Dashboard", href: "/dashboard", icon: Home },
  shoots: { name: "Shoots", href: "/shoots", icon: Clapperboard },
  assets: { name: "Assets", href: "/assets", icon: Play },
  scripts: { name: "Scripts", href: "/scripts", icon: ScrollText },
  calendar: { name: "Calendar", href: "/calendar", icon: Calendar },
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
  "client-assets": { name: "Deliverables", href: "/client-portal/assets", icon: Package },
  salary: { name: "Salary", href: "/salary", icon: Banknote },
  "content-pipeline": { name: "Content Flow", href: "/content-pipeline", icon: GitBranch },
};

export function AppSidebar() {
  const pathname = usePathname();
  const { state } = useSidebar();
  const { data: session } = useSession();
  const { contentCreationTeams, isLoading: teamsLoading } = useTeams();
  const navRef = useRef<HTMLElement>(null);
  const sidebarContentRef = useRef<HTMLDivElement>(null);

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
      Teams: mergeSection(savedItemOrder.Teams, DEFAULT_ORDER.Teams),
    };

    // Ensure "attendance" is in Management section if user has access and it's not hidden
    if (
      !hiddenItems.includes("attendance") &&
      canAccessRoute(userRole, "/attendance") &&
      !itemOrder.Management.includes("attendance")
    ) {
      const staffIndex = itemOrder.Management.indexOf("staff");
      if (staffIndex >= 0) {
        itemOrder.Management.splice(staffIndex + 1, 0, "attendance");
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
      const staffIndex = itemOrder.Management.indexOf("staff");
      if (staffIndex >= 0) {
        itemOrder.Management.splice(staffIndex + 1, 0, "check-in");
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

    // Helper function to check if user can access a route
    const canAccess = (href: string) => {
      return canAccessRoute(userRole, href);
    };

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

    // Teams section
    const teamsItems = (itemOrder.Teams || DEFAULT_ORDER.Teams)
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

    // Add dynamic team items (ordered by displayOrder from Teams page)
    // Filter teams based on user role:
    // - TEAM_MANAGER and TEAM_MEMBER: only show teams where user is a member (manager or member)
    // - Others: show all teams (already filtered by API)
    let filteredTeams = contentCreationTeams;

    if (
      (userRole === UserRole.TEAM_MANAGER ||
        userRole === UserRole.TEAM_MEMBER) &&
      session?.user?.id
    ) {
      // For team managers and team members, only show teams where they are a member
      filteredTeams = filteredTeams.filter((team) => {
        // Check if team has members array and if current user is a member (manager or member role)
        if (team.members && Array.isArray(team.members) && session?.user?.id) {
          return team.members.some((member) => member.id === session.user.id);
        }
        return false;
      });
    } else {
      // For other roles, only show teams with showInSidebar flag
      filteredTeams = filteredTeams.filter((team) => team?.showInSidebar);
    }

    const dynamicTeamItems = filteredTeams
      .filter((team) => team?.name && team?.id)
      .map((team) => {
        // Use the centralized getTeamRoute utility for consistent routing
        const href = getTeamRoute({
          id: team.id,
          name: team.name,
          showInSidebar: team.showInSidebar,
        });

        return {
          name: team.name.trim() || "Untitled Team",
          href,
          icon: getTeamTypeIconComponent(team.teamType?.icon),
        };
      });

    if (teamsItems.length > 0 || dynamicTeamItems.length > 0) {
      sections.push({
        title: "Teams",
        items: [...teamsItems, ...dynamicTeamItems],
      });
    }

    return sections;
  }, [
    contentCreationTeams,
    sidebarPreferences,
    session?.user?.role,
    session?.user?.id,
    allowPersistedRole,
  ]);

  const isActive = (href: string) => {
    if (href === "/teams") {
      return pathname === "/teams";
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
                  const active = isActive(item.href);
                  const uniqueKey =
                    item.href || `${section.title}-${item.name}`;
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
