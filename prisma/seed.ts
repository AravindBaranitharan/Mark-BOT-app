import { PrismaClient, Prisma, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { getTeamTypeDefinition } from "../src/lib/constants/team-types";

const prisma = new PrismaClient();

const TEAM_SEED_DATA = [
  {
    id: "team-core",
    name: "Core Team",
    teamTypeId: "core-team",
    showInSidebar: false,
  },
  {
    id: "team-sentinals",
    name: "Sentinals",
    teamTypeId: "content-creation",
    showInSidebar: true,
  },
  {
    id: "team-alpha",
    name: "Alpha",
    teamTypeId: "content-creation",
    showInSidebar: true,
  },
  {
    id: "team-delegates",
    name: "Delegates",
    teamTypeId: "content-creation",
    showInSidebar: true,
  },
  {
    id: "team-operations",
    name: "Operations",
    teamTypeId: "operations",
    showInSidebar: false,
  },
  {
    id: "team-rnd",
    name: "R&D",
    teamTypeId: "rnd",
    showInSidebar: false,
  },
  {
    id: "team-mastermind",
    name: "Mastermind",
    teamTypeId: "mastermind",
    showInSidebar: false,
  },
  {
    id: "team-business-development",
    name: "Business Development",
    teamTypeId: "business-development",
    showInSidebar: false,
  },
  {
    id: "team-designing",
    name: "Designing",
    teamTypeId: "designing",
    showInSidebar: false,
  },
  {
    id: "team-admin",
    name: "Admin",
    teamTypeId: "admin",
    showInSidebar: false,
  },
  {
    id: "team-finance",
    name: "Finance",
    teamTypeId: "finance",
    showInSidebar: false,
  },
  {
    id: "team-social-media-marketing",
    name: "Social Media Marketing",
    teamTypeId: "social-media-marketing",
    showInSidebar: false,
  },
  {
    id: "team-videography",
    name: "Videography",
    teamTypeId: "videography",
    showInSidebar: false,
  },
];

async function main() {
  console.log("🌱 Starting database seeding...");

  // Create users
  const hashedPassword = await bcrypt.hash("password123", 12);

  const admin = await prisma.user.upsert({
    where: { email: "admin@goaterp.com" },
    update: {},
    create: {
      email: "admin@goaterp.com",
      name: "Admin User",
      password: hashedPassword,
      role: UserRole.DIRECTOR,
      isActive: true,
    },
  });

  const manager = await prisma.user.upsert({
    where: { email: "manager@goaterp.com" },
    update: {},
    create: {
      email: "manager@goaterp.com",
      name: "Project Manager",
      password: hashedPassword,
      role: UserRole.PROJECT_MANAGER,
      isActive: true,
    },
  });

  const member = await prisma.user.upsert({
    where: { email: "member@goaterp.com" },
    update: {},
    create: {
      email: "member@goaterp.com",
      name: "Team Member",
      password: hashedPassword,
      role: UserRole.TEAM_MEMBER,
      isActive: true,
    },
  });

  // Create teams
  const teamRecords = await Promise.all(
    TEAM_SEED_DATA.map(async ({ id, name, teamTypeId }) => {
      const teamTypeDefinition = getTeamTypeDefinition(teamTypeId);
      const descriptionWithType = `[TYPE:${teamTypeDefinition.id}]`;

      const createPayload: Prisma.TeamUncheckedCreateInput = {
        id,
        name,
        description: descriptionWithType,
        isActive: true,
        color: teamTypeDefinition.color,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const updatePayload: Prisma.TeamUncheckedUpdateInput = {
        name: { set: name },
        description: { set: descriptionWithType },
        isActive: { set: true },
        color: { set: teamTypeDefinition.color },
        updatedAt: { set: new Date() },
      };

      return prisma.team.upsert({
        where: { id },
        update: updatePayload,
        create: createPayload,
      });
    })
  );

  const sidebarTeamIds = TEAM_SEED_DATA.filter(
    (team) => team.showInSidebar
  ).map((team) => `'${team.id}'`);
  if (sidebarTeamIds.length > 0) {
    await prisma.$executeRawUnsafe(
      `UPDATE "teams" SET "showInSidebar" = true WHERE "id" IN (${sidebarTeamIds.join(
        ", "
      )})`
    );
  }

  const primaryTeam =
    teamRecords.find((team) => team.id === "team-sentinals") ?? teamRecords[0];

  // Create team memberships
  await prisma.teamMembership.upsert({
    where: { userId_teamId: { userId: admin.id, teamId: primaryTeam.id } },
    update: {},
    create: {
      userId: admin.id,
      teamId: primaryTeam.id,
      role: "manager",
    },
  });

  await prisma.teamMembership.upsert({
    where: { userId_teamId: { userId: manager.id, teamId: primaryTeam.id } },
    update: {},
    create: {
      userId: manager.id,
      teamId: primaryTeam.id,
      role: "manager",
    },
  });

  await prisma.teamMembership.upsert({
    where: { userId_teamId: { userId: member.id, teamId: primaryTeam.id } },
    update: {},
    create: {
      userId: member.id,
      teamId: primaryTeam.id,
      role: "member",
    },
  });

  // Create sample notifications
  await prisma.notification.createMany({
    data: [
      {
        title: "New Task Assigned",
        message: "You have been assigned a new task: Script Writing",
        type: "TASK_ASSIGNED",
        userId: member.id,
      },
      {
        title: "Project Update",
        message: "Product Launch Video project has been updated",
        type: "COMMENT_ADDED",
        userId: manager.id,
      },
    ],
  });

  console.log("✅ Database seeding completed!");
  console.log(
    `👤 Created users: ${admin.name}, ${manager.name}, ${member.name}`
  );
  console.log(
    `🏢 Ensured ${teamRecords.length} teams: ${teamRecords
      .map((team) => team.name)
      .join(", ")}`
  );
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
