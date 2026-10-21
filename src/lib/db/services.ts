import { prisma } from "./index";
import { logger } from "@/lib/logger";
import { inTeamWhere } from "@/lib/clients/team-scope";
import { UserRole, TaskStatus, InvoiceStatus } from "@prisma/client";
import {
  DEFAULT_TEAM_TYPE_ID,
  TEAM_TYPE_CONFIG,
  getTeamTypeDefinition,
} from "@/lib/constants/team-types";
import { invalidateNotificationsCache } from "@/lib/cache/notifications";

type ClientReelCounts = {
  stashed: number;
  posted: number;
};

async function getClientReelCounts(
  clientIds: string[],
): Promise<Map<string, ClientReelCounts>> {
  const countsMap = new Map<string, ClientReelCounts>();

  if (clientIds.length === 0) {
    return countsMap;
  }

  const grouped = await prisma.reel.groupBy({
    by: ["clientId", "videoStatus"],
    where: {
      clientId: {
        in: clientIds,
      },
      videoStatus: {
        not: null,
      },
    },
    _count: {
      _all: true,
    },
  });

  grouped.forEach((group) => {
    if (!group.clientId) return;
    const status = (group.videoStatus || "").toLowerCase();
    const existing = countsMap.get(group.clientId) || { stashed: 0, posted: 0 };

    if (status === "stashed") {
      existing.stashed += group._count._all;
    } else if (status === "posted") {
      existing.posted += group._count._all;
    }

    countsMap.set(group.clientId, existing);
  });

  return countsMap;
}

