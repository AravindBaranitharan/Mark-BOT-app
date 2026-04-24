import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { apiError } from "@/lib/api-error";
import {
  userService,
  taskService,
  projectService,
  clientService,
  invoiceService,
} from "@/lib/db/services";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import {
  getCachedDashboardStats,
  cacheDashboardStats,
  getCachedGlobalOverview,
  cacheGlobalOverview,
} from "@/lib/cache/dashboard-stats";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userId = session.user.id;
    const userRole = session.user.role as UserRole;

    // Try to get cached stats first
    const cachedStats = await getCachedDashboardStats(userId, userRole);
    if (cachedStats) {
      return NextResponse.json({
        success: true,
        data: cachedStats,
        cached: true,
      });
    }

    // Get user-specific dashboard stats based on role
    let stats: any = {};

    switch (userRole) {
      case UserRole.DIRECTOR:
        stats = await getDirectorStats(userId);
        break;
      case UserRole.PROJECT_MANAGER:
        stats = await getProjectManagerStats(userId);
        break;
      case UserRole.TEAM_MANAGER:
        stats = await getTeamManagerStats(userId);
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

    // Try to get cached global overview
    let globalOverview = await getCachedGlobalOverview();
    if (!globalOverview) {
      globalOverview = await getGlobalOverviewCounts();
      await cacheGlobalOverview(globalOverview);
    }

    const mergedStats = {
      ...stats,
      overview: {
        ...(stats?.overview ?? {}),
        ...globalOverview,
      },
    };

    // Cache stats in Redis
    await cacheDashboardStats(userId, userRole, mergedStats);

    // Also cache stats in database (fail silently if caching fails)
    try {
      await userService.updateStats(userId, mergedStats);
    } catch (error) {
      logger.error("[DashboardStats] Failed to cache stats in DB:", error);
      // Continue with response even if caching fails
    }

    return NextResponse.json({
      success: true,
      data: mergedStats,
    });
  } catch (error) {
    logger.error("Dashboard stats error:", error);
    return apiError(500, "Internal server error");
  }
}

// Director Dashboard Stats – single queries + lightweight client list
async function getDirectorStats(userId: string) {
  const now = new Date();

  const [
    projectCounts,
    invoiceCounts,
    clientsList,
    teamPerformance,
    recentActivity,
    pendingApprovals,
    overdueTasks,
  ] = await Promise.all([
    projectService.getCountsForDashboard(),
    invoiceService.getCountsForDashboard(),
    clientService.findAllForList(undefined, true),
    getTeamPerformance(),
    getRecentActivity(),
    prisma.approval.count({ where: { status: "pending" } }),
    prisma.task.count({
      where: {
        dueDate: { lt: now },
        status: { notIn: ["COMPLETED", "CANCELLED"] },
      },
    }),
  ]);

  const postponedShootsCount = clientsList.reduce(
    (sum, c) => sum + (c.postponedShootsCount || 0),
    0,
  );
  const cancelledShootsCount = clientsList.reduce(
    (sum, c) => sum + (c.cancelledShootsCount || 0),
    0,
  );

  const [revenueByMonth, projectStatus, clientSatisfaction] =
    await Promise.all([
      getRevenueByMonth(),
      getProjectStatusDistribution(),
      getClientSatisfaction(),
    ]);

  return {
    overview: {
      totalProjects: projectCounts.total,
      activeProjects: projectCounts.active,
      totalClients: clientsList.length,
      totalRevenue: invoiceCounts.totalRevenue,
      pendingInvoices: invoiceCounts.sentOrDraft,
      postponedShootsCount,
      cancelledShootsCount,
      pendingApprovals,
      overdueTasks,
    },
    teamPerformance,
    recentActivity,
    charts: {
      revenueByMonth,
      projectStatus,
      clientSatisfaction,
    },
  };
}

// Project Manager Dashboard Stats
async function getProjectManagerStats(userId: string) {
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
              t.status !== "COMPLETED",
          ),
        ),
      getUpcomingDeadlines(userId),
      getTeamTasks(userId),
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
async function getTeamManagerStats(userId: string) {
  const [teamMembers, teamProjects, teamTasks, teamPerformance] =
    await Promise.all([
      getTeamMembers(userId),
      getTeamProjects(userId),
      getTeamTasks(userId),
      getTeamPerformance(),
    ]);

  return {
    overview: {
      teamMembers: teamMembers.length,
      teamProjects: teamProjects.length,
      teamTasks: teamTasks.length,
    },
    teamMembers,
    teamProjects: teamProjects.slice(0, 5),
    teamTasks: teamTasks.slice(0, 10),
    teamPerformance,
    charts: {
      teamWorkload: await getTeamWorkload(userId),
      teamProductivity: await getTeamProductivity(userId),
    },
  };
}

