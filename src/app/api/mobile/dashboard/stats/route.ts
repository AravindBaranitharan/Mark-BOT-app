import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { getAuthenticatedUser } from "@/lib/auth/mobile-auth";
import {
  userService,
  taskService,
  projectService,
  clientService,
  invoiceService,
  teamService,
} from "@/lib/db/services";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import {
  getCachedDashboardStats,
  cacheDashboardStats,
  getCachedGlobalOverview,
  cacheGlobalOverview,
} from "@/lib/cache/dashboard-stats";
import {
  extractRequestMetadata,
  logRequest,
  createErrorResponse,
  createSuccessResponse,
} from "@/lib/utils/request-tracking";

// Mobile-specific dashboard stats endpoint
// Uses JWT token authentication from mobile app
export async function GET(request: NextRequest) {
  const requestId = request.headers.get("X-Request-ID") || undefined;
  const metadata = extractRequestMetadata(request);

  try {
    // Mobile-specific auth (JWT token only)
    const user = await getAuthenticatedUser(request);

    if (!user?.id) {
      logRequest(request, metadata);
      return NextResponse.json(
        createErrorResponse("Unauthorized", 401, "UNAUTHORIZED", requestId),
        { status: 401 }
      );
    }

    const userId = user.id;
    const userRole = user.role as UserRole;

    // Extract teamId from query parameters
    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId") || undefined;

    // Validate teamId if provided
    if (teamId) {
      // Verify team exists and user has access to it
      const team = await prisma.team.findUnique({
        where: { id: teamId },
        include: {
          members: {
            where: { userId },
          },
        },
      });

      if (!team) {
        logRequest(request, metadata, userId);
        return NextResponse.json(
          createErrorResponse("Team not found", 404, "NOT_FOUND", requestId),
          { status: 404 }
        );
      }

      // For TEAM_MANAGER, verify they manage this team
      if (userRole === UserRole.TEAM_MANAGER) {
        const membership = team.members.find((m) => m.userId === userId);
        if (!membership || membership.role !== "manager") {
          logRequest(request, metadata, userId);
          return NextResponse.json(
            createErrorResponse(
              "You don't have access to this team",
              403,
              "FORBIDDEN",
              requestId
            ),
            { status: 403 }
          );
        }
      }
    }

    // Log request with metadata including teamId
    logRequest(request, { ...metadata, teamId }, userId);

    // Try to get cached stats first (with teamId in cache key if provided)
    const cacheKey = teamId ? `${userId}:${userRole}:${teamId}` : `${userId}:${userRole}`;
    // Note: Cache key structure may need adjustment in cache utility
    const cachedStats = await getCachedDashboardStats(userId, userRole);
    if (cachedStats && !teamId) {
      // Only use cache if no teamId filter (team-specific stats shouldn't be cached globally)
      return NextResponse.json(
        createSuccessResponse(cachedStats, requestId, undefined, true)
      );
    }

    // Get user-specific dashboard stats based on role
    let stats: any = {};

    switch (userRole) {
      case UserRole.DIRECTOR:
        stats = await getDirectorStats(userId, teamId);
        break;
      case UserRole.PROJECT_MANAGER:
        stats = await getProjectManagerStats(userId, teamId);
        break;
      case UserRole.TEAM_MANAGER:
        stats = await getTeamManagerStats(userId, teamId);
        break;
      case UserRole.TEAM_MEMBER:
        stats = await getTeamMemberStats(userId);
        break;
      case UserRole.ACCOUNTANT:
        stats = await getAccountantStats(userId);
        break;
      case UserRole.CLIENT:
        stats = await getClientStats(userId);
        break;
      default:
        stats = await getDefaultStats(userId);
    }

    // Try to get cached global overview (only if no teamId filter)
    let globalOverview: any = {};
    if (!teamId) {
      const cachedGlobal = await getCachedGlobalOverview();
      if (cachedGlobal) {
        globalOverview = cachedGlobal;
      } else {
        globalOverview = await getGlobalOverviewCounts();
        await cacheGlobalOverview(globalOverview);
      }
    }

    const mergedStats = {
      ...stats,
      overview: {
        ...(stats?.overview ?? {}),
        ...(teamId ? {} : globalOverview), // Only include global overview if no teamId filter
      },
    };

    // Cache stats in Redis (only if no teamId filter to avoid cache pollution)
    if (!teamId) {
      await cacheDashboardStats(userId, userRole, mergedStats);

      // Also cache stats in database (fail silently if caching fails)
      try {
        await userService.updateStats(userId, mergedStats);
      } catch (error) {
        logger.error("[Mobile DashboardStats] Failed to cache stats in DB:", error);
        // Continue with response even if caching fails
      }
    }

    return NextResponse.json(
      createSuccessResponse(mergedStats, requestId)
    );
  } catch (error) {
    logger.error("[Mobile API] Dashboard stats error:", error);
    return NextResponse.json(
      createErrorResponse(
        "Internal server error",
        500,
        "INTERNAL_ERROR",
        requestId
      ),
      { status: 500 }
    );
  }
}

