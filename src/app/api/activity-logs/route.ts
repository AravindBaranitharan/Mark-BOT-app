import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { z } from "zod";
import {
  getCachedLogsResponse,
  cacheLogsResponse,
} from "@/lib/cache/activity-logs";

// GET activity logs with filters
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role as UserRole;
    const userId = session.user.id;

    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const entityType = searchParams.get("entityType");
    const staffTeamId = searchParams.get("staffTeamId");
    const staffUserId = searchParams.get("staffUserId");
    const limit = parseInt(searchParams.get("limit") || "50");
    const offset = parseInt(searchParams.get("offset") || "0");

    // For cache key: resolve allowed team IDs per role (set in branches below)
    let allowedTeamIdsForCache: string[] | undefined;

    // Build where clause
    const where: any = {};

    // For TEAM_MANAGER and TEAM_MEMBER, get their teams and filter logs accordingly
    let managedTeamIds: string[] = [];
    let memberTeamIds: string[] = [];

    if (userRole === UserRole.TEAM_MANAGER) {
      // Get ALL teams where user is a member (regardless of TeamMembership.role)
      // If a user has UserRole.TEAM_MANAGER, they manage all teams they belong to
      const userTeams = await prisma.teamMembership.findMany({
        where: {
          userId,
        },
        select: {
          teamId: true,
        },
      });

      managedTeamIds = userTeams.map((t) => t.teamId);

      console.log("🔍 Team Manager Managed Teams:", {
        userId,
        userRole,
        managedTeamIds,
        requestedTeamId: teamId,
        userTeamsCount: userTeams.length,
      });

      if (managedTeamIds.length === 0) {
        console.warn("⚠️ Team Manager has no managed teams");
        // No teams managed, return empty result
        return NextResponse.json({
          success: true,
          data: [],
          pagination: {
            total: 0,
            limit,
            offset,
            hasMore: false,
          },
        });
      }

      // If a specific teamId is requested, verify it's in managed teams and filter to that team
      // Otherwise, show all logs from managed teams
      const allowedTeamIds =
        teamId && managedTeamIds.includes(teamId) ? [teamId] : managedTeamIds;
      allowedTeamIdsForCache = allowedTeamIds.slice().sort();

      // Filter by managed teams (or specific team if requested and valid)
      // Also include logs created by team managers in their managed teams, even if teamId is null
      where.OR = [
        {
          teamId: {
            in: allowedTeamIds,
          },
        },
        // Include logs with null teamId if they were created by users in managed teams
        {
          teamId: null,
          user: {
            teamMemberships: {
              some: {
                teamId: {
                  in: allowedTeamIds,
                },
              },
            },
          },
        },
      ];
    } else if (userRole === UserRole.TEAM_MEMBER) {
      // Get teams where user is a member
      const userTeams = await prisma.teamMembership.findMany({
        where: {
          userId,
        },
        select: {
          teamId: true,
        },
      });

      memberTeamIds = userTeams.map((t) => t.teamId);

      console.log("🔍 Team Member Teams:", {
        userId,
        userRole,
        memberTeamIds,
        requestedTeamId: teamId,
        userTeamsCount: userTeams.length,
      });

      if (memberTeamIds.length === 0) {
        // No teams, return empty result
        return NextResponse.json({
          success: true,
          data: [],
          pagination: {
            total: 0,
            limit,
            offset,
            hasMore: false,
          },
        });
      }

      // If a specific teamId is requested, verify it's in member teams and filter to that team
      // Otherwise, show all logs from member teams
      const allowedTeamIds =
        teamId && memberTeamIds.includes(teamId) ? [teamId] : memberTeamIds;
      allowedTeamIdsForCache = allowedTeamIds.slice().sort();

      // Filter by member teams (or specific team if requested and valid)
      where.OR = [
        {
          teamId: {
            in: allowedTeamIds,
          },
        },
        // Include logs with null teamId if they were created by users in member teams
        {
          teamId: null,
          user: {
            teamMemberships: {
              some: {
                teamId: {
                  in: allowedTeamIds,
                },
              },
            },
          },
        },
      ];
    } else if (teamId) {
      // For other roles (DIRECTOR, PROJECT_MANAGER), use provided teamId filter
      where.teamId = teamId;
      allowedTeamIdsForCache = [teamId];
    }

    // Handle staff filters
    if (userRole === UserRole.TEAM_MANAGER) {
      // For TEAM_MANAGER, restrict staff filters to their teams only
      if (staffUserId) {
        // Verify the staff user is in one of the managed teams
        const staffTeamMembership = await prisma.teamMembership.findFirst({
          where: {
            userId: staffUserId,
            teamId: {
              in: managedTeamIds,
            },
          },
        });

        if (staffTeamMembership) {
          // If we have an OR condition, we need to add user filter to both OR branches
          if (where.OR) {
            where.OR = where.OR.map((condition: any) => ({
              ...condition,
              user: {
                id: staffUserId,
              },
            }));
          } else {
            where.user = {
              id: staffUserId,
            };
          }
        } else {
          // Staff user not in managed teams, return empty result
          return NextResponse.json({
            success: true,
            data: [],
            pagination: {
              total: 0,
              limit,
              offset,
              hasMore: false,
            },
          });
        }
      }
      // Ignore staffTeamId filter for TEAM_MANAGER (security)
    } else if (userRole === UserRole.TEAM_MEMBER) {
      // For TEAM_MEMBER, restrict staff filters to their teams only
      if (staffUserId) {
        // Verify the staff user is in one of the member teams
        const staffTeamMembership = await prisma.teamMembership.findFirst({
          where: {
            userId: staffUserId,
            teamId: {
              in: memberTeamIds,
            },
          },
        });

        if (staffTeamMembership) {
          // If we have an OR condition, we need to add user filter to both OR branches
          if (where.OR) {
            where.OR = where.OR.map((condition: any) => ({
              ...condition,
              user: {
                id: staffUserId,
              },
            }));
          } else {
            where.user = {
              id: staffUserId,
            };
          }
        } else {
          // Staff user not in member teams, return empty result
          return NextResponse.json({
            success: true,
            data: [],
            pagination: {
              total: 0,
              limit,
              offset,
              hasMore: false,
            },
          });
        }
      }
      // Ignore staffTeamId filter for TEAM_MEMBER (security)
    } else if (staffTeamId || staffUserId) {
      where.user = {};

      if (staffTeamId) {
        where.user.teamMemberships = {
          some: {
            teamId: staffTeamId,
          },
        };
      }

      if (staffUserId) {
        where.user.id = staffUserId;
      }
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        where.createdAt.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999); // Include the entire end date
        where.createdAt.lte = end;
      }
    }

    if (entityType) {
      where.entityType = entityType;
    }

    // Cache: only first page (offset=0) to avoid key explosion
    if (offset === 0) {
      const cacheFilter: Record<string, unknown> = {
        userId,
        userRole,
        teamId: teamId ?? null,
        startDate: startDate ?? null,
        endDate: endDate ?? null,
        entityType: entityType ?? null,
        staffTeamId: staffTeamId ?? null,
        staffUserId: staffUserId ?? null,
        limit,
        offset,
        allowedTeamIds: allowedTeamIdsForCache?.slice().sort() ?? null,
      };
      const cached = await getCachedLogsResponse(cacheFilter);
      if (cached) {
        return NextResponse.json({
          success: true,
          data: cached.data,
          pagination: cached.pagination,
          cached: true,
        });
      }
    }

    // Debug logging for team managers and team members
    if (
      userRole === UserRole.TEAM_MANAGER ||
      userRole === UserRole.TEAM_MEMBER
    ) {
      console.log(
        `🔍 ${userRole === UserRole.TEAM_MANAGER ? "Team Manager" : "Team Member"} Logs Query:`,
        {
          managedTeamIds:
            userRole === UserRole.TEAM_MANAGER ? managedTeamIds : undefined,
          memberTeamIds:
            userRole === UserRole.TEAM_MEMBER ? memberTeamIds : undefined,
          requestedTeamId: teamId,
          allowedTeamIds:
            userRole === UserRole.TEAM_MANAGER
              ? teamId && managedTeamIds.includes(teamId)
                ? [teamId]
                : managedTeamIds
              : teamId && memberTeamIds.includes(teamId)
                ? [teamId]
                : memberTeamIds,
          whereClause: JSON.stringify(where, null, 2),
          dateRange: startDate ? { startDate, endDate } : "none",
          entityType: entityType || "all",
          userId,
        },
      );
    }

    // Fetch logs with user and team information
    const logs = await prisma.activityLog.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
          },
        },
        team: {
          select: {
            id: true,
            name: true,
            color: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      take: limit,
      skip: offset,
    });

    // Get total count for pagination
    const total = await prisma.activityLog.count({ where });

    const pagination = {
      total,
      limit,
      offset,
      hasMore: offset + limit < total,
    };

    // Cache first page for next time
    if (offset === 0) {
      const cacheFilter: Record<string, unknown> = {
        userId,
        userRole,
        teamId: teamId ?? null,
        startDate: startDate ?? null,
        endDate: endDate ?? null,
        entityType: entityType ?? null,
        staffTeamId: staffTeamId ?? null,
        staffUserId: staffUserId ?? null,
        limit,
        offset,
        allowedTeamIds: allowedTeamIdsForCache?.slice().sort() ?? null,
      };
      await cacheLogsResponse(cacheFilter, { data: logs, pagination });
    }

    // Debug logging for team managers
    if (userRole === UserRole.TEAM_MANAGER) {
      console.log("📊 Team Manager Logs Result:", {
        total,
        returned: logs.length,
        logs: logs.map((log) => ({
          id: log.id,
          entityType: log.entityType,
          description: log.description.substring(0, 50),
          teamId: log.teamId,
          createdAt: log.createdAt,
        })),
      });
    }

    return NextResponse.json({
      success: true,
      data: logs,
      pagination,
    });
  } catch (error) {
    logger.error("Get activity logs error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

// POST create activity log (called internally by other API endpoints)
const createLogSchema = z.object({
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().optional(),
  description: z.string(),
  metadata: z.record(z.string(), z.any()).optional(),
  teamId: z.string().optional(),
  // userId is removed from schema - will use session userId for security
});

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = await request.json();
    const { action, entityType, entityId, description, metadata, teamId } =
      createLogSchema.parse(body);

    // Use session userId for security (don't trust client-provided userId)
    const userId = session.user.id;

    // Create the log
    const log = await prisma.activityLog.create({
      data: {
        action,
        entityType,
        entityId,
        description,
        metadata: metadata || {},
        teamId,
        userId,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
          },
        },
        team: {
          select: {
            id: true,
            name: true,
            color: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      data: log,
    });
  } catch (error) {
    logger.error("Create activity log error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid request data",
          details: error.issues,
        },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