// Team Member Dashboard Stats – single task query, derive completed in app
async function getTeamMemberStats(userId: string) {
  const [myTasks, upcomingDeadlines, recentComments] = await Promise.all([
    taskService.findAll(userId),
    getUpcomingDeadlines(userId),
    getRecentComments(userId),
  ]);
  const completedTasks = myTasks.filter((t) => t.status === "COMPLETED");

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

// Accountant Dashboard Stats – single aggregation + recent only
async function getAccountantStats(userId: string) {
  const [invoiceCounts, recentInvoices] = await Promise.all([
    invoiceService.getCountsForDashboard(),
    invoiceService.findRecent(10),
  ]);

  const [revenueByMonth, invoiceStatus, paymentTrends] = await Promise.all([
    getRevenueByMonth(),
    getInvoiceStatusDistribution(),
    getPaymentTrends(),
  ]);

  return {
    overview: {
      totalInvoices: invoiceCounts.total,
      paidInvoices: invoiceCounts.paid,
      overdueInvoices: invoiceCounts.overdue,
      totalRevenue: invoiceCounts.totalRevenue,
    },
    recentInvoices,
    charts: {
      revenueByMonth,
      invoiceStatus,
      paymentTrends,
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

  const [projectTimeline, deliverableStatus] = await Promise.all([
    getProjectTimeline(userId),
    getDeliverableStatus(userId),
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
      projectTimeline,
      deliverableStatus,
    },
  };
}

// Default Dashboard Stats
async function getDefaultStats(userId: string) {
  return {
    overview: {
      welcome: "Welcome to Mark Bot Digital Marketing!",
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
  // Implementation for team performance metrics
  return {
    averageTaskCompletion: 85,
    onTimeDelivery: 92,
    teamSatisfaction: 4.2,
  };
}

async function getRecentActivity() {
  // Implementation for recent activity feed
  return [];
}

async function getRevenueByMonth() {
  // Implementation for revenue chart data
  return [];
}

async function getProjectStatusDistribution() {
  // Implementation for project status pie chart
  return [];
}

async function getClientSatisfaction() {
  // Implementation for client satisfaction metrics
  return [];
}

async function getUpcomingDeadlines(userId: string) {
  // Implementation for upcoming deadlines
  return [];
}

async function getTeamTasks(userId: string) {
  // Implementation for team tasks
  return [];
}

async function getTaskStatusDistribution(userId: string) {
  // Implementation for task status distribution
  return [];
}

async function getProjectProgress() {
  // Implementation for project progress
  return [];
}

async function getTeamMembers(userId: string) {
  // Implementation for team members
  return [];
}

async function getTeamProjects(userId: string) {
  // Implementation for team projects
  return [];
}

async function getTeamWorkload(userId: string) {
  // Implementation for team workload
  return [];
}

async function getTeamProductivity(userId: string) {
  // Implementation for team productivity
  return [];
}

async function getRecentComments(userId: string) {
  // Implementation for recent comments
  return [];
}

async function getTaskProgress(userId: string) {
  // Implementation for task progress
  return [];
}

async function getProductivity(userId: string) {
  // Implementation for productivity metrics
  return [];
}

async function getMonthlyRevenue() {
  // Implementation for monthly revenue
  return [];
}

async function getInvoiceStatusDistribution() {
  // Implementation for invoice status distribution
  return [];
}

async function getPaymentTrends() {
  // Implementation for payment trends
  return [];
}

interface ClientProjectSummary {
  id?: string;
  name?: string;
  status: string;
}

async function getClientProjects(
  userId: string,
): Promise<ClientProjectSummary[]> {
  // Implementation for client projects
  return [];
}

async function getRecentDeliverables(userId: string) {
  // Implementation for recent deliverables
  return [];
}

async function getProjectTimeline(userId: string) {
  // Implementation for project timeline
  return [];
}

async function getDeliverableStatus(userId: string) {
  // Implementation for deliverable status
  return [];
}
