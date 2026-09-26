"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Check, RefreshCw, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
  link?: string | null;
}

interface NotificationListProps {
  notifications: Notification[];
  loading: boolean;
  onMarkAsRead: (id: string) => void;
  onOpenLink?: (notification: Notification) => void;
  onMarkAllAsRead: () => void;
  onRefresh: () => void;
  onDelete: (id: string) => void;
}

export function NotificationList({
  notifications,
  loading,
  onMarkAsRead,
  onOpenLink,
  onMarkAllAsRead,
  onRefresh,
  onDelete,
}: NotificationListProps) {
  const unreadNotifications = notifications.filter((n) => !n.isRead);
  const hasUnread = unreadNotifications.length > 0;

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b">
        <h3 className="font-semibold text-sm">Notifications</h3>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshCw
              className={cn("h-3 w-3", loading && "animate-spin")}
            />
          </Button>
          {hasUnread && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={onMarkAllAsRead}
            >
              <Check className="h-3 w-3 mr-1" />
              Mark all read
            </Button>
          )}
        </div>
      </div>

      {/* Notifications List - All scrollable */}
      {notifications.length === 0 ? (
        <div className="p-8 text-center text-sm text-muted-foreground">
          No notifications
        </div>
      ) : (
        <ScrollArea className="h-[400px]">
          <div className="divide-y">
            {notifications.map((notification) => (
              <NotificationItem
                key={notification.id}
                notification={notification}
                onMarkAsRead={onMarkAsRead}
                onOpenLink={onOpenLink}
                onDelete={onDelete}
              />
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}

interface NotificationItemProps {
  notification: Notification;
  onMarkAsRead: (id: string) => void;
  onOpenLink?: (notification: Notification) => void;
  onDelete: (id: string) => void;
}

function NotificationItem({
  notification,
  onMarkAsRead,
  onOpenLink,
  onDelete,
}: NotificationItemProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  
  // Check if message is long enough to need expansion
  const messageLength = notification.message.length;
  const needsExpansion = messageLength > 100; // Rough threshold for 2 lines
  const hasLink = Boolean(notification.link && onOpenLink);

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent any parent click handlers
    onDelete(notification.id);
  };

  const handleMarkAsRead = (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent any parent click handlers
    if (!notification.isRead) {
      onMarkAsRead(notification.id);
    }
  };

  const handleToggleExpand = (e: React.MouseEvent) => {
    // Don't expand if clicking on action buttons
    if ((e.target as HTMLElement).closest('button')) {
      return;
    }
    if (hasLink) {
      onOpenLink?.(notification);
      return;
    }
    if (needsExpansion) {
      setIsExpanded(!isExpanded);
    }
  };

  return (
    <div
      className={cn(
        "p-4 transition-colors",
        !notification.isRead && "bg-muted/30",
        (needsExpansion || hasLink) && "cursor-pointer hover:bg-muted/50"
      )}
      onClick={handleToggleExpand}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h4
              className={cn(
                "text-sm font-medium truncate",
                !notification.isRead && "font-semibold"
              )}
            >
              {notification.title}
            </h4>
            {!notification.isRead && (
              <div className="h-2 w-2 rounded-full bg-primary flex-shrink-0" />
            )}
          </div>
          <div className="mt-1">
            <p
              className={cn(
                "text-xs text-muted-foreground",
                !isExpanded && needsExpansion && "line-clamp-2"
              )}
            >
              {notification.message}
            </p>
            {needsExpansion && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsExpanded(!isExpanded);
                }}
                className="text-xs text-primary hover:underline mt-1 flex items-center gap-1"
              >
                {isExpanded ? (
                  <>
                    <ChevronUp className="h-3 w-3" />
                    Show less
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3 w-3" />
                    Show more
                  </>
                )}
              </button>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {formatDistanceToNow(new Date(notification.createdAt), {
              addSuffix: true,
            })}
          </p>
        </div>
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {!notification.isRead && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 flex-shrink-0 text-muted-foreground hover:text-green-600"
              onClick={handleMarkAsRead}
              title="Mark as read"
            >
              <Check className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 flex-shrink-0 text-muted-foreground hover:text-destructive"
            onClick={handleDelete}
            title="Delete notification"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