// Reuse helper functions from web endpoint
// Director Dashboard Stats
async function getDirectorStats(userId: string, teamId?: string) {
  const [
    totalProjects,
    activeProjects,
    totalClients,
    totalRevenue,
    pendingInvoices,
    teamPerformance,
    recentActivity,
  ] = await Promise.all([
    teamId
      ? getTeamProjects(userId, teamId)
      : projectService.findAll(),
    teamId
      ? getTeamProjects(userId, teamId).then((projects) =>
          projects.filter((p) => p.status === "active")
        )
      : projectService
          .findAll()
          .then((projects) => projects.filter((p) => p.status === "active")),
    teamId
      ? getTeamClients(teamId)
      : clientService.findAll(),
    invoiceService
      .findAll()
      .then((invoices) =>
        invoices
          .filter((i) => i.status === "PAID")
          .reduce((sum, invoice) => sum + Number(invoice.amount), 0)
      ),
    invoiceService
      .findAll()
      .then((invoices) =>
        invoices.filter((i) => i.status === "SENT" || i.status === "DRAFT")
      ),
    getTeamPerformance(),
    getRecentActivity(),
  ]);

  // Calculate postponed and cancelled shoots
  let postponedShootsCount = 0;
  let cancelledShootsCount = 0;

  if (teamId) {
    // For team-specific stats, calculate from team clients
    const teamClients = await getTeamClients(teamId);
    const clientIds = teamClients.map((c) => c.id);
    if (clientIds.length > 0) {
      const shoots = await prisma.shoot.findMany({
        where: {
          clientId: { in: clientIds },
        },
        select: { status: true },
      });
      postponedShootsCount = shoots.filter((s) => s.status === "POSTPONED").length;
      cancelledShootsCount = shoots.filter((s) => s.status === "CANCELLED").length;
    }
  } else {
    // For organization-wide stats, use existing logic
    const allClients = await clientService.findAll();
    postponedShootsCount = allClients.reduce(
      (sum, client) => sum + (client.postponedShootsCount || 0),
      0
    );
    cancelledShootsCount = allClients.reduce(
      (sum, client) => sum + (client.cancelledShootsCount || 0),
      0
    );
  }

  return {
    overview: {
      totalProjects: Array.isArray(totalProjects) ? totalProjects.length : totalProjects,
      activeProjects: Array.isArray(activeProjects) ? activeProjects.length : activeProjects,
      totalClients: Array.isArray(totalClients) ? totalClients.length : totalClients,
      totalRevenue,
      pendingInvoices: Array.isArray(pendingInvoices) ? pendingInvoices.length : pendingInvoices,
      postponedShootsCount,
      cancelledShootsCount,
    },
    teamPerformance,
    recentActivity,
    charts: {
      revenueByMonth: await getRevenueByMonth(),
      projectStatus: await getProjectStatusDistribution(),
      clientSatisfaction: await getClientSatisfaction(),
    },
  };
}

