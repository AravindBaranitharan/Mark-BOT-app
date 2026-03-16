"use client";

import { useEffect, useState, useCallback } from "react";
import { logger } from "@/lib/logger";
import { useAblyChannel } from "@/contexts/ably-provider";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Clock,
  ExternalLink,
  User,
  Plus,
  Edit,
  Trash2,
  CheckCircle,
  XCircle,
  FileText,
  Video,
  Camera,
  Calendar,
  Users,
  CheckSquare,
  FileEdit,
  Scissors,
  PlayCircle,
  Settings,
  UserPlus,
  UserMinus,
  Key,
  Lock,
  Unlock,
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";

interface ActivityLog {
  id: string;
  action: string;
  entityType: string;
  entityId?: string;
  description: string;
  metadata?: Record<string, any>;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    avatar?: string | null;
  };
  team?: {
    id: string;
    name: string;
    color?: string | null;
  } | null;
}

interface TeamLogsSectionProps {
  teamId: string;
}

export function TeamLogsSection({ teamId }: TeamLogsSectionProps) {
  const router = useRouter();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetch(
        `/api/activity-logs?teamId=${teamId}&limit=5`,
      );
      const data = await response.json();
      if (data.success) setLogs(data.data ?? []);
    } catch (error) {
      logger.error("Failed to fetch logs:", error);
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    if (!teamId) return;
    fetchLogs();
  }, [teamId, fetchLogs]);

  const handleNewLog = useCallback((log: ActivityLog) => {
    if (!log?.id) return;
    setLogs((prev) => {
      if (prev.some((l) => l.id === log.id)) return prev;
      return [log, ...prev].slice(0, 5);
    });
  }, []);

  useAblyChannel(
    teamId ? `activity-logs:team:${teamId}` : "",
    handleNewLog,
  );

  const getActionColor = (action: string) => {
    switch (action.toLowerCase()) {
      case "created":
        return "bg-green-100 text-green-800 border-green-200";
      case "updated":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "deleted":
        return "bg-red-100 text-red-800 border-red-200";
      case "status_changed":
        return "bg-purple-100 text-purple-800 border-purple-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getActionIcon = (action: string, entityType: string) => {
    const actionLower = action.toLowerCase();
    const entityLower = entityType.toLowerCase();

    // Action-specific icons
    switch (actionLower) {
      case "created":
        return <Plus className="h-4 w-4 text-green-600" />;
      case "updated":
      case "edited":
        return <Edit className="h-4 w-4 text-blue-600" />;
      case "deleted":
        return <Trash2 className="h-4 w-4 text-red-600" />;
      case "status_changed":
        return <CheckCircle className="h-4 w-4 text-purple-600" />;
      case "assigned":
      case "member_added":
        return <UserPlus className="h-4 w-4 text-blue-600" />;
      case "reassigned":
        return <Users className="h-4 w-4 text-orange-600" />;
      case "closed":
        return <Lock className="h-4 w-4 text-gray-600" />;
      case "reopened":
        return <Unlock className="h-4 w-4 text-green-600" />;
      case "deactivated":
        return <UserMinus className="h-4 w-4 text-red-600" />;
      case "reactivated":
        return <UserPlus className="h-4 w-4 text-green-600" />;
      case "password_reset":
      case "account_created":
        return <Key className="h-4 w-4 text-yellow-600" />;
      case "team_assigned":
        return <Users className="h-4 w-4 text-indigo-600" />;
      default:
        return <FileText className="h-4 w-4 text-gray-600" />;
    }
  };

  const getEntityIcon = (entityType: string) => {
    switch (entityType.toLowerCase()) {
      case "shoot":
        return <Camera className="h-4 w-4 text-blue-500" />;
      case "deadline":
        return <Calendar className="h-4 w-4 text-orange-500" />;
      case "reel":
        return <Video className="h-4 w-4 text-purple-500" />;
      case "todo":
      case "task":
        return <CheckSquare className="h-4 w-4 text-green-500" />;
      case "topic":
        return <FileText className="h-4 w-4 text-indigo-500" />;
      case "team":
        return <Users className="h-4 w-4 text-indigo-500" />;
      case "client":
        return <User className="h-4 w-4 text-cyan-500" />;
      case "staff":
        return <User className="h-4 w-4 text-pink-500" />;
      case "client_account":
        return <Key className="h-4 w-4 text-yellow-500" />;
      default:
        return <FileText className="h-4 w-4 text-gray-500" />;
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Logs</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Logs</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push(`/teams/${teamId}/logs`)}
            className="gap-2"
          >
            <ExternalLink className="h-4 w-4" />
            See All Logs
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {logs.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Clock className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p>No activity logs yet</p>
          </div>
        ) : (
          <div className="space-y-4">
            {logs.slice(0, 5).map((log) => (
              <div
                key={log.id}
                className="flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
              >
                <Avatar className="h-8 w-8">
                  <AvatarFallback>
                    {log.user.name
                      ? log.user.name
                          .split(" ")
                          .map((n) => n[0])
                          .join("")
                          .toUpperCase()
                      : log.user.email[0].toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    {getActionIcon(log.action, log.entityType)}
                    {getEntityIcon(log.entityType)}
                    <Badge
                      variant="outline"
                      className={`text-xs ${getActionColor(log.action)}`}
                    >
                      {log.action}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {log.entityType}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    {log.description}
                  </p>
                  <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1">
                      <User className="h-3 w-3" />
                      <span>
                        {log.user.name || log.user.email.split("@")[0]}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      <span>
                        {formatDistanceToNow(new Date(log.createdAt), {
                          addSuffix: true,
                        })}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