// User Services
export const userService = {
  async findByEmail(email: string) {
    return await prisma.user.findUnique({
      where: { email },
      include: {
        teamMemberships: {
          include: { team: true },
        },
        dashboardStats: true,
      },
    });
  },

  async findById(id: string) {
    return await prisma.user.findUnique({
      where: { id },
      include: {
        teamMemberships: {
          include: { team: true },
        },
        dashboardStats: true,
      },
    });
  },

  async create(data: {
    email: string;
    name: string;
    password: string;
    role: UserRole;
  }) {
    return await prisma.user.create({
      data,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        avatar: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  },

  async updateStats(userId: string, stats: any) {
    // Verify user exists before upserting stats
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!user) {
      console.warn(
        `[DashboardStats] User ${userId} not found, skipping stats update`,
      );
      return null;
    }

    try {
      return await prisma.dashboardStats.upsert({
        where: { userId },
        update: { stats },
        create: { userId, stats },
      });
    } catch (error: any) {
      // Handle foreign key constraint violations gracefully
      if (error.code === "P2003") {
        logger.error(
          `[DashboardStats] Foreign key constraint violation for userId: ${userId}`,
          error,
        );
        return null;
      }
      throw error;
    }
  },
};

// Team Services
export const teamService = {
  async findAll() {
    const teams = await prisma.team.findMany({
      where: { isActive: true },
      include: {
        members: {
          include: { user: true },
        },
        clients: true,
        extraClients: { include: { client: true } },
      },
      orderBy: {
        displayOrder: "asc",
      },
    });

    // A team's clients are those it holds as the primary team and those it was added to
    return this.transformTeams(
      teams.map((t) => ({ ...t, clients: [...t.clients, ...t.extraClients.map((e) => e.client)] })),
    );
  },

  async findAllForUser(userId: string, userRole: UserRole) {
    // For Directors and Project Managers, return all teams
    if (
      userRole === UserRole.DIRECTOR ||
      userRole === UserRole.PROJECT_MANAGER
    ) {
      return this.findAll();
    }

    // For Team Managers and Team Members, return all teams (read-only access)
    if (
      userRole === UserRole.TEAM_MANAGER ||
      userRole === UserRole.TEAM_MEMBER
    ) {
      return this.findAll();
    }

    // For other roles, return empty array
    return [];
  },

  transformTeams(teams: any[]) {
    return teams.map((team) => {
      const typeMatch = team.description?.match(/\[TYPE:(.+?)\]/);
      const rawTeamTypeId = typeMatch ? typeMatch[1] : DEFAULT_TEAM_TYPE_ID;
      const teamTypeDefinition = getTeamTypeDefinition(rawTeamTypeId);
      const cleanDescription = team.description
        ?.replace(/\s*\[TYPE:.+?\]/, "")
        .trim();

      // Transform members to flatten the user data
      // Filter out deactivated users
      const transformedMembers = team.members
        .filter((membership) => membership.user.isActive !== false)
        .map((membership) => ({
          id: membership.user.id,
          name: membership.user.name || membership.user.email,
          email: membership.user.email,
          avatar: membership.user.avatar,
          position: membership.user.position,
          role: membership.role as "manager" | "member",
          title: membership.title ?? null,
          teamId: team.id,
          isActive: membership.user.isActive,
        }));

      return {
        id: team.id,
        name: team.name,
        description: cleanDescription || "",
        teamTypeId: teamTypeDefinition.id,
        teamType: {
          id: teamTypeDefinition.id,
          name: teamTypeDefinition.name,
          color: teamTypeDefinition.color,
          icon: teamTypeDefinition.icon,
        },
        isActive: team.isActive,
        showInSidebar: team.showInSidebar,
        displayOrder: team.displayOrder ?? 0,
        color: team.color || teamTypeDefinition.color,
        createdAt: team.createdAt.toISOString(),
        updatedAt: team.updatedAt.toISOString(),
        members: transformedMembers,
        clients: team.clients?.length || 0,
        projects: 0,
      };
    });
  },

  async findById(id: string) {
    const team = await prisma.team.findUnique({
      where: { id },
      include: {
        members: {
          include: { user: true },
        },
        clients: {
          include: { projects: true },
        },
        extraClients: { include: { client: { include: { projects: true } } } },
      },
    });

    if (!team) return null;
    team.clients = [...team.clients, ...team.extraClients.map((e) => e.client)];

    // Parse team type from description and add teamType field
    const typeMatch = team.description?.match(/\[TYPE:(.+?)\]/);
    const rawTeamTypeId = typeMatch ? typeMatch[1] : DEFAULT_TEAM_TYPE_ID;
    const teamTypeDefinition = getTeamTypeDefinition(rawTeamTypeId);
    const cleanDescription = team.description
      ?.replace(/\s*\[TYPE:.+?\]/, "")
      .trim();

    // Transform members to flatten the user data
    // Filter out deactivated users
    const transformedMembers = team.members
      .filter((membership) => membership.user.isActive !== false)
      .map((membership) => ({
        id: membership.user.id,
        name: membership.user.name || membership.user.email,
        email: membership.user.email,
        avatar: membership.user.avatar,
        position: membership.user.position,
        role: membership.role as "manager" | "member",
        title: membership.title ?? null,
        teamId: team.id,
        isActive: membership.user.isActive,
      }));

    // Transform clients to include only necessary fields
    // Filter out closed clients from team inventory
    const transformedClients = team.clients
      ?.filter((client) => !client.isClosed) // Exclude closed clients
      .map((client) => ({
        id: client.id,
        name: client.name,
        email: client.email,
        company: client.company,
        inventoryVideos: client.inventoryVideos ?? 0,
      }));

    return {
      id: team.id,
      name: team.name,
      description: cleanDescription || "",
      teamTypeId: teamTypeDefinition.id,
      teamType: {
        id: teamTypeDefinition.id,
        name: teamTypeDefinition.name,
        color: teamTypeDefinition.color,
        icon: teamTypeDefinition.icon,
      },
      isActive: team.isActive,
      showInSidebar: team.showInSidebar,
      color: team.color || teamTypeDefinition.color,
      createdAt: team.createdAt.toISOString(),
      updatedAt: team.updatedAt.toISOString(),
      members: transformedMembers,
      clients: transformedClients || [],
      projects:
        team.clients?.reduce(
          (sum, client) => sum + (client.projects?.length || 0),
          0,
        ) || 0,
    };
  },

  async create(data: {
    name: string;
    description?: string;
    teamTypeId?: string;
    showInSidebar?: boolean;
  }) {
    const resolvedTeamTypeId = data.teamTypeId || DEFAULT_TEAM_TYPE_ID;
    const teamTypeDefinition = getTeamTypeDefinition(resolvedTeamTypeId);
    const baseDescription = (data.description || "").trim();
    const descriptionWithType = `${
      baseDescription ? `${baseDescription} ` : ""
    }[TYPE:${teamTypeDefinition.id}]`;

    // Get the maximum displayOrder to add new team at the end
    const maxOrderResult = await prisma.team.aggregate({
      _max: {
        displayOrder: true,
      },
    });
    const maxOrder = maxOrderResult._max.displayOrder ?? -1;
    const newDisplayOrder = maxOrder + 1;

    // For now, we'll store teamTypeId in the description field until we add proper schema
    const teamData = {
      name: data.name,
      description: descriptionWithType.trim(),
      isActive: true,
      showInSidebar: data.showInSidebar ?? false,
      displayOrder: newDisplayOrder,
      color: teamTypeDefinition.color,
    };

    return await prisma.team.create({
      data: teamData,
      include: {
        members: {
          include: { user: true },
        },
      },
    });
  },

  async reorder(teamIds: string[]) {
    // Update displayOrder for all teams based on the provided order
    // teamIds[0] gets displayOrder = 0, teamIds[1] gets displayOrder = 1, etc.
    const updatePromises = teamIds.map((teamId, index) =>
      prisma.team.update({
        where: { id: teamId },
        data: { displayOrder: index },
      }),
    );

    await Promise.all(updatePromises);
    return true;
  },

  async addMember(
    teamId: string,
    userId: string,
    role: string,
    title?: string | null,
  ) {
    return await prisma.teamMembership.create({
      data: { teamId, userId, role, title: title || null },
      include: { user: true },
    });
  },

  async removeMember(teamId: string, userId: string) {
    const membership = await prisma.teamMembership.findFirst({
      where: { teamId, userId },
      include: { user: true, team: true },
    });

    if (!membership) {
      return null;
    }

    await prisma.teamMembership.delete({
      where: { id: membership.id },
    });

    return membership;
  },

  async updateMemberRole(teamId: string, userId: string, newRole: string) {
    const membership = await prisma.teamMembership.findFirst({
      where: { teamId, userId },
      include: { user: true, team: true },
    });

    if (!membership) {
      return null;
    }

    const updatedMembership = await prisma.teamMembership.update({
      where: { id: membership.id },
      data: { role: newRole },
      include: { user: true, team: true },
    });

    return updatedMembership;
  },

  async reassignMember(
    currentTeamId: string,
    userId: string,
    targetTeamId: string,
  ) {
    const existingMembership = await prisma.teamMembership.findFirst({
      where: { teamId: currentTeamId, userId },
      include: { user: true, team: true },
    });

    if (!existingMembership) {
      return null;
    }

    const role = existingMembership.role;
    const title = existingMembership.title;

    await prisma.teamMembership.deleteMany({
      where: { userId },
    });

    const newMembership = await prisma.teamMembership.create({
      data: {
        userId,
        teamId: targetTeamId,
        role,
        title,
      },
      include: { user: true, team: true },
    });

    return newMembership;
  },

  async delete(teamId: string) {
    // Check if team has clients
    const clientCount = await prisma.client.count({
      where: { teamId, isActive: true },
    });

    if (clientCount > 0) {
      throw new Error(
        `Cannot delete team with ${clientCount} active client${
          clientCount > 1 ? "s" : ""
        }. Please reassign or remove clients first.`,
      );
    }

    // This will cascade delete team memberships due to onDelete: Cascade in schema
    return await prisma.team.delete({
      where: { id: teamId },
    });
  },

  async update(
    teamId: string,
    data: {
      name: string;
      description?: string;
      teamTypeId: string;
      showInSidebar?: boolean;
    },
  ) {
    // Embed teamTypeId in description like in create method
    const resolvedTeamTypeId = data.teamTypeId || DEFAULT_TEAM_TYPE_ID;
    const teamTypeDefinition = getTeamTypeDefinition(resolvedTeamTypeId);
    const baseDescription = (data.description || "").trim();
    const descriptionWithType = `${
      baseDescription ? `${baseDescription} ` : ""
    }[TYPE:${teamTypeDefinition.id}]`;

    const updatePayload: any = {
      name: data.name,
      description: descriptionWithType.trim(),
      updatedAt: new Date(),
      color: teamTypeDefinition.color,
    };

    if (data.showInSidebar !== undefined) {
      updatePayload.showInSidebar = data.showInSidebar;
    }

    return await prisma.team.update({
      where: { id: teamId },
      data: updatePayload,
    });
  },
};

function buildClientListWhere(
  teamId?: string,
  includeInactive: boolean = false,
  search?: string,
  isActiveFilter?: boolean,
) {
  const trimmedSearch = search?.trim();
  return {
    // An explicit status filter (active/inactive) always wins over the
    // role-based includeInactive default.
    ...(isActiveFilter !== undefined
      ? { isActive: isActiveFilter }
      : includeInactive
        ? {}
        : { isActive: true }),
    // A client belongs to a team as its primary team or as one of its further teams
    ...(teamId && { AND: [inTeamWhere(teamId)] }),
    ...(trimmedSearch && {
      OR: [
        { name: { contains: trimmedSearch, mode: "insensitive" as const } },
        { email: { contains: trimmedSearch, mode: "insensitive" as const } },
        { company: { contains: trimmedSearch, mode: "insensitive" as const } },
      ],
    }),
  };
}

// Client Services
export const clientService = {
  /**
   * Scheduled-shoot count across ALL clients matching the same filters as
   * findAllForList (not just the current page) — used for the "Total Shoots"
   * stat, which must stay accurate once the list is paginated.
   */
  async countScheduledShootsForList(
    teamId?: string,
    includeInactive: boolean = false,
    search?: string,
    isActiveFilter?: boolean,
  ) {
    return prisma.shoot.count({
      where: {
        status: "scheduled",
        client: buildClientListWhere(teamId, includeInactive, search, isActiveFilter),
      },
    });
  },

  /**
   * Total count matching the same filters as findAllForList, for pagination metadata.
   */
  async countForList(
    teamId?: string,
    includeInactive: boolean = false,
    search?: string,
    isActiveFilter?: boolean,
  ) {
    return prisma.client.count({
      where: buildClientListWhere(teamId, includeInactive, search, isActiveFilter),
    });
  },

  /**
   * Lightweight list for dashboard and GET /api/clients: minimal fields, no projects/pipelines.
   * Pass `take`/`skip` to page results; omit them for the full (unpaginated) list.
   */
  async findAllForList(
    teamId?: string,
    includeInactive: boolean = false,
    options?: { search?: string; take?: number; skip?: number; isActiveFilter?: boolean },
  ) {
    const clients = await prisma.client.findMany({
      where: buildClientListWhere(
        teamId,
        includeInactive,
        options?.search,
        options?.isActiveFilter,
      ),
      select: {
        id: true,
        name: true,
        email: true,
        company: true,
        phone: true,
        teamId: true,
        isActive: true,
        isClosed: true,
        monthlyVideoTarget: true,
        team: true,
        shoots: {
          select: { status: true },
        },
      },
      orderBy: { name: "asc" },
      ...(options?.take !== undefined && { take: options.take }),
      ...(options?.skip !== undefined && { skip: options.skip }),
    });

    const clientIds = clients.map((c) => c.id);
    const countsMap = await getClientReelCounts(clientIds);

    return clients.map((client) => {
      const counts = countsMap.get(client.id) || { stashed: 0, posted: 0 };
      const postponedCount =
        client.shoots?.filter((s) => s.status === "postponed").length || 0;
      const cancelledCount =
        client.shoots?.filter((s) => s.status === "cancelled").length || 0;
      const scheduledShootsCount =
        client.shoots?.filter((s) => s.status === "scheduled").length || 0;

      return {
        ...client,
        shoots: client.shoots?.length || 0,
        scheduledShoots: scheduledShootsCount,
        inventoryVideos: counts.stashed,
        stashedReelsCount: counts.stashed,
        postedReelsCount: counts.posted,
        postponedShootsCount: postponedCount,
        cancelledShootsCount: cancelledCount,
      };
    });
  },

  async findAll(teamId?: string, includeInactive: boolean = false) {
    const clients = await prisma.client.findMany({
      where: {
        ...(includeInactive ? {} : { isActive: true }), // Include inactive only if requested
        ...(teamId && inTeamWhere(teamId)),
      },
      include: {
        team: true,
        projects: {
          include: { tasks: true },
        },
        pipelines: true,
        shoots: {
          select: {
            id: true,
            status: true,
          },
        },
      },
    });

    const clientIds = clients.map((client) => client.id);
    const countsMap = await getClientReelCounts(clientIds);

    return clients.map((client) => {
      const counts = countsMap.get(client.id) || { stashed: 0, posted: 0 };

      // Calculate postponed and cancelled counts
      const postponedCount =
        client.shoots?.filter((shoot) => shoot.status === "postponed").length ||
        0;
      const cancelledCount =
        client.shoots?.filter((shoot) => shoot.status === "cancelled").length ||
        0;

      // Calculate scheduled shoots count
      const scheduledShootsCount =
        client.shoots?.filter((shoot) => shoot.status === "scheduled").length ||
        0;

      return {
        ...client,
        shoots: client.shoots?.length || 0, // Convert shoots array to count
        scheduledShoots: scheduledShootsCount, // Add scheduled shoots count
        inventoryVideos: counts.stashed,
        stashedReelsCount: counts.stashed,
        postedReelsCount: counts.posted,
        postponedShootsCount: postponedCount,
        cancelledShootsCount: cancelledCount,
      };
    });
  },

  async findById(id: string) {
    const client = await prisma.client.findUnique({
      where: { id },
      include: {
        team: true,
        projects: {
          include: {
            tasks: {
              include: { assignee: true, creator: true },
            },
            assets: true,
          },
        },
        pipelines: {
          include: { items: true },
        },
        shoots: {
          select: {
            id: true,
            status: true,
          },
        },
      },
    });

    if (!client) {
      return null;
    }

    const countsMap = await getClientReelCounts([client.id]);
    const counts = countsMap.get(client.id) || { stashed: 0, posted: 0 };

    // Calculate postponed and cancelled counts
    const postponedCount =
      client.shoots?.filter((shoot) => shoot.status === "postponed").length ||
      0;
    const cancelledCount =
      client.shoots?.filter((shoot) => shoot.status === "cancelled").length ||
      0;

    return {
      ...client,
      // Note: shoots array is kept as-is for findById since client details page needs full array
      inventoryVideos: counts.stashed,
      stashedReelsCount: counts.stashed,
      postedReelsCount: counts.posted,
      postponedShootsCount: postponedCount,
      cancelledShootsCount: cancelledCount,
    };
  },

  async create(data: {
    name: string;
    email: string;
    company?: string | null;
    phone?: string | null;
    address?: string | null;
    niche?: string;
    teamId?: string | null;
    pointsOfContact?: any;
    invoiceFormat?: string;
    startDate?: string;
    billingCycle?: string | null;
    monthlyVideoTarget?: number;
  }) {
    return await prisma.client.create({
      data: {
        name: data.name,
        email: data.email,
        company: data.company,
        phone: data.phone,
        address: data.address,
        niche: data.niche,
        teamId: data.teamId,
        pointsOfContact: data.pointsOfContact,
        invoiceFormat: data.invoiceFormat,
        startDate: data.startDate ? new Date(data.startDate) : null,
        billingCycle: data.billingCycle ?? null,
        ...(data.monthlyVideoTarget !== undefined && {
          monthlyVideoTarget: data.monthlyVideoTarget,
        }),
      },
      include: { team: true },
    });
  },
};

// Project Services
export const projectService = {
  /** Single aggregation for dashboard: total and active counts (no full table scan). */
  async getCountsForDashboard(): Promise<{ total: number; active: number }> {
    const groups = await prisma.project.groupBy({
      by: ["status"],
      _count: { _all: true },
    });
    let total = 0;
    let active = 0;
    for (const g of groups) {
      total += g._count._all;
      if (g.status === "active") active = g._count._all;
    }
    return { total, active };
  },

  async findAll(clientId?: string) {
    return await prisma.project.findMany({
      where: {
        ...(clientId && { clientId }),
      },
      include: {
        client: true,
        tasks: {
          include: { assignee: true, creator: true },
        },
        assets: true,
        calendarEvents: true,
      },
    });
  },

  async findById(id: string) {
    return await prisma.project.findUnique({
      where: { id },
      include: {
        client: {
          include: { team: true },
        },
        tasks: {
          include: { assignee: true, creator: true, comments: true },
        },
        assets: {
          include: { fileUploads: true, approvals: true },
        },
        calendarEvents: true,
      },
    });
  },

  async create(data: {
    name: string;
    description?: string;
    startDate?: Date;
    endDate?: Date;
    clientId: string;
  }) {
    return await prisma.project.create({
      data,
      include: {
        client: true,
      },
    });
  },
};

// Task Services
export const taskService = {
  async findAll(
    assigneeId?: string,
    projectId?: string,
    // BACK-04: `take` alone with no `skip`/count meant rows beyond the cap
    // silently never appeared. Callers that need to know the true total
    // (e.g. GET /api/tasks) should also call taskService.count() with the
    // same filters.
    options?: { take?: number; skip?: number },
  ) {
    const take = Math.min(options?.take ?? 500, 1000);
    const skip = Math.max(options?.skip ?? 0, 0);
    return await prisma.task.findMany({
      where: {
        ...(assigneeId && { assigneeId }),
        ...(projectId && { projectId }),
      },
      take,
      skip,
      include: {
        assignee: true,
        creator: true,
        project: {
          include: { client: true },
        },
        comments: {
          include: { user: true },
        },
        approvals: true,
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async count(assigneeId?: string, projectId?: string) {
    return await prisma.task.count({
      where: {
        ...(assigneeId && { assigneeId }),
        ...(projectId && { projectId }),
      },
    });
  },

  async findById(id: string) {
    return await prisma.task.findUnique({
      where: { id },
      include: {
        assignee: true,
        creator: true,
        project: {
          include: { client: true },
        },
        comments: {
          include: { user: true },
        },
        approvals: true,
        pipelineItem: true,
      },
    });
  },

  async create(data: {
    title: string;
    description?: string;
    priority?: string;
    dueDate?: Date;
    projectId: string;
    assigneeId?: string;
    creatorId: string;
  }) {
    return await prisma.task.create({
      data,
      include: {
        assignee: true,
        creator: true,
        project: true,
      },
    });
  },

  async updateStatus(id: string, status: TaskStatus) {
    return await prisma.task.update({
      where: { id },
      data: { status },
      include: {
        assignee: true,
        creator: true,
        project: true,
      },
    });
  },
};

// Pipeline Services
export const pipelineService = {
  async findByClient(clientId: string) {
    return await prisma.pipeline.findMany({
      where: { clientId },
      include: {
        items: {
          include: { tasks: true },
        },
      },
    });
  },

  async create(data: { name: string; stages: string[]; clientId: string }) {
    return await prisma.pipeline.create({
      data,
      include: {
        client: true,
      },
    });
  },
};

// Asset Services
export const assetService = {
  async findByProject(projectId: string) {
    return await prisma.asset.findMany({
      where: { projectId },
      include: {
        fileUploads: true,
        approvals: true,
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async create(data: {
    name: string;
    description?: string;
    s3Key?: string;
    filePath: string;
    fileSize: number;
    mimeType: string;
    projectId: string;
    uploadedById: string;
  }) {
    return await prisma.asset.create({
      data: {
        name: data.name,
        description: data.description,
        s3Key: data.s3Key ?? data.filePath,
        filePath: data.filePath,
        fileSize: data.fileSize,
        mimeType: data.mimeType,
        projectId: data.projectId,
        uploadedById: data.uploadedById,
      },
      include: {
        project: true,
      },
    });
  },

  async updateStatus(id: string, status: string) {
    return await prisma.asset.update({
      where: { id },
      data: { status },
    });
  },
};

// Invoice Services
export const invoiceService = {
  /** Single aggregation for dashboard: counts by status and total revenue. */
  async getCountsForDashboard(): Promise<{
    total: number;
    paid: number;
    sentOrDraft: number;
    overdue: number;
    totalRevenue: number;
  }> {
    const [groups, paidSum] = await Promise.all([
      prisma.invoice.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.invoice.aggregate({
        where: { status: "PAID" },
        _sum: { amount: true },
      }),
    ]);
    let total = 0;
    let paid = 0;
    let sentOrDraft = 0;
    let overdue = 0;
    for (const g of groups) {
      const c = g._count._all;
      total += c;
      if (g.status === "PAID") paid = c;
      else if (g.status === "SENT" || g.status === "DRAFT") sentOrDraft += c;
      else if (g.status === "OVERDUE") overdue = c;
    }
    const totalRevenue = Number(paidSum._sum.amount ?? 0);
    return {
      total,
      paid,
      sentOrDraft,
      overdue,
      totalRevenue,
    };
  },

  /** Recent invoices for dashboard (e.g. Accountant) without loading all. */
  async findRecent(limit: number = 10) {
    return await prisma.invoice.findMany({
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        client: true,
        creator: true,
      },
    });
  },

  async findAll(clientId?: string) {
    return await prisma.invoice.findMany({
      where: {
        ...(clientId && { clientId }),
      },
      include: {
        client: true,
        creator: true,
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async findById(id: string) {
    return await prisma.invoice.findUnique({
      where: { id },
      include: {
        client: true,
        creator: true,
      },
    });
  },

  async create(data: {
    number: string;
    amount: number;
    dueDate: Date;
    clientId: string;
    creatorId: string;
  }) {
    return await prisma.invoice.create({
      data,
      include: {
        client: true,
        creator: true,
      },
    });
  },

  async updateStatus(id: string, status: InvoiceStatus) {
    return await prisma.invoice.update({
      where: { id },
      data: { status },
    });
  },
};

// Shoot Services
export const shootService = {
  async findByClient(clientId: string) {
    return await prisma.shoot.findMany({
      where: { clientId },
      include: {
        client: true,
        projects: {
          include: { tasks: true },
        },
        assets: true,
        videos: true,
      },
      orderBy: { date: "desc" },
    });
  },

  async findById(id: string) {
    return await prisma.shoot.findUnique({
      where: { id },
      include: {
        client: true,
        projects: {
          include: {
            tasks: {
              include: { assignee: true, creator: true },
            },
          },
        },
        assets: {
          include: { approvals: true },
        },
        videos: true,
      },
    });
  },

  async create(data: {
    date: Date;
    title: string;
    location?: string;
    type: string;
    clientId: string;
    notes?: string;
  }) {
    return await prisma.shoot.create({
      data,
      include: {
        client: true,
      },
    });
  },

  async updateStatus(id: string, status: string) {
    return await prisma.shoot.update({
      where: { id },
      data: { status },
    });
  },
};

// Video Services
export const videoService = {
  async findByShoot(shootId: string) {
    return await prisma.video.findMany({
      where: { shootId },
      orderBy: { createdAt: "desc" },
    });
  },

  async create(data: {
    title: string;
    description?: string;
    shootId?: string;
    duration?: string;
  }) {
    return await prisma.video.create({
      data,
    });
  },

  async updateStatus(id: string, status: string) {
    return await prisma.video.update({
      where: { id },
      data: { status },
    });
  },
};

// Notification Services – create invalidates Redis cache when used
export const notificationService = {
  async findByUser(userId: string) {
    return await prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  },

  async create(data: {
    title: string;
    message: string;
    type: string;
    userId: string;
  }) {
    const notification = await prisma.notification.create({
      data: {
        title: data.title,
        message: data.message,
        type: data.type as any, // NotificationType enum
        userId: data.userId,
      },
    });
    await invalidateNotificationsCache(data.userId);
    return notification;
  },

  async markAsRead(id: string) {
    return await prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
  },

  async markAllAsRead(userId: string) {
    return await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
  },
};

// Staff Services
export const staffService = {
  async findAll(
    {
      teamId,
      position,
    }: {
      teamId?: string;
      position?: string;
    } = {},
    options?: { take?: number; skip?: number },
  ) {
    const take = Math.min(options?.take ?? 500, 1000);
    const skip = Math.max(options?.skip ?? 0, 0);
    const where = {
      // Client portal logins are User rows too (role CLIENT) but they are
      // clients, not staff, and have their own /clients page
      role: { not: UserRole.CLIENT },
      ...(position && {
        position: {
          equals: position,
          mode: "insensitive" as const,
        },
      }),
      ...(teamId && {
        teamMemberships: {
          some: {
            teamId,
          },
        },
      }),
    };
    const [users, total] = await Promise.all([
      prisma.user.findMany({
        take,
        skip,
        // Don't filter by isActive - show all users including deactivated ones
        include: {
          teamMemberships: {
            include: { team: true },
          },
        },
        orderBy: [
          { isActive: "desc" }, // Active users first
          { createdAt: "desc" }, // Then by creation date
        ],
        where,
      }),
      prisma.user.count({ where }),
    ]);

    const mapped = users.map((user) => {
      const teamNames = user.teamMemberships
        .map((membership) => membership.team?.name || null)
        .filter((name): name is string => Boolean(name));

      return {
        id: user.id,
        name: user.name || user.email,
        email: user.email,
        role: user.role,
        position: user.position,
        avatar: user.avatar,
        phone: user.phone,
        hireDate: user.hireDate?.toISOString(),
        salary: user.salary,
        skills: user.skills || [],
        isActive: user.isActive,
        password: user.password ? "***" : undefined, // Indicate if account exists
        requirePasswordChange: user.requirePasswordChange,
        lastDate: user.lastDate?.toISOString(),
        terminationType: user.terminationType as
          | "FIRED"
          | "RESIGNED"
          | undefined,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
        team: teamNames[0] ?? null,
        teamId: user.teamMemberships[0]?.teamId || null,
        teams: teamNames,
      };
    });

    return { data: mapped, total };
  },

  async findById(id: string) {
    const user = await prisma.user.findUnique({
      where: { id },
      include: {
        teamMemberships: {
          include: { team: true },
        },
      },
    });

    if (!user) return null;

    return {
      id: user.id,
      name: user.name || user.email,
      email: user.email,
      role: user.role,
      position: user.position,
      avatar: user.avatar,
      phone: user.phone,
      hireDate: user.hireDate?.toISOString(),
      salary: user.salary,
      skills: user.skills || [],
      isActive: user.isActive,
      password: user.password ? "***" : undefined,
      lastDate: user.lastDate?.toISOString(),
      terminationType: user.terminationType as "FIRED" | "RESIGNED" | undefined,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      team: user.teamMemberships[0]?.team?.name || null,
      teamId: user.teamMemberships[0]?.teamId || null,
      teams: user.teamMemberships
        .map((membership) => membership.team?.name || null)
        .filter((name): name is string => Boolean(name)),
    };
  },

  async create(data: {
    name: string;
    email: string;
    role: string;
    position?: string;
    phone?: string;
    hireDate?: Date;
    salary?: string;
    skills?: string[];
    teamId?: string;
  }) {
    // Create the user first (without password - account will be created separately)
    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        role: data.role as any, // Type assertion for UserRole enum
        position: data.position,
        phone: data.phone,
        hireDate: data.hireDate,
        salary: data.salary,
        skills: data.skills || [],
        // Password is NOT set here - it will be created via "Create Account" button
        isActive: true,
      },
    });

    // If a team is specified, create the team membership
    if (data.teamId) {
      await prisma.teamMembership.create({
        data: {
          userId: user.id,
          teamId: data.teamId,
          role: "member", // Default role
        },
      });
    }

    return this.findById(user.id);
  },

  async update(
    id: string,
    data: {
      name?: string;
      email?: string;
      role?: string;
      position?: string;
      phone?: string;
      hireDate?: Date;
      salary?: string;
      skills?: string[];
      teamId?: string;
    },
  ) {
    // Update the user
    const user = await prisma.user.update({
      where: { id },
      data: {
        ...(data.name && { name: data.name }),
        ...(data.email && { email: data.email }),
        ...(data.role && { role: data.role as any }),
        ...(data.position !== undefined && { position: data.position }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.hireDate && { hireDate: data.hireDate }),
        ...(data.salary !== undefined && { salary: data.salary }),
        ...(data.skills && { skills: data.skills }),
      },
    });

    // Handle team membership update if teamId is provided
    if (data.teamId !== undefined) {
      // Remove existing team memberships
      await prisma.teamMembership.deleteMany({
        where: { userId: id },
      });

      // Add new team membership if teamId is provided and not null
      if (data.teamId) {
        await prisma.teamMembership.create({
          data: {
            userId: id,
            teamId: data.teamId,
            role: "member",
          },
        });
      }
    }

    return this.findById(id);
  },

  /**
   * Work this person authored (invoices, uploads, comments, scripts, ...). The database refuses
   * to delete someone these rows still point to, and deleting them would wipe other people's
   * records, so such a person can only be deactivated.
   */
  async findBlockingRecords(id: string) {
    const [invoices, assets, comments, contentComments, scripts, tasks, deadlines, approvals] =
      await Promise.all([
        prisma.invoice.count({ where: { creatorId: id } }),
        prisma.asset.count({ where: { uploadedById: id } }),
        prisma.comment.count({ where: { userId: id } }),
        prisma.contentComment.count({ where: { authorId: id } }),
        prisma.script.count({ where: { createdById: id } }),
        prisma.task.count({ where: { creatorId: id } }),
        prisma.deadline.count({ where: { createdById: id } }),
        prisma.approval.count({ where: { userId: id } }),
      ]);
    return [
      ["invoices", invoices],
      ["uploaded files", assets],
      ["comments", comments + contentComments],
      ["scripts", scripts],
      ["tasks", tasks],
      ["deadlines", deadlines],
      ["approvals", approvals],
    ]
      .filter(([, n]) => (n as number) > 0)
      .map(([label, n]) => `${n} ${label}`);
  },

  async delete(id: string) {
    const blocking = await this.findBlockingRecords(id);
    if (blocking.length > 0) {
      throw new StaffInUseError(blocking);
    }

    // Their own notifications go with them; team memberships too (explicit, though cascade covers it)
    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { userId: id } }),
      prisma.teamMembership.deleteMany({ where: { userId: id } }),
      prisma.user.delete({ where: { id } }),
    ]);
  },
};

/** Thrown when a staff member can't be deleted because records they created still exist. */
export class StaffInUseError extends Error {
  constructor(public readonly records: string[]) {
    super(`This staff member created ${records.join(", ")}`);
    this.name = "StaffInUseError";
  }
}