// Project Manager Dashboard Stats
async function getProjectManagerStats(userId: string, teamId?: string) {
  const [myProjects, myTasks, overdueTasks, upcomingDeadlines, teamTasks] =
    await Promise.all([
      projectService.findAll(),
      taskService.findAll(undefined, undefined),
      taskService
        .findAll(userId)
        .then((tasks) =>
          tasks.filter(
            (t) =>
              t.dueDate &&
              new Date(t.dueDate) < new Date() &&
              t.status !== "COMPLETED"
          )
        ),
      getUpcomingDeadlines(userId),
      getTeamTasks(userId, teamId),
    ]);

  return {
    overview: {
      myProjects: myProjects.length,
      myTasks: myTasks.length,
      overdueTasks: overdueTasks.length,
      upcomingDeadlines: upcomingDeadlines.length,
    },
    myProjects: myProjects.slice(0, 5),
    myTasks: myTasks.slice(0, 10),
    teamTasks: teamTasks.slice(0, 10),
    charts: {
      taskStatus: await getTaskStatusDistribution(userId),
      projectProgress: await getProjectProgress(),
    },
  };
}

// Team Manager Dashboard Stats
async function getTeamManagerStats(userId: string, teamId?: string) {
  // If teamId is provided, use it; otherwise, get user's team
  let targetTeamId = teamId;
  if (!targetTeamId) {
    const membership = await prisma.teamMembership.findFirst({
      where: {
        userId,
        role: "manager",
      },
      select: { teamId: true },
    });
    targetTeamId = membership?.teamId;
  }

  if (!targetTeamId) {
    // No team found for this manager
    return {
      overview: {
        teamMembers: 0,
        teamProjects: 0,
        teamTasks: 0,
        teamClients: 0,
      },
      teamMembers: [],
      teamProjects: [],
      teamTasks: [],
      teamPerformance: {},
      charts: {
        teamWorkload: [],
        teamProductivity: [],
      },
    };
  }

  const [teamMembers, teamProjects, teamTasks, teamClients, teamPerformance] =
    await Promise.all([
      getTeamMembers(userId, targetTeamId),
      getTeamProjects(userId, targetTeamId),
      getTeamTasks(userId, targetTeamId),
      getTeamClients(targetTeamId),
      getTeamPerformance(),
    ]);

  return {
    overview: {
      teamMembers: teamMembers.length,
      teamProjects: teamProjects.length,
      teamTasks: teamTasks.length,
      teamClients: teamClients.length, // Added as recommended
    },
    teamMembers,
    teamProjects: teamProjects.slice(0, 5),
    teamTasks: teamTasks.slice(0, 10),
    teamPerformance,
    charts: {
      teamWorkload: await getTeamWorkload(userId, targetTeamId),
      teamProductivity: await getTeamProductivity(userId, targetTeamId),
    },
  };
}

// Team Member Dashboard Stats
async function getTeamMemberStats(userId: string) {
  const [myTasks, completedTasks, upcomingDeadlines, recentComments] =
    await Promise.all([
      taskService.findAll(userId),
      taskService
        .findAll(userId)
        .then((tasks) => tasks.filter((t) => t.status === "COMPLETED")),
      getUpcomingDeadlines(userId),
      getRecentComments(userId),
    ]);

  return {
    overview: {
      myTasks: myTasks.length,
      completedTasks: completedTasks.length,
      upcomingDeadlines: upcomingDeadlines.length,
    },
    myTasks: myTasks.slice(0, 10),
    upcomingDeadlines,
    recentComments,
    charts: {
      taskProgress: await getTaskProgress(userId),
      productivity: await getProductivity(userId),
    },
  };
}

