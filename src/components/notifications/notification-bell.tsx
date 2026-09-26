"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { logger } from "@/lib/logger";
import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { NotificationList } from "./notification-list";
import { toast } from "sonner";
import { useAblyChannel } from "@/contexts/ably-provider";

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
  link?: string | null;
}

/** Payload from Ably channel notifications:user:{userId} (must match server publish shape). */
interface AblyNotificationPayload {
  notification?: {
    id: string;
    title: string;
    message: string;
    type: string;
    isRead?: boolean;
    createdAt: string;
    link?: string | null;
  };
}

export function NotificationBell() {
  const { data: session } = useSession();
  const router = useRouter();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications],
  );
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const shownToastIdsRef = useRef<Set<string>>(new Set());
  const previousIdsRef = useRef<Set<string>>(new Set());

  const fetchNotifications = useCallback(
    async (options?: {
      showToastsForNew?: boolean;
    }): Promise<Notification[]> => {
      if (!session?.user?.id) return [];

      try {
        setLoading(true);
        const response = await fetch("/api/notifications");
        if (!response.ok) return [];
        const data = await response.json();
        const list = (data.success ? data.data || [] : []) as Notification[];
        setNotifications(list);

        const showToasts =
          options?.showToastsForNew && previousIdsRef.current.size > 0;
        if (showToasts) {
          const prevIds = previousIdsRef.current;
          const newUnread = list.filter(
            (n) =>
              !n.isRead &&
              !prevIds.has(n.id) &&
              !shownToastIdsRef.current.has(n.id),
          );
          for (const n of newUnread) {
            shownToastIdsRef.current.add(n.id);
            toast.info(n.title || "Notification", {
              description: n.message,
              duration: 5000,
              className:
                "!text-foreground [&>div]:!text-foreground [&>div>div]:!text-foreground",
              style: { color: "hsl(var(--foreground))" },
            });
          }
        }
        previousIdsRef.current = new Set(list.map((n) => n.id));
        return list;
      } catch (error) {
        logger.error("Failed to fetch notifications:", error);
        return [];
      } finally {
        setLoading(false);
      }
    },
    [session?.user?.id],
  );

  // Merge a single notification from Ably into local state (no refetch).
  const applyRealtimeNotification = useCallback(
    (payload: AblyNotificationPayload) => {
      const n = payload?.notification;
      if (!n?.id) return;
      const notification: Notification = {
        id: n.id,
        title: n.title ?? "",
        message: n.message ?? "",
        type: n.type ?? "",
        isRead: n.isRead ?? false,
        link: n.link ?? null,
        createdAt:
          typeof n.createdAt === "string"
            ? n.createdAt
            : (n as any).createdAt instanceof Date
              ? (n as any).createdAt.toISOString()
              : new Date().toISOString(),
      };
      setNotifications((prev) => {
        const exists = prev.some((item) => item.id === notification.id);
        return exists
          ? prev.map((item) =>
              item.id === notification.id ? notification : item,
            )
          : [notification, ...prev].slice(0, 50);
      });
      // Show toast for new, unread notifications we haven't shown yet
      if (
        !notification.isRead &&
        !shownToastIdsRef.current.has(notification.id)
      ) {
        shownToastIdsRef.current.add(notification.id);
        const type = String(notification.type || "").toUpperCase();
        if (type === "TASK_ASSIGNED") {
          toast.info(notification.title || "Task Notification", {
            description:
              notification.message || "You have a task notification",
            duration: 5000,
            className:
              "!text-foreground [&>div]:!text-foreground [&>div>div]:!text-foreground",
            style: { color: "hsl(var(--foreground))" },
          });
        } else {
          toast.info(notification.title || "Notification", {
            description: notification.message,
            duration: 5000,
            className:
              "!text-foreground [&>div]:!text-foreground [&>div>div]:!text-foreground",
            style: { color: "hsl(var(--foreground))" },
          });
        }
      }
    },
    [],
  );

  // Real-time via Ably: merge payload into state and show toast; no refetch.
  useAblyChannel<AblyNotificationPayload>(
    session?.user?.id ? `notifications:user:${session.user.id}` : "",
    applyRealtimeNotification,
  );

  useEffect(() => {
    if (!session?.user?.id) return;
    fetchNotifications();
    const POLL_INTERVAL_MS = 5 * 60 * 1000; // 5 min backup
    const interval = setInterval(() => {
      if (!document.hidden) fetchNotifications({ showToastsForNew: true });
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [session?.user?.id, fetchNotifications]);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (next) {
        fetchNotifications();
      }
    },
    [fetchNotifications],
  );

  const handleMarkAsRead = async (notificationId: string) => {
    try {
      const response = await fetch(
        `/api/notifications/${notificationId}/read`,
        {
          method: "PATCH",
        },
      );
      if (response.ok) {
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === notificationId ? { ...n, isRead: true } : n,
          ),
        );
      }
    } catch (error) {
      logger.error("Failed to mark notification as read:", error);
      toast.error("Failed to mark notification as read");
    }
  };

  // Click-through: mark as read, close the popover and open the linked page.
  const handleOpenLink = async (notification: Notification) => {
    if (!notification.link) return;
    if (!notification.isRead) {
      void handleMarkAsRead(notification.id);
    }
    setOpen(false);
    router.push(notification.link);
  };

  const handleMarkAllAsRead = async () => {
    try {
      const response = await fetch("/api/notifications/read-all", {
        method: "PATCH",
      });
      if (response.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      }
    } catch (error) {
      logger.error("Failed to mark all notifications as read:", error);
    }
  };

  const handleDelete = async (notificationId: string) => {
    try {
      const response = await fetch(`/api/notifications/${notificationId}`, {
        method: "DELETE",
      });
      if (response.ok) {
        setNotifications((prev) => prev.filter((n) => n.id !== notificationId));
        toast.success("Notification deleted");
      } else {
        toast.error("Failed to delete notification");
      }
    } catch (error) {
      logger.error("Failed to delete notification:", error);
      toast.error("Failed to delete notification");
    }
  };

  if (!session?.user) {
    return null;
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-10 w-10 rounded-full hover:bg-muted transition-colors"
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <Badge
              variant="destructive"
              className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-xs"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-80 p-0"
        align="end"
        side="bottom"
        sideOffset={8}
      >
        <NotificationList
          notifications={notifications}
          loading={loading}
          onMarkAsRead={handleMarkAsRead}
          onOpenLink={handleOpenLink}
          onMarkAllAsRead={handleMarkAllAsRead}
          onRefresh={fetchNotifications}
          onDelete={handleDelete}
        />
      </PopoverContent>
    </Popover>
  );
}
