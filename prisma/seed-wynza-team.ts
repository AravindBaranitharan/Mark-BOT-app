/**
 * Seeds the teams, staff and client names from the ERP SRD, names only.
 *
 * - Teams: Content, Video Editing, Social Media, Project Management.
 * - Staff: created with a placeholder email and no password; everything else is left empty
 *   to be filled in later. A person who already exists (matched by name, in the org) is
 *   reused and only gets the team membership: their role is never changed.
 * - Clients: the 9 clients from the SRD client list, with only the name set.
 *
 * Safe to run more than once: nothing is duplicated and existing rows are not overwritten.
 * Seeds run without a signed-in user, so organizationId is set explicitly (see seed-org.ts).
 */
import { PrismaClient, UserRole } from "@prisma/client";
import { resolveSeedOrgId } from "./seed-org";

const prisma = new PrismaClient();

// `type` is the team type id (src/lib/constants/team-types.ts). The app stores it inside the
// description as "[TYPE:<id>]". The Social Media team uses social-media-marketing because only
// teams of that type may assign posting dates (posting-records/assign-date).
const TEAMS = [
  { name: "Content Team", type: "content-creation", color: "#3B82F6", description: "Topics, scripts and content planning" },
  { name: "Video Editing Team", type: "content-creation", color: "#8B5CF6", description: "Editing and post-production" },
  { name: "Social Media Team", type: "social-media-marketing", color: "#EF4444", description: "Posting videos live and managing the channels" },
  { name: "Project Management Team", type: "content-creation", color: "#10B981", description: "Client coordination, shoots and tracking" },
] as const;

const withType = (description: string, type: string) => `${description} [TYPE:${type}]`;

type Member = {
  name: string;
  team: (typeof TEAMS)[number]["name"];
  /** Access level inside the team. */
  teamRole: "manager" | "member";
  /** Job title inside the team; read by src/lib/work-roles to decide the person's work queue. */
  title: string;
  /** Only used when the person is created; an existing person keeps their role. */
  role: UserRole;
};

const MEMBERS: Member[] = [
  { name: "Tharukesh", team: "Video Editing Team", teamRole: "manager", title: "Video Editing Head", role: UserRole.TEAM_MANAGER },
  { name: "Abhishek", team: "Video Editing Team", teamRole: "member", title: "Video Editor", role: UserRole.TEAM_MEMBER },
  { name: "Stephan", team: "Video Editing Team", teamRole: "member", title: "Video Editor", role: UserRole.TEAM_MEMBER },
  { name: "Dravid", team: "Content Team", teamRole: "manager", title: "Content Head", role: UserRole.TEAM_MANAGER },
  { name: "Jeniffer", team: "Social Media Team", teamRole: "member", title: "Social Media Manager", role: UserRole.TEAM_MEMBER },
  { name: "Prasanna", team: "Project Management Team", teamRole: "manager", title: "Project Manager", role: UserRole.PROJECT_MANAGER },
  { name: "Meha", team: "Project Management Team", teamRole: "manager", title: "Project Manager", role: UserRole.PROJECT_MANAGER },
];

const CLIENT_NAMES = [
  "Aadithreya Varman",
  "Akbar",
  "Supriya",
  "Rajesh",
  "Sambath",
  "Bala",
  "Haveena",
  "Katheeja",
  "Sathya",
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/(^\.|\.$)/g, "");

async function main() {
  const organizationId = await resolveSeedOrgId(prisma);
  console.log(`Seeding into organization ${organizationId}`);

  // Teams
  const teamIds = new Map<string, string>();
  for (const t of TEAMS) {
    const existing = await prisma.team.findFirst({
      where: { organizationId, name: { equals: t.name, mode: "insensitive" } },
      select: { id: true, description: true },
    });
    if (existing) {
      teamIds.set(t.name, existing.id);
      // A team with no type (or the wrong one) shows up as a General team
      const currentType = existing.description?.match(/\[TYPE:(.+?)\]/)?.[1];
      if (currentType !== t.type) {
        // Keep any description someone has written; only the type tag is replaced
        const base = (existing.description ?? "").replace(/\s*\[TYPE:.+?\]/, "").trim();
        await prisma.team.update({
          where: { id: existing.id },
          data: { description: withType(base || t.description, t.type) },
        });
        console.log(`  team typed:   ${t.name} -> ${t.type}`);
      } else {
        console.log(`  team exists:  ${t.name}`);
      }
      continue;
    }
    const created = await prisma.team.create({
      data: {
        name: t.name,
        color: t.color,
        description: withType(t.description, t.type),
        organizationId,
        isActive: true,
        showInSidebar: true,
      },
      select: { id: true },
    });
    teamIds.set(t.name, created.id);
    console.log(`  team created: ${t.name}`);
  }

  // Staff + memberships
  for (const m of MEMBERS) {
    // Match the exact name (ignoring case), so "Meha" never picks up "Mehalingam"
    const matches = await prisma.user.findMany({
      where: { organizationId, name: { equals: m.name, mode: "insensitive" } },
      select: { id: true, name: true, role: true },
    });
    if (matches.length > 1) {
      console.log(`  SKIPPED ${m.name}: ${matches.length} existing users match, pick one by hand`);
      continue;
    }

    let userId: string;
    if (matches.length === 1) {
      userId = matches[0].id;
      console.log(`  user exists:  ${m.name} (role ${matches[0].role} kept)`);
    } else {
      // Emails are unique across all organizations: add the org id when the plain one is taken
      let email = `${slug(m.name)}@placeholder.goat`;
      if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
        email = `${slug(m.name)}.${organizationId}@placeholder.goat`;
      }
      const user = await prisma.user.create({
        data: {
          name: m.name,
          email,
          role: m.role,
          position: m.title,
          isActive: true,
          organizationId,
        },
        select: { id: true },
      });
      userId = user.id;
      console.log(`  user created: ${m.name} (${m.role})`);
    }

    const teamId = teamIds.get(m.team)!;
    await prisma.teamMembership.upsert({
      where: { userId_teamId: { userId, teamId } },
      // An existing membership keeps its role and title
      update: {},
      create: { userId, teamId, role: m.teamRole, title: m.title },
    });
  }

  // Clients (names only)
  for (const name of CLIENT_NAMES) {
    const existing = await prisma.client.findFirst({
      where: { organizationId, name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (existing) {
      console.log(`  client exists:  ${name}`);
      continue;
    }
    // email is required by the schema; left blank until it is known
    await prisma.client.create({ data: { name, email: "", organizationId } });
    console.log(`  client created: ${name}`);
  }

  console.log("Done.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