// Accountant Dashboard Stats
async function getAccountantStats(userId: string) {
  const [
    totalInvoices,
    paidInvoices,
    overdueInvoices,
    totalRevenue,
    monthlyRevenue,
  ] = await Promise.all([
    invoiceService.findAll(),
    invoiceService
      .findAll()
      .then((invoices) => invoices.filter((i) => i.status === "PAID")),
    invoiceService
      .findAll()
      .then((invoices) => invoices.filter((i) => i.status === "OVERDUE")),
    invoiceService
      .findAll()
      .then((invoices) =>
        invoices
          .filter((i) => i.status === "PAID")
          .reduce((sum, invoice) => sum + Number(invoice.amount), 0)
      ),
    getMonthlyRevenue(),
  ]);

  return {
    overview: {
      totalInvoices: totalInvoices.length,
      paidInvoices: paidInvoices.length,
      overdueInvoices: overdueInvoices.length,
      totalRevenue,
    },
    recentInvoices: totalInvoices.slice(0, 10),
    charts: {
      revenueByMonth: await getRevenueByMonth(),
      invoiceStatus: await getInvoiceStatusDistribution(),
      paymentTrends: await getPaymentTrends(),
    },
  };
}

// Client Dashboard Stats
async function getClientStats(userId: string) {
  const [myProjects, projectProgress, recentDeliverables] = await Promise.all([
    getClientProjects(userId),
    getProjectProgress(),
    getRecentDeliverables(userId),
  ]);

  return {
    overview: {
      myProjects: myProjects.length,
      activeProjects: myProjects.filter((p) => p.status === "active").length,
    },
    myProjects: myProjects.slice(0, 5),
    projectProgress,
    recentDeliverables,
    charts: {
      projectTimeline: await getProjectTimeline(userId),
      deliverableStatus: await getDeliverableStatus(userId),
    },
  };
}

// Default Dashboard Stats
async function getDefaultStats(userId: string) {
  return {
    overview: {
      welcome: "Welcome to Wynza Digital Marketing!",
    },
    message:
      "Your dashboard is being set up. Please contact your administrator.",
  };
}

async function getGlobalOverviewCounts() {
  const [totalClients, totalTeams, teamMembers] = await Promise.all([
    prisma.client.count({
      where: { isActive: true },
    }),
    prisma.team.count({
      where: { isActive: true },
    }),
    prisma.user.count({
      where: {
        isActive: true,
        role: {
          not: UserRole.CLIENT,
        },
      },
    }),
  ]);

  return {
    totalClients,
    totalTeams,
    teamMembers,
  };
}

// Helper functions for data aggregation
async function getTeamPerformance() {
  return {
    averageTaskCompletion: 85,
    onTimeDelivery: 92,
    teamSatisfaction: 4.2,
  };
}

async function getRecentActivity() {
  return [];
}

async function getRevenueByMonth() {
  return [];
}

async function getProjectStatusDistribution() {
  return [];
}

async function getClientSatisfaction() {
  return [];
}

async function getUpcomingDeadlines(userId: string) {
  return [];
}

async function getTeamClients(teamId: string) {
  // Get clients for the specified team
  const clients = await prisma.client.findMany({
    where: {
      teamId,
      isActive: true,
      isClosed: false, // Exclude closed clients
    },
    select: {
      id: true,
      name: true,
      email: true,
      company: true,
    },
  });

  return clients;
}

async function getTeamTasks(userId: string, teamId?: string) {
  // Get tasks for team members in the specified team
  let targetTeamId = teamId;
  if (!targetTeamId) {
    // Get user's team
    const membership = await prisma.teamMembership.findFirst({
      where: { userId },
      select: { teamId: true },
    });
    targetTeamId = membership?.teamId;
  }

  if (!targetTeamId) {
    return [];
  }

  // Get team member user IDs
  const memberships = await prisma.teamMembership.findMany({
    where: {
      teamId: targetTeamId,
      user: {
        isActive: true,
      },
    },
    select: { userId: true },
  });

  const teamMemberIds = memberships.map((m) => m.userId);

  if (teamMemberIds.length === 0) {
    return [];
  }

  // Get tasks assigned to team members
  const tasks = await prisma.task.findMany({
    where: {
      assigneeId: {
        in: teamMemberIds,
      },
    },
    include: {
      assignee: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      creator: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      project: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return tasks.map((task) => ({
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    assigneeId: task.assigneeId,
    projectId: task.projectId,
    dueDate: task.dueDate,
    assignee: task.assignee,
    creator: task.creator,
    project: task.project,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  }));
}

async function getTaskStatusDistribution(userId: string) {
  return [];
}

async function getProjectProgress() {
  return [];
}

async function getTeamMembers(userId: string, teamId?: string) {
  // Get team members for the specified team
  let targetTeamId = teamId;
  if (!targetTeamId) {
    // Get user's team
    const membership = await prisma.teamMembership.findFirst({
      where: { userId },
      select: { teamId: true },
    });
    targetTeamId = membership?.teamId;
  }

  if (!targetTeamId) {
    return [];
  }

  const memberships = await prisma.teamMembership.findMany({
    where: {
      teamId: targetTeamId,
      user: {
        isActive: true,
      },
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          avatar: true,
          position: true,
          role: true,
          isActive: true,
        },
      },
    },
  });

  return memberships.map((membership) => ({
    id: membership.user.id,
    name: membership.user.name || membership.user.email,
    email: membership.user.email,
    avatar: membership.user.avatar,
    position: membership.user.position,
    role: membership.role,
    teamId: targetTeamId,
    isActive: membership.user.isActive,
  }));
}

async function getTeamProjects(userId: string, teamId?: string) {
  // Get projects for clients in the specified team
  let targetTeamId = teamId;
  if (!targetTeamId) {
    // Get user's team
    const membership = await prisma.teamMembership.findFirst({
      where: { userId },
      select: { teamId: true },
    });
    targetTeamId = membership?.teamId;
  }

  if (!targetTeamId) {
    return [];
  }

  // Get clients for this team
  const clients = await prisma.client.findMany({
    where: {
      teamId: targetTeamId,
      isActive: true,
    },
    select: { id: true },
  });

  const clientIds = clients.map((c) => c.id);

  if (clientIds.length === 0) {
    return [];
  }

  // Get projects for these clients
  const projects = await prisma.project.findMany({
    where: {
      clientId: {
        in: clientIds,
      },
    },
    include: {
      client: {
        select: {
          id: true,
          name: true,
        },
      },
      tasks: {
        select: {
          id: true,
          status: true,
        },
      },
    },
  });

  return projects.map((project) => ({
    id: project.id,
    name: project.name,
    description: project.description,
    status: project.status,
    progress: project.progress,
    clientId: project.clientId,
    client: project.client,
    taskCount: project.tasks.length,
    completedTaskCount: project.tasks.filter((t) => t.status === "COMPLETED").length,
  }));
}

async function getTeamWorkload(userId: string, teamId?: string) {
  // Implementation for team workload chart data
  // Can be enhanced with actual workload calculations
  return [];
}

async function getTeamProductivity(userId: string, teamId?: string) {
  // Implementation for team productivity chart data
  // Can be enhanced with actual productivity calculations
  return [];
}

async function getRecentComments(userId: string) {
  return [];
}

async function getTaskProgress(userId: string) {
  return [];
}

async function getProductivity(userId: string) {
  return [];
}

async function getMonthlyRevenue() {
  return [];
}

async function getInvoiceStatusDistribution() {
  return [];
}

async function getPaymentTrends() {
  return [];
}

interface ClientProjectSummary {
  id?: string;
  name?: string;
  status: string;
}

async function getClientProjects(
  userId: string
): Promise<ClientProjectSummary[]> {
  return [];
}

async function getRecentDeliverables(userId: string) {
  return [];
}

async function getProjectTimeline(userId: string) {
  return [];
}

async function getDeliverableStatus(userId: string) {
  return [];
}

