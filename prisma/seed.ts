import {
  PrismaClient,
  Prisma,
  UserRole,
  AttendanceStatus,
  LeaveType,
  LeaveRequestStatus,
  InvoiceStatus,
  NotificationType,
  TaskStatus,
  PipelineStage,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { getTeamTypeDefinition } from "../src/lib/constants/team-types";

const prisma = new PrismaClient();

// ─── helpers ────────────────────────────────────────────────────────────────

function d(offset: number) {
  const dt = new Date("2026-04-17");
  dt.setDate(dt.getDate() + offset);
  return dt;
}

function dAt(offset: number, h: number, m = 0) {
  const dt = d(offset);
  dt.setHours(h, m, 0, 0);
  return dt;
}

// ─── team definitions ────────────────────────────────────────────────────────

const TEAM_SEED_DATA = [
  { id: "team-core",                    name: "Core Team",               teamTypeId: "core-team",               showInSidebar: false },
  { id: "team-sentinals",               name: "Sentinals",               teamTypeId: "content-creation",        showInSidebar: true  },
  { id: "team-alpha",                   name: "Alpha",                   teamTypeId: "content-creation",        showInSidebar: true  },
  { id: "team-delegates",               name: "Delegates",               teamTypeId: "content-creation",        showInSidebar: true  },
  { id: "team-operations",             name: "Operations",              teamTypeId: "operations",              showInSidebar: false },
  { id: "team-rnd",                     name: "R&D",                     teamTypeId: "rnd",                     showInSidebar: false },
  { id: "team-mastermind",              name: "Mastermind",              teamTypeId: "mastermind",              showInSidebar: false },
  { id: "team-business-development",   name: "Business Development",    teamTypeId: "business-development",    showInSidebar: false },
  { id: "team-designing",              name: "Designing",               teamTypeId: "designing",               showInSidebar: false },
  { id: "team-admin",                   name: "Admin",                   teamTypeId: "admin",                   showInSidebar: false },
  { id: "team-finance",                 name: "Finance",                 teamTypeId: "finance",                 showInSidebar: false },
  { id: "team-social-media-marketing", name: "Social Media Marketing",  teamTypeId: "social-media-marketing",  showInSidebar: false },
  { id: "team-videography",            name: "Videography",             teamTypeId: "videography",             showInSidebar: false },
];

// ─── main ────────────────────────────────────────────────────────────────────

async function main() {
  console.log("🌱 Starting comprehensive database seeding...");

  const pw = await bcrypt.hash("bot@2026", 12);

  // ── 1. USERS ────────────────────────────────────────────────────────────────

  const director = await prisma.user.upsert({
    where: { email: "aravindbaranitharan@gmail.com" },
    update: {},
    create: {
      email: "aravindbaranitharan@gmail.com",
      name: "Aravind Baranitharan",
      password: pw,
      role: UserRole.DIRECTOR,
      phone: "+91 98765 43210",
      position: "Founder & Director",
      hireDate: new Date("2022-01-01"),
      salary: "150000",
      skills: ["Strategy", "Leadership", "Marketing", "Business Development"],
      isActive: true,
    },
  });

  const pm = await prisma.user.upsert({
    where: { email: "bot@thebotcompany.in" },
    update: {},
    create: {
      email: "bot@thebotcompany.in",
      name: "Bot Manager",
      password: pw,
      role: UserRole.PROJECT_MANAGER,
      phone: "+91 98765 11111",
      position: "Project Manager",
      hireDate: new Date("2022-03-15"),
      salary: "90000",
      skills: ["Project Management", "Client Relations", "Planning"],
      isActive: true,
    },
  });

  const teamMgr1 = await prisma.user.upsert({
    where: { email: "tharun@thebotcompany.in" },
    update: {},
    create: {
      email: "tharun@thebotcompany.in",
      name: "Tharun",
      password: pw,
      role: UserRole.TEAM_MANAGER,
      phone: "+91 99001 22222",
      position: "Team Manager – Sentinals",
      hireDate: new Date("2022-06-01"),
      salary: "70000",
      skills: ["Video Production", "Team Management", "Direction"],
      isActive: true,
    },
  });

  const teamMgr2 = await prisma.user.upsert({
    where: { email: "official@thebotcompany.in" },
    update: {},
    create: {
      email: "official@thebotcompany.in",
      name: "Official",
      password: pw,
      role: UserRole.TEAM_MANAGER,
      phone: "+91 99001 33333",
      position: "Team Manager – Alpha",
      hireDate: new Date("2022-08-10"),
      salary: "70000",
      skills: ["Content Strategy", "Scripting", "Team Leadership"],
      isActive: true,
    },
  });

  const member1 = await prisma.user.upsert({
    where: { email: "mohan@thebotcompany.in" },
    update: {},
    create: {
      email: "mohan@thebotcompany.in",
      name: "Mohan",
      password: pw,
      role: UserRole.TEAM_MEMBER,
      phone: "+91 88001 44444",
      position: "Videographer",
      hireDate: new Date("2023-01-10"),
      salary: "45000",
      skills: ["Videography", "Editing", "Lighting"],
      isActive: true,
    },
  });

  const member2 = await prisma.user.upsert({
    where: { email: "prabha@thebotcompany.in" },
    update: {},
    create: {
      email: "prabha@thebotcompany.in",
      name: "Prabha",
      password: pw,
      role: UserRole.TEAM_MEMBER,
      phone: "+91 88001 55555",
      position: "Script Writer",
      hireDate: new Date("2023-03-15"),
      salary: "42000",
      skills: ["Copywriting", "Scripting", "Research"],
      isActive: true,
    },
  });

  const member3 = await prisma.user.upsert({
    where: { email: "balaji@thebotcompany.in" },
    update: {},
    create: {
      email: "balaji@thebotcompany.in",
      name: "Balaji",
      password: pw,
      role: UserRole.TEAM_MEMBER,
      phone: "+91 88001 66666",
      position: "Video Editor",
      hireDate: new Date("2023-05-01"),
      salary: "48000",
      skills: ["Premiere Pro", "After Effects", "Color Grading"],
      isActive: true,
    },
  });

  const member4 = await prisma.user.upsert({
    where: { email: "mohan@thebotcompany.in" },
    update: {},
    create: {
      email: "mohan@thebotcompany.in",
      name: "Mohan",
      password: pw,
      role: UserRole.TEAM_MEMBER,
      phone: "+91 88001 77777",
      position: "Content Creator",
      hireDate: new Date("2023-07-20"),
      salary: "40000",
      skills: ["Content Creation", "Reels", "Storytelling"],
      isActive: true,
    },
  });

  const accountant = await prisma.user.upsert({
    where: { email: "madhan@thebotcompany.in" },
    update: {},
    create: {
      email: "madhan@thebotcompany.in",
      name: "Madhan",
      password: pw,
      role: UserRole.ACCOUNTANT,
      phone: "+91 77001 88888",
      position: "Accounts Manager",
      hireDate: new Date("2022-11-01"),
      salary: "60000",
      skills: ["Accounting", "Invoicing", "GST", "Tally"],
      isActive: true,
    },
  });

  const socialMgr = await prisma.user.upsert({
    where: { email: "prabha@thebotcompany.in" },
    update: {},
    create: {
      email: "prabha@thebotcompany.in",
      name: "Prabha",
      password: pw,
      role: UserRole.TEAM_MEMBER,
      phone: "+91 77001 99999",
      position: "Social Media Manager",
      hireDate: new Date("2023-02-14"),
      salary: "44000",
      skills: ["Instagram", "Meta Ads", "Content Scheduling", "Analytics"],
      isActive: true,
    },
  });

  const designer = await prisma.user.upsert({
    where: { email: "balaji@thebotcompany.in" },
    update: {},
    create: {
      email: "balaji@thebotcompany.in",
      name: "Balaji",
      password: pw,
      role: UserRole.TEAM_MEMBER,
      phone: "+91 77001 10101",
      position: "Graphic Designer",
      hireDate: new Date("2023-04-01"),
      salary: "46000",
      skills: ["Figma", "Photoshop", "Illustrator", "Motion Graphics"],
      isActive: true,
    },
  });

  console.log("✅ Users created");

  // ── 2. TEAMS ─────────────────────────────────────────────────────────────────

  const teamRecords = await Promise.all(
    TEAM_SEED_DATA.map(async ({ id, name, teamTypeId }) => {
      const def = getTeamTypeDefinition(teamTypeId);
      const desc = `[TYPE:${def.id}]`;
      return prisma.team.upsert({
        where: { id },
        update: { name: { set: name }, description: { set: desc }, color: { set: def.color }, updatedAt: { set: new Date() } },
        create: { id, name, description: desc, isActive: true, color: def.color, createdAt: new Date(), updatedAt: new Date() },
      });
    })
  );

  const sidebarIds = TEAM_SEED_DATA.filter((t) => t.showInSidebar).map((t) => `'${t.id}'`);
  if (sidebarIds.length) {
    await prisma.$executeRawUnsafe(`UPDATE "teams" SET "showInSidebar" = true WHERE "id" IN (${sidebarIds.join(",")})`);
  }
  await prisma.$executeRawUnsafe(`UPDATE "teams" SET "displayOrder" = CASE id WHEN 'team-sentinals' THEN 1 WHEN 'team-alpha' THEN 2 WHEN 'team-delegates' THEN 3 ELSE 99 END`);

  const sentinals = teamRecords.find((t) => t.id === "team-sentinals")!;
  const alpha     = teamRecords.find((t) => t.id === "team-alpha")!;
  const delegates = teamRecords.find((t) => t.id === "team-delegates")!;
  const smTeam    = teamRecords.find((t) => t.id === "team-social-media-marketing")!;
  const designTeam= teamRecords.find((t) => t.id === "team-designing")!;

  console.log("✅ Teams created");

  // ── 3. TEAM MEMBERSHIPS ──────────────────────────────────────────────────────

  const memberships: Array<{ userId: string; teamId: string; role: string }> = [
    { userId: director.id,  teamId: sentinals.id,   role: "manager" },
    { userId: pm.id,        teamId: sentinals.id,   role: "manager" },
    { userId: teamMgr1.id,  teamId: sentinals.id,   role: "manager" },
    { userId: member1.id,   teamId: sentinals.id,   role: "member"  },
    { userId: member2.id,   teamId: sentinals.id,   role: "member"  },
    { userId: teamMgr2.id,  teamId: alpha.id,        role: "manager" },
    { userId: member3.id,   teamId: alpha.id,        role: "member"  },
    { userId: member4.id,   teamId: alpha.id,        role: "member"  },
    { userId: socialMgr.id, teamId: smTeam.id,       role: "member"  },
    { userId: designer.id,  teamId: designTeam.id,   role: "member"  },
    { userId: accountant.id,teamId: teamRecords.find((t) => t.id === "team-finance")!.id, role: "member" },
  ];

  for (const m of memberships) {
    await prisma.teamMembership.upsert({
      where: { userId_teamId: { userId: m.userId, teamId: m.teamId } },
      update: {},
      create: m,
    });
  }
  console.log("✅ Team memberships created");

  // ── 4. CLIENTS ────────────────────────────────────────────────────────────────

  const clientData = [
    {
      id: "client-fitlife",
      name: "FitLife Studio",
      email: "contact@fitlifestudio.in",
      company: "FitLife Studio Pvt Ltd",
      phone: "+91 90001 11111",
      niche: "Fitness & Wellness",
      teamId: sentinals.id,
      pointsOfContact: [{ name: "Rahul Gupta", phone: "+91 90001 11112", designation: "Marketing Head" }],
      invoiceFormat: "1-month",
      billingCycle: "20th",
      startDate: new Date("2024-01-15"),
      requiresTopicsApproval: true,
      inventoryVideos: 12,
    },
    {
      id: "client-technova",
      name: "TechNova Solutions",
      email: "marketing@technova.io",
      company: "TechNova Solutions LLP",
      phone: "+91 90002 22222",
      niche: "Technology & SaaS",
      teamId: alpha.id,
      pointsOfContact: [{ name: "Neha Agarwal", phone: "+91 90002 22223", designation: "CMO" }],
      invoiceFormat: "1-month",
      billingCycle: "1st",
      startDate: new Date("2024-03-01"),
      requiresTopicsApproval: false,
      inventoryVideos: 8,
    },
    {
      id: "client-spicegarden",
      name: "Spice Garden Restaurant",
      email: "owner@spicegarden.com",
      company: "Spice Garden Foods",
      phone: "+91 90003 33333",
      niche: "Food & Beverage",
      teamId: delegates.id,
      pointsOfContact: [{ name: "Suresh Menon", phone: "+91 90003 33334", designation: "Owner" }],
      invoiceFormat: "1-month",
      billingCycle: "15th",
      startDate: new Date("2024-06-10"),
      requiresTopicsApproval: true,
      inventoryVideos: 5,
    },
    {
      id: "client-greenearth",
      name: "GreenEarth Foundation",
      email: "comms@greenearth.org",
      company: "GreenEarth Foundation",
      phone: "+91 90004 44444",
      niche: "NGO & Environment",
      teamId: sentinals.id,
      pointsOfContact: [{ name: "Asha Krishnan", phone: "+91 90004 44445", designation: "Communications Director" }],
      invoiceFormat: "3-months",
      billingCycle: "1st",
      startDate: new Date("2023-09-01"),
      requiresTopicsApproval: false,
      inventoryVideos: 20,
    },
    {
      id: "client-stylehub",
      name: "StyleHub Fashion",
      email: "digital@stylehub.in",
      company: "StyleHub Fashion House",
      phone: "+91 90005 55555",
      niche: "Fashion & Lifestyle",
      teamId: alpha.id,
      pointsOfContact: [{ name: "Preethi Nambiar", phone: "+91 90005 55556", designation: "Digital Manager" }],
      invoiceFormat: "1-month",
      billingCycle: "20th",
      startDate: new Date("2024-08-05"),
      requiresTopicsApproval: true,
      inventoryVideos: 7,
    },
  ];

  const clients: Record<string, { id: string; name: string }> = {};
  for (const c of clientData) {
    const { id, pointsOfContact, ...rest } = c;
    const created = await prisma.client.upsert({
      where: { id },
      update: {},
      create: { id, ...rest, pointsOfContact: pointsOfContact as Prisma.InputJsonValue, isActive: true, isClosed: false },
    });
    clients[id] = created;
  }
  console.log("✅ Clients created");

  // ── 5. SHOOTS ─────────────────────────────────────────────────────────────────

  const shootsData = [
    // FitLife Studio shoots
    { id: "shoot-fl-1", date: d(-30), title: "FitLife – March Batch 1", clientId: "client-fitlife", teamId: sentinals.id, location: "FitLife Studio, Koramangala", shootType: "indoor", duration: "full", status: "completed", contactPerson: "Rahul Gupta" },
    { id: "shoot-fl-2", date: d(-15), title: "FitLife – March Batch 2", clientId: "client-fitlife", teamId: sentinals.id, location: "Cubbon Park, Bangalore", shootType: "outdoor", duration: "half", timeSlot: "forenoon", status: "completed", contactPerson: "Rahul Gupta" },
    { id: "shoot-fl-3", date: d(3),   title: "FitLife – April Batch 1", clientId: "client-fitlife", teamId: sentinals.id, location: "FitLife Studio, Koramangala", shootType: "indoor", duration: "full", status: "scheduled", contactPerson: "Rahul Gupta" },
    { id: "shoot-fl-4", date: d(18),  title: "FitLife – April Batch 2", clientId: "client-fitlife", teamId: sentinals.id, location: "Lal Bagh, Bangalore",   shootType: "outdoor", duration: "full", status: "scheduled", contactPerson: "Rahul Gupta" },
    // TechNova shoots
    { id: "shoot-tn-1", date: d(-20), title: "TechNova – Product Demo Series", clientId: "client-technova", teamId: alpha.id, location: "TechNova HQ, Whitefield", shootType: "indoor", duration: "full", status: "completed", contactPerson: "Neha Agarwal" },
    { id: "shoot-tn-2", date: d(-5),  title: "TechNova – Founder Interview", clientId: "client-technova", teamId: alpha.id, location: "TechNova HQ, Whitefield", shootType: "indoor", duration: "half", timeSlot: "afternoon", status: "completed", contactPerson: "Neha Agarwal" },
    { id: "shoot-tn-3", date: d(7),   title: "TechNova – Office Culture Reel", clientId: "client-technova", teamId: alpha.id, location: "TechNova HQ, Whitefield", shootType: "indoor", duration: "full", status: "scheduled", contactPerson: "Neha Agarwal" },
    // Spice Garden shoots
    { id: "shoot-sg-1", date: d(-12), title: "Spice Garden – Kitchen Stories", clientId: "client-spicegarden", teamId: delegates.id, location: "Spice Garden, Indiranagar", shootType: "indoor", duration: "full", status: "completed", contactPerson: "Suresh Menon" },
    { id: "shoot-sg-2", date: d(10),  title: "Spice Garden – New Menu Launch", clientId: "client-spicegarden", teamId: delegates.id, location: "Spice Garden, Indiranagar", shootType: "indoor", duration: "half", timeSlot: "forenoon", status: "scheduled", contactPerson: "Suresh Menon" },
    // GreenEarth shoots
    { id: "shoot-ge-1", date: d(-25), title: "GreenEarth – Tree Plantation Drive", clientId: "client-greenearth", teamId: sentinals.id, location: "Bannerghatta National Park", shootType: "outdoor", duration: "full", status: "completed", contactPerson: "Asha Krishnan" },
    { id: "shoot-ge-2", date: d(14),  title: "GreenEarth – Awareness Campaign", clientId: "client-greenearth", teamId: sentinals.id, location: "Cubbon Park, Bangalore",   shootType: "outdoor", duration: "full", status: "scheduled", contactPerson: "Asha Krishnan" },
    // StyleHub shoots
    { id: "shoot-sh-1", date: d(-8),  title: "StyleHub – Summer Collection", clientId: "client-stylehub", teamId: alpha.id, location: "StyleHub Studio, MG Road", shootType: "indoor", duration: "full", status: "completed", contactPerson: "Preethi Nambiar" },
    { id: "shoot-sh-2", date: d(-2),  title: "StyleHub – Behind the Scenes", clientId: "client-stylehub", teamId: alpha.id, location: "UB City, Bangalore",     shootType: "outdoor", duration: "half", timeSlot: "afternoon", status: "completed", contactPerson: "Preethi Nambiar" },
    { id: "shoot-sh-3", date: d(21),  title: "StyleHub – Monsoon Drop Teaser", clientId: "client-stylehub", teamId: alpha.id, location: "StyleHub Studio, MG Road", shootType: "indoor", duration: "full", status: "scheduled", contactPerson: "Preethi Nambiar" },
  ];

  for (const s of shootsData) {
    const { id, ...rest } = s;
    await prisma.shoot.upsert({
      where: { id },
      update: {},
      create: { id, ...rest, notes: "Prepared. Equipment list confirmed." },
    });
  }
  console.log("✅ Shoots created");

  // ── 6. TOPICS (per shoot) ──────────────────────────────────────────────────

  const topicsData = [
    { id: "topic-fl-1", name: "5 Morning Stretches for Beginners", shootId: "shoot-fl-1" },
    { id: "topic-fl-2", name: "How to Stay Consistent at the Gym", shootId: "shoot-fl-1" },
    { id: "topic-fl-3", name: "Outdoor HIIT Workout Routine",       shootId: "shoot-fl-2" },
    { id: "topic-tn-1", name: "Product Walk-through: TechNova CRM", shootId: "shoot-tn-1" },
    { id: "topic-tn-2", name: "Why 500+ Companies Choose TechNova", shootId: "shoot-tn-1" },
    { id: "topic-tn-3", name: "Founder's Story: Building TechNova", shootId: "shoot-tn-2" },
    { id: "topic-sg-1", name: "Our Secret Masala Chai Recipe",      shootId: "shoot-sg-1" },
    { id: "topic-sg-2", name: "From Farm to Fork – Our Spices",     shootId: "shoot-sg-1" },
    { id: "topic-ge-1", name: "We Planted 1000 Trees Last Month",   shootId: "shoot-ge-1" },
    { id: "topic-sh-1", name: "Styling Tips for Summer 2026",       shootId: "shoot-sh-1" },
    { id: "topic-sh-2", name: "Top 5 Outfits Under ₹2000",         shootId: "shoot-sh-1" },
  ];

  for (const t of topicsData) {
    await prisma.topic.upsert({
      where: { shootId_name: { shootId: t.shootId, name: t.name } },
      update: {},
      create: t,
    });
  }
  console.log("✅ Topics created");

  // ── 7. REELS ───────────────────────────────────────────────────────────────

  const reelsData = [
    { id: "reel-fl-1", clientId: "client-fitlife",     shootId: "shoot-fl-1", topicId: "topic-fl-1", writersName: "Ananya Singh", videoEditor: "Vivek Sharma", videoStatus: "Posted",    postedDate: d(-24), postedBy: "Sneha Patel", qc: "Arjun Kumar", deliveredDate: d(-26), displayOrder: 1 },
    { id: "reel-fl-2", clientId: "client-fitlife",     shootId: "shoot-fl-1", topicId: "topic-fl-2", writersName: "Ananya Singh", videoEditor: "Vivek Sharma", videoStatus: "Posted",    postedDate: d(-22), postedBy: "Sneha Patel", qc: "Arjun Kumar", deliveredDate: d(-24), displayOrder: 2 },
    { id: "reel-fl-3", clientId: "client-fitlife",     shootId: "shoot-fl-2", topicId: "topic-fl-3", writersName: "Ananya Singh", videoEditor: "Karthik Rajan", videoStatus: "Delivered", deliveredDate: d(-10), qc: "Arjun Kumar", displayOrder: 3 },
    { id: "reel-tn-1", clientId: "client-technova",    shootId: "shoot-tn-1", topicId: "topic-tn-1", writersName: "Meera Pillai", videoEditor: "Vivek Sharma", videoStatus: "Posted",    postedDate: d(-18), postedBy: "Sneha Patel", qc: "Divya Menon", deliveredDate: d(-19), displayOrder: 1 },
    { id: "reel-tn-2", clientId: "client-technova",    shootId: "shoot-tn-1", topicId: "topic-tn-2", writersName: "Meera Pillai", videoEditor: "Vivek Sharma", videoStatus: "Delivered", deliveredDate: d(-12), qc: "Divya Menon", displayOrder: 2 },
    { id: "reel-tn-3", clientId: "client-technova",    shootId: "shoot-tn-2", topicId: "topic-tn-3", writersName: "Ananya Singh", videoEditor: "Karthik Rajan", videoStatus: "In Edit",   qc: "Divya Menon", displayOrder: 3 },
    { id: "reel-sg-1", clientId: "client-spicegarden", shootId: "shoot-sg-1", topicId: "topic-sg-1", writersName: "Meera Pillai", videoEditor: "Vivek Sharma", videoStatus: "Posted",    postedDate: d(-8),  postedBy: "Sneha Patel", qc: "Arjun Kumar", deliveredDate: d(-10), displayOrder: 1 },
    { id: "reel-sg-2", clientId: "client-spicegarden", shootId: "shoot-sg-1", topicId: "topic-sg-2", writersName: "Meera Pillai", videoEditor: "Karthik Rajan", videoStatus: "QC Pending",deliveredDate: d(-5), qc: "Arjun Kumar", displayOrder: 2 },
    { id: "reel-ge-1", clientId: "client-greenearth",  shootId: "shoot-ge-1", topicId: "topic-ge-1", writersName: "Ananya Singh", videoEditor: "Vivek Sharma", videoStatus: "Posted",    postedDate: d(-20), postedBy: "Sneha Patel", qc: "Arjun Kumar", deliveredDate: d(-21), displayOrder: 1 },
    { id: "reel-sh-1", clientId: "client-stylehub",    shootId: "shoot-sh-1", topicId: "topic-sh-1", writersName: "Meera Pillai", videoEditor: "Vivek Sharma", videoStatus: "Posted",    postedDate: d(-5),  postedBy: "Sneha Patel", qc: "Divya Menon", deliveredDate: d(-6),  displayOrder: 1 },
    { id: "reel-sh-2", clientId: "client-stylehub",    shootId: "shoot-sh-1", topicId: "topic-sh-2", writersName: "Meera Pillai", videoEditor: "Karthik Rajan", videoStatus: "In Edit",   displayOrder: 2 },
  ];

  for (const r of reelsData) {
    const { id, ...rest } = r;
    await prisma.reel.upsert({
      where: { id },
      update: {},
      create: { id, ...rest, shootDate: shootsData.find((s) => s.id === rest.shootId)?.date },
    });
  }
  console.log("✅ Reels created");

  // ── 8. INVOICES ────────────────────────────────────────────────────────────

  const invoiceData = [
    { id: "inv-001", number: "WNZ-2026-001", amount: new Prisma.Decimal(35000), status: InvoiceStatus.PAID,    clientId: "client-fitlife",     creatorId: accountant.id, dueDate: d(-45), paidDate: d(-40) },
    { id: "inv-002", number: "WNZ-2026-002", amount: new Prisma.Decimal(42000), status: InvoiceStatus.PAID,    clientId: "client-technova",    creatorId: accountant.id, dueDate: d(-30), paidDate: d(-28) },
    { id: "inv-003", number: "WNZ-2026-003", amount: new Prisma.Decimal(28000), status: InvoiceStatus.PAID,    clientId: "client-spicegarden", creatorId: accountant.id, dueDate: d(-20), paidDate: d(-18) },
    { id: "inv-004", number: "WNZ-2026-004", amount: new Prisma.Decimal(50000), status: InvoiceStatus.SENT,    clientId: "client-greenearth",  creatorId: accountant.id, dueDate: d(5)  },
    { id: "inv-005", number: "WNZ-2026-005", amount: new Prisma.Decimal(38000), status: InvoiceStatus.SENT,    clientId: "client-fitlife",     creatorId: accountant.id, dueDate: d(10) },
    { id: "inv-006", number: "WNZ-2026-006", amount: new Prisma.Decimal(45000), status: InvoiceStatus.OVERDUE, clientId: "client-stylehub",    creatorId: accountant.id, dueDate: d(-7) },
    { id: "inv-007", number: "WNZ-2026-007", amount: new Prisma.Decimal(32000), status: InvoiceStatus.DRAFT,   clientId: "client-technova",    creatorId: accountant.id, dueDate: d(20) },
    { id: "inv-008", number: "WNZ-2026-008", amount: new Prisma.Decimal(28000), status: InvoiceStatus.CANCELLED, clientId: "client-spicegarden", creatorId: accountant.id, dueDate: d(-60) },
  ];

  for (const inv of invoiceData) {
    const { id, amount, ...rest } = inv;
    await prisma.invoice.upsert({
      where: { id },
      update: {},
      create: { id, amount, ...rest },
    });
  }
  console.log("✅ Invoices created");

  // ── 9. PROJECTS & TASKS ────────────────────────────────────────────────────

  const project1 = await prisma.project.upsert({
    where: { id: "proj-fl-april" },
    update: {},
    create: {
      id: "proj-fl-april",
      name: "FitLife April Content",
      description: "15 reels for FitLife Studio – April 2026",
      status: "active",
      progress: 45,
      clientId: "client-fitlife",
      shootId: "shoot-fl-3",
      startDate: d(-2),
      endDate: d(25),
    },
  });

  const project2 = await prisma.project.upsert({
    where: { id: "proj-tn-q2" },
    update: {},
    create: {
      id: "proj-tn-q2",
      name: "TechNova Q2 Campaign",
      description: "Product & brand content for Q2",
      status: "active",
      progress: 30,
      clientId: "client-technova",
      shootId: "shoot-tn-3",
      startDate: d(-5),
      endDate: d(45),
    },
  });

  const project3 = await prisma.project.upsert({
    where: { id: "proj-sh-summer" },
    update: {},
    create: {
      id: "proj-sh-summer",
      name: "StyleHub Summer Drop",
      description: "Summer 2026 collection launch content",
      status: "active",
      progress: 60,
      clientId: "client-stylehub",
      shootId: "shoot-sh-3",
      startDate: d(-10),
      endDate: d(30),
    },
  });

  const tasksData = [
    { id: "task-1", title: "Write scripts for FitLife April Batch", projectId: "proj-fl-april", assigneeId: member2.id, creatorId: pm.id, status: TaskStatus.IN_PROGRESS, dueDate: d(1) },
    { id: "task-2", title: "Edit Reel #3 – FitLife Outdoor HIIT",   projectId: "proj-fl-april", assigneeId: member3.id, creatorId: pm.id, status: TaskStatus.IN_PROGRESS, dueDate: d(2) },
    { id: "task-3", title: "QC Check – FitLife Batch 1 Reels",      projectId: "proj-fl-april", assigneeId: teamMgr1.id, creatorId: pm.id, status: TaskStatus.COMPLETED,   dueDate: d(-5) },
    { id: "task-4", title: "Topic Research – TechNova Office Culture",projectId: "proj-tn-q2",  assigneeId: member4.id, creatorId: pm.id, status: TaskStatus.TODO,         dueDate: d(5) },
    { id: "task-5", title: "Script – Founder Interview Follow-up",   projectId: "proj-tn-q2",  assigneeId: member2.id, creatorId: pm.id, status: TaskStatus.TODO,         dueDate: d(4) },
    { id: "task-6", title: "Edit – TechNova Founder Interview",      projectId: "proj-tn-q2",  assigneeId: member3.id, creatorId: pm.id, status: TaskStatus.IN_PROGRESS, dueDate: d(3) },
    { id: "task-7", title: "Thumbnail Design – StyleHub Summer",     projectId: "proj-sh-summer", assigneeId: designer.id, creatorId: pm.id, status: TaskStatus.IN_PROGRESS, dueDate: d(2) },
    { id: "task-8", title: "Edit – StyleHub BTS Reel",               projectId: "proj-sh-summer", assigneeId: member3.id, creatorId: pm.id, status: TaskStatus.COMPLETED, dueDate: d(-3) },
    { id: "task-9", title: "Final Approval – StyleHub Summer Reels", projectId: "proj-sh-summer", assigneeId: pm.id,     creatorId: director.id, status: TaskStatus.TODO, dueDate: d(6) },
    { id: "task-10", title: "Schedule & Post – FitLife Weekly",      projectId: "proj-fl-april", assigneeId: socialMgr.id, creatorId: pm.id, status: TaskStatus.TODO,     dueDate: d(7) },
  ];

  for (const t of tasksData) {
    const { id, ...rest } = t;
    await prisma.task.upsert({
      where: { id },
      update: {},
      create: { id, ...rest },
    });
  }
  console.log("✅ Projects & Tasks created");

  // ── 10. PIPELINE ───────────────────────────────────────────────────────────

  const pipeline1 = await prisma.pipeline.upsert({
    where: { id: "pipe-fitlife" },
    update: {},
    create: {
      id: "pipe-fitlife",
      name: "FitLife Content Pipeline",
      stages: ["TOPIC", "SCRIPT", "SHOOT", "EDIT", "FINAL_APPROVAL", "PUBLISH"],
      clientId: "client-fitlife",
    },
  });

  const pipeline2 = await prisma.pipeline.upsert({
    where: { id: "pipe-technova" },
    update: {},
    create: {
      id: "pipe-technova",
      name: "TechNova Content Pipeline",
      stages: ["TOPIC", "SCRIPT", "SHOOT", "EDIT", "FINAL_APPROVAL", "PUBLISH"],
      clientId: "client-technova",
    },
  });

  const pipelineItems = [
    { id: "pi-1", title: "FitLife – HIIT Tutorial Series",       pipelineId: "pipe-fitlife",  stage: PipelineStage.SCRIPT,          dueDate: d(2)  },
    { id: "pi-2", title: "FitLife – Nutrition Tips Reel",         pipelineId: "pipe-fitlife",  stage: PipelineStage.TOPIC,            dueDate: d(4)  },
    { id: "pi-3", title: "FitLife – Client Transformation Story", pipelineId: "pipe-fitlife",  stage: PipelineStage.SHOOT,            dueDate: d(3)  },
    { id: "pi-4", title: "FitLife – April Batch 1 Edit",          pipelineId: "pipe-fitlife",  stage: PipelineStage.EDIT,             dueDate: d(1)  },
    { id: "pi-5", title: "FitLife – April Batch 2 Final Review",  pipelineId: "pipe-fitlife",  stage: PipelineStage.FINAL_APPROVAL,   dueDate: d(6)  },
    { id: "pi-6", title: "TechNova – CRM Feature Deep-dive",      pipelineId: "pipe-technova", stage: PipelineStage.TOPIC_APPROVAL,   dueDate: d(3)  },
    { id: "pi-7", title: "TechNova – Office Culture BTS",         pipelineId: "pipe-technova", stage: PipelineStage.SCRIPT_APPROVAL,  dueDate: d(5)  },
    { id: "pi-8", title: "TechNova – Customer Testimonials",      pipelineId: "pipe-technova", stage: PipelineStage.PUBLISH,          dueDate: d(-1) },
  ];

  for (const pi of pipelineItems) {
    const { id, ...rest } = pi;
    await prisma.pipelineItem.upsert({
      where: { id },
      update: {},
      create: { id, ...rest },
    });
  }
  console.log("✅ Pipelines created");

  // ── 11. DEADLINES ──────────────────────────────────────────────────────────

  const deadlinesData = [
    { id: "dl-1", title: "Topics Due – FitLife April Batch 1",    shootId: "shoot-fl-3", teamId: sentinals.id, clientId: "client-fitlife",  assignedToId: member2.id,  createdById: pm.id, dueDate: d(1),  type: "topic",  status: "in_progress", description: "Submit 8 topics for director approval" },
    { id: "dl-2", title: "Script Due – FitLife April Batch 1",    shootId: "shoot-fl-3", teamId: sentinals.id, clientId: "client-fitlife",  assignedToId: member2.id,  createdById: pm.id, dueDate: d(2),  type: "script", status: "pending",     description: "Scripts must be finalized 1 day before shoot" },
    { id: "dl-3", title: "Edit Due – TechNova Founder Interview",  shootId: "shoot-tn-2", teamId: alpha.id,    clientId: "client-technova", assignedToId: member3.id,  createdById: pm.id, dueDate: d(2),  type: "custom", status: "in_progress", description: "Rough cut + final cut both" },
    { id: "dl-4", title: "Delivery – GreenEarth Awareness Reels", shootId: "shoot-ge-2", teamId: sentinals.id, clientId: "client-greenearth", assignedToId: teamMgr1.id, createdById: pm.id, dueDate: d(7), type: "approval", status: "pending", description: "Client approval needed before posting" },
    { id: "dl-5", title: "StyleHub Monsoon Teaser – Script Ready", shootId: "shoot-sh-3", teamId: alpha.id,    clientId: "client-stylehub", assignedToId: member4.id,  createdById: pm.id, dueDate: d(4),  type: "script", status: "pending",     description: "Script + shot list by this date" },
    { id: "dl-6", title: "Topics Due – TechNova Office Culture",   shootId: "shoot-tn-3", teamId: alpha.id,    clientId: "client-technova", assignedToId: member4.id,  createdById: pm.id, dueDate: d(5),  type: "topic",  status: "pending",     description: "6 topics with angle descriptions" },
  ];

  for (const dl of deadlinesData) {
    const { id, ...rest } = dl;
    await prisma.deadline.upsert({
      where: { id },
      update: {},
      create: { id, ...rest },
    });
  }
  console.log("✅ Deadlines created");

  // ── 12. ATTENDANCE (April 1–17 for all staff) ─────────────────────────────

  const staffUsers = [director, pm, teamMgr1, teamMgr2, member1, member2, member3, member4, accountant, socialMgr, designer];

  const attendanceStatuses: AttendanceStatus[] = [
    AttendanceStatus.PRESENT,
    AttendanceStatus.PRESENT,
    AttendanceStatus.PRESENT,
    AttendanceStatus.PRESENT,
    AttendanceStatus.PRESENT,
    AttendanceStatus.WORK_FROM_HOME,
    AttendanceStatus.PRESENT,
    AttendanceStatus.PRESENT,
    AttendanceStatus.PRESENT,
    AttendanceStatus.ABSENT,
    AttendanceStatus.PRESENT,
    AttendanceStatus.PRESENT,
    AttendanceStatus.LEAVE,
    AttendanceStatus.PRESENT,
    AttendanceStatus.HOLIDAY,
    AttendanceStatus.PRESENT,
    AttendanceStatus.PRESENT,
  ];

  const weekends = new Set([5, 6]); // Sat=6, Sun=0 in JS getDay()

  for (const user of staffUsers) {
    for (let day = 1; day <= 17; day++) {
      const date = new Date(`2026-04-${String(day).padStart(2, "0")}`);
      if (weekends.has(date.getDay())) continue; // skip weekends

      const status = attendanceStatuses[(day - 1) % attendanceStatuses.length];
      const checkIn  = status === AttendanceStatus.PRESENT || status === AttendanceStatus.WORK_FROM_HOME ? new Date(date.getTime() + 9.5 * 3600000) : undefined;
      const checkOut = checkIn ? new Date(date.getTime() + 18.5 * 3600000) : undefined;

      await prisma.attendance.upsert({
        where: { userId_date: { userId: user.id, date } },
        update: {},
        create: {
          userId: user.id,
          date,
          status,
          checkInTime: checkIn,
          checkOutTime: checkOut,
          notes: status === AttendanceStatus.HOLIDAY ? "Ugadi Holiday" : status === AttendanceStatus.LEAVE ? "Approved leave" : undefined,
        },
      });
    }
  }
  console.log("✅ Attendance records created");

  // ── 13. LEAVE REQUESTS ─────────────────────────────────────────────────────

  const leaveRequests = [
    {
      id: "lr-1",
      userId: member1.id,
      startDate: d(5),
      endDate: d(6),
      leaveType: LeaveType.CASUAL_LEAVE,
      reason: "Family function – sister's engagement ceremony",
      status: LeaveRequestStatus.APPROVED,
      approvedBy: pm.id,
      approvedAt: d(-1),
    },
    {
      id: "lr-2",
      userId: member2.id,
      startDate: d(10),
      endDate: d(10),
      leaveType: LeaveType.SICK_LEAVE,
      reason: "Fever and doctor's appointment",
      status: LeaveRequestStatus.PENDING,
    },
    {
      id: "lr-3",
      userId: member3.id,
      startDate: d(-3),
      endDate: d(-3),
      leaveType: LeaveType.COMPENSATORY_LEAVE,
      reason: "Compensatory off for weekend shoot on 12th April",
      status: LeaveRequestStatus.APPROVED,
      approvedBy: teamMgr2.id,
      approvedAt: d(-5),
    },
    {
      id: "lr-4",
      userId: member4.id,
      startDate: d(15),
      endDate: d(17),
      leaveType: LeaveType.EARNED_LEAVE,
      reason: "Annual vacation – travel to Kerala",
      status: LeaveRequestStatus.PENDING,
    },
    {
      id: "lr-5",
      userId: socialMgr.id,
      startDate: d(-10),
      endDate: d(-10),
      leaveType: LeaveType.SICK_LEAVE,
      reason: "Food poisoning",
      status: LeaveRequestStatus.REJECTED,
      approvedBy: pm.id,
      approvedAt: d(-11),
      rejectionReason: "High posting day – insufficient advance notice",
    },
  ];

  for (const lr of leaveRequests) {
    const { id, ...rest } = lr;
    await prisma.leaveRequest.upsert({
      where: { id },
      update: {},
      create: { id, ...rest },
    });
  }
  console.log("✅ Leave requests created");

  // ── 14. SOCIAL MEDIA MANAGER ASSIGNMENTS ──────────────────────────────────

  const smAssignments = [
    { id: "sma-fl",  clientId: "client-fitlife",     managerId: socialMgr.id, assignedBy: pm.id },
    { id: "sma-tn",  clientId: "client-technova",    managerId: socialMgr.id, assignedBy: pm.id },
    { id: "sma-sg",  clientId: "client-spicegarden", managerId: socialMgr.id, assignedBy: pm.id },
    { id: "sma-ge",  clientId: "client-greenearth",  managerId: socialMgr.id, assignedBy: pm.id },
    { id: "sma-sh",  clientId: "client-stylehub",    managerId: socialMgr.id, assignedBy: pm.id },
  ];

  for (const sma of smAssignments) {
    const { id, ...rest } = sma;
    await prisma.socialMediaManagerAssignment.upsert({
      where: { id },
      update: {},
      create: { id, ...rest },
    });
  }
  console.log("✅ Social media assignments created");

  // ── 15. DESIGNER ASSIGNMENTS ───────────────────────────────────────────────

  const designAssignments = [
    { id: "da-fl", clientId: "client-fitlife",     designerId: designer.id, assignedBy: pm.id },
    { id: "da-tn", clientId: "client-technova",    designerId: designer.id, assignedBy: pm.id },
    { id: "da-sh", clientId: "client-stylehub",    designerId: designer.id, assignedBy: pm.id },
  ];

  for (const da of designAssignments) {
    const { id, ...rest } = da;
    await prisma.designerAssignment.upsert({
      where: { id },
      update: {},
      create: { id, ...rest },
    });
  }
  console.log("✅ Designer assignments created");

  // ── 16. CLIENT POSTING SCHEDULES ──────────────────────────────────────────

  const postingSchedules = [
    { id: "ps-fl", clientId: "client-fitlife",     initialPostingDate: new Date("2026-04-01"), frequency: "daily",          postingTime: "09:00", billingDate: 20 },
    { id: "ps-tn", clientId: "client-technova",    initialPostingDate: new Date("2026-04-01"), frequency: "alternate_days",  postingTime: "11:00", billingDate: 1  },
    { id: "ps-sg", clientId: "client-spicegarden", initialPostingDate: new Date("2026-04-01"), frequency: "alternate_days",  postingTime: "12:00", billingDate: 15 },
  ];

  for (const ps of postingSchedules) {
    const { id, ...rest } = ps;
    await prisma.clientPostingSchedule.upsert({
      where: { id },
      update: {},
      create: { id, ...rest },
    });
  }

  // Posting records for FitLife (daily, Apr 1–17 posted/missed)
  const flPostingDays = [1,2,3,4,5,7,8,9,10,11,14,15,16,17];
  for (let i = 0; i < flPostingDays.length; i++) {
    const day = flPostingDays[i];
    const reelSeed = reelsData[i % reelsData.length];
    const scheduledDate = new Date(`2026-04-${String(day).padStart(2, "0")}`);
    const status = day <= 14 ? "posted" : "pending";
    await prisma.clientPostingRecord.upsert({
      where: { clientId_scheduledDate: { clientId: "client-fitlife", scheduledDate } },
      update: {},
      create: {
        clientId: "client-fitlife",
        scheduleId: "ps-fl",
        scheduledDate,
        status,
        postedDate: status === "posted" ? new Date(`2026-04-${String(day).padStart(2,"0")}T09:00:00`) : undefined,
        videoMonth: "2026-04",
        reelSequenceNumber: i + 1,
        reelTitle: "topics" in reelSeed && typeof reelSeed.topics === "string"
          ? reelSeed.topics
          : `FitLife Reel ${i + 1}`,
      },
    });
  }
  console.log("✅ Client posting schedules & records created");

  // ── 17. NOTIFICATIONS ────────────────────────────────────────────────────────

  const notificationsData = [
    { userId: director.id,  title: "Invoice Overdue",               message: "StyleHub Fashion invoice WNZ-2026-006 is overdue by 7 days",   type: NotificationType.INVOICE_DUE,          isRead: false },
    { userId: director.id,  title: "New Leave Request",              message: "Ananya Singh has requested Sick Leave for Apr 27",              type: NotificationType.APPROVAL_REQUESTED,   isRead: false },
    { userId: pm.id,        title: "Task Due Tomorrow",              message: "Write scripts for FitLife April Batch is due tomorrow",          type: NotificationType.TASK_ASSIGNED,        isRead: false },
    { userId: pm.id,        title: "Shoot Confirmed",                message: "FitLife April Batch 1 shoot is confirmed for Apr 20",           type: NotificationType.CALENDAR_CHANGE,      isRead: true  },
    { userId: pm.id,        title: "Reel Delivered",                 message: "Vivek Sharma delivered TechNova Founder Interview edit",        type: NotificationType.TASK_COMPLETED,       isRead: false },
    { userId: teamMgr1.id,  title: "Topic Deadline Approaching",     message: "FitLife April Batch 1 topics due in 1 day",                    type: NotificationType.INVOICE_DUE,          isRead: false },
    { userId: member1.id,   title: "Leave Approved",                 message: "Your Casual Leave for Apr 22-23 has been approved",             type: NotificationType.APPROVAL_APPROVED,    isRead: false },
    { userId: member2.id,   title: "Task Assigned",                  message: "You have been assigned: Write scripts for FitLife April Batch", type: NotificationType.TASK_ASSIGNED,        isRead: false },
    { userId: member3.id,   title: "QC Feedback",                    message: "Arjun Kumar left feedback on TechNova Founder Interview edit",  type: NotificationType.COMMENT_ADDED,        isRead: true  },
    { userId: accountant.id, title: "Invoice Sent",                  message: "Invoice WNZ-2026-005 sent to FitLife Studio",                  type: NotificationType.INVOICE_RAISED,       isRead: true  },
    { userId: socialMgr.id, title: "Reel Ready to Post",             message: "StyleHub Summer Collection Reel #2 is ready for posting",      type: NotificationType.APPROVAL_APPROVED,    isRead: false },
    { userId: designer.id,  title: "Task Assigned",                  message: "Design thumbnails for StyleHub Summer Drop",                   type: NotificationType.TASK_ASSIGNED,        isRead: false },
  ];

  await prisma.notification.createMany({
    data: notificationsData,
    skipDuplicates: true,
  });
  console.log("✅ Notifications created");

  // ── 18. ACTIVITY LOGS ────────────────────────────────────────────────────────

  const logsData = [
    { userId: pm.id,       teamId: sentinals.id,  action: "created",        entityType: "shoot",    entityId: "shoot-fl-3", description: "Created shoot: FitLife – April Batch 1",             createdAt: d(-2)  },
    { userId: pm.id,       teamId: alpha.id,       action: "created",        entityType: "shoot",    entityId: "shoot-tn-3", description: "Created shoot: TechNova – Office Culture Reel",      createdAt: d(-3)  },
    { userId: teamMgr1.id, teamId: sentinals.id,  action: "status_changed", entityType: "shoot",    entityId: "shoot-fl-2", description: "Marked shoot FitLife March Batch 2 as completed",    createdAt: d(-14) },
    { userId: member3.id,  teamId: alpha.id,       action: "updated",        entityType: "reel",     entityId: "reel-tn-3",  description: "Updated reel status to In Edit",                    createdAt: d(-4)  },
    { userId: accountant.id, teamId: undefined,    action: "created",        entityType: "invoice",  entityId: "inv-005",    description: "Created invoice WNZ-2026-005 for FitLife Studio",   createdAt: d(-6)  },
    { userId: socialMgr.id, teamId: smTeam.id,     action: "updated",        entityType: "posting",  entityId: "ps-fl",      description: "Posted FitLife reel – Apr 14 posting complete",     createdAt: d(-3)  },
    { userId: pm.id,       teamId: sentinals.id,  action: "created",        entityType: "deadline", entityId: "dl-1",       description: "Set deadline: Topics Due – FitLife April Batch 1",  createdAt: d(-5)  },
    { userId: director.id, teamId: undefined,      action: "approved",       entityType: "leave",    entityId: "lr-3",       description: "Approved Vivek Sharma compensatory leave",          createdAt: d(-5)  },
    { userId: member2.id,  teamId: sentinals.id,  action: "created",        entityType: "topic",    entityId: "topic-fl-1", description: "Added topic: 5 Morning Stretches for Beginners",    createdAt: d(-29) },
    { userId: teamMgr2.id, teamId: alpha.id,       action: "updated",        entityType: "reel",     entityId: "reel-tn-1",  description: "Marked reel TechNova CRM as QC passed",            createdAt: d(-19) },
  ];

  for (const log of logsData) {
    await prisma.activityLog.create({
      data: {
        userId: log.userId,
        teamId: log.teamId,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        description: log.description,
        createdAt: log.createdAt,
      },
    });
  }
  console.log("✅ Activity logs created");

  // ── 19. SHOOT STAGES (for upcoming shoots) ────────────────────────────────

  const shootStagesData = [
    { id: "ss-fl-3-1", shootId: "shoot-fl-3", stage: "script_planning",  assignedToId: member2.id,  dueDate: d(1),  status: "in_progress", notes: "8 topics shortlisted, awaiting approval" },
    { id: "ss-fl-3-2", shootId: "shoot-fl-3", stage: "script_writing",   assignedToId: member2.id,  dueDate: d(2),  status: "not_started", notes: "" },
    { id: "ss-fl-3-3", shootId: "shoot-fl-3", stage: "shooting",         assignedToId: member1.id,  dueDate: d(3),  status: "not_started", notes: "" },
    { id: "ss-fl-3-4", shootId: "shoot-fl-3", stage: "editing",          assignedToId: member3.id,  dueDate: d(7),  status: "not_started", notes: "" },
    { id: "ss-fl-3-5", shootId: "shoot-fl-3", stage: "quality_control",  assignedToId: teamMgr1.id, dueDate: d(9),  status: "not_started", notes: "" },
    { id: "ss-fl-3-6", shootId: "shoot-fl-3", stage: "delivery",         assignedToId: pm.id,       dueDate: d(10), status: "not_started", notes: "" },
    { id: "ss-tn-3-1", shootId: "shoot-tn-3", stage: "script_planning",  assignedToId: member4.id,  dueDate: d(5),  status: "not_started", notes: "" },
    { id: "ss-tn-3-2", shootId: "shoot-tn-3", stage: "script_writing",   assignedToId: member2.id,  dueDate: d(6),  status: "not_started", notes: "" },
    { id: "ss-tn-3-3", shootId: "shoot-tn-3", stage: "shooting",         assignedToId: member1.id,  dueDate: d(7),  status: "not_started", notes: "" },
  ];

  for (const ss of shootStagesData) {
    const { id, ...rest } = ss;
    await prisma.shootStage.upsert({
      where: { id },
      update: {},
      create: { id, ...rest, blockers: [] },
    });
  }
  console.log("✅ Shoot stages created");

  // ── 20. CALENDAR EVENTS ───────────────────────────────────────────────────

  const calendarEvents = [
    { id: "ce-1", title: "FitLife April Batch 1 Shoot",        startDate: dAt(3, 9),  endDate: dAt(3, 18),  type: "shoot",    projectId: "proj-fl-april", location: "FitLife Studio, Koramangala" },
    { id: "ce-2", title: "TechNova Office Culture Shoot",       startDate: dAt(7, 10), endDate: dAt(7, 17),  type: "shoot",    projectId: "proj-tn-q2",    location: "TechNova HQ, Whitefield"    },
    { id: "ce-3", title: "Spice Garden – New Menu Shoot",       startDate: dAt(10, 9), endDate: dAt(10, 13), type: "shoot",    projectId: null,            location: "Spice Garden, Indiranagar"  },
    { id: "ce-4", title: "StyleHub Monthly Review",             startDate: dAt(0, 15), endDate: dAt(0, 16),  type: "meeting",  projectId: "proj-sh-summer", location: "Wynza Office"               },
    { id: "ce-5", title: "FitLife Script Deadline",             startDate: dAt(2, 9),  endDate: dAt(2, 9),   type: "deadline", projectId: "proj-fl-april", isAllDay: true                         },
    { id: "ce-6", title: "TechNova Topics Deadline",            startDate: dAt(5, 9),  endDate: dAt(5, 9),   type: "deadline", projectId: "proj-tn-q2",    isAllDay: true                         },
    { id: "ce-7", title: "GreenEarth Awareness Shoot",          startDate: dAt(14, 8), endDate: dAt(14, 17), type: "shoot",    projectId: null,            location: "Cubbon Park, Bangalore"     },
    { id: "ce-8", title: "StyleHub Monsoon Teaser Shoot",       startDate: dAt(21, 9), endDate: dAt(21, 18), type: "shoot",    projectId: "proj-sh-summer", location: "StyleHub Studio, MG Road"  },
  ];

  for (const ce of calendarEvents) {
    const { id, isAllDay, projectId, ...rest } = ce;
    await prisma.calendarEvent.upsert({
      where: { id },
      update: {},
      create: {
        id,
        ...rest,
        isAllDay: isAllDay ?? false,
        ...(projectId ? { projectId } : {}),
        assignedUsers: { connect: [{ id: pm.id }] },
      },
    });
  }
  console.log("✅ Calendar events created");

  // ── 21. MONTHLY LEAVE BALANCES ────────────────────────────────────────────

  for (const user of staffUsers) {
    await prisma.monthlyLeaveBalance.upsert({
      where: { userId_year_month: { userId: user.id, year: 2026, month: 4 } },
      update: {},
      create: { userId: user.id, year: 2026, month: 4, paidLeavesUsed: 0, unpaidLeavesUsed: 0 },
    });
    await prisma.monthlyLeaveBalance.upsert({
      where: { userId_year_month: { userId: user.id, year: 2026, month: 3 } },
      update: {},
      create: { userId: user.id, year: 2026, month: 3, paidLeavesUsed: 1, unpaidLeavesUsed: 0 },
    });
  }
  console.log("✅ Monthly leave balances created");

  // ── 22. CLIENT PORTAL USER + ACCOUNT ─────────────────────────────────────

  const clientUser = await prisma.user.upsert({
    where: { email: "rahul@fitlifestudio.in" },
    update: {},
    create: {
      email: "rahul@fitlifestudio.in",
      name: "Rahul Gupta",
      password: pw,
      role: UserRole.CLIENT,
      phone: "+91 90001 11112",
      position: "Marketing Head",
      isActive: true,
    },
  });

  await prisma.clientAccount.upsert({
    where: { clientId: "client-fitlife" },
    update: { userId: clientUser.id },
    create: {
      email: "rahul@fitlifestudio.in",
      password: pw,
      clientId: "client-fitlife",
      userId: clientUser.id,
    },
  });

  console.log("✅ Client portal user created (rahul@fitlifestudio.in)");

  // ── 23. CONTENT COMMENTS (mock feedback on FitLife reels) ─────────────────

  // Get FitLife reels that exist
  const fitlifeReels = await prisma.reel.findMany({
    where: { clientId: "client-fitlife" },
    take: 4,
    orderBy: { createdAt: "asc" },
  });

  if (fitlifeReels.length > 0) {
    const commentData = [
      { reelId: fitlifeReels[0].id, authorId: clientUser.id,  isClientComment: true,  content: "Love this one! The transitions are super smooth. Can we add some upbeat background music?" },
      { reelId: fitlifeReels[0].id, authorId: member3.id,       isClientComment: false, content: "Will add a track from our licensed library. Will send you a preview by tomorrow." },
      { reelId: fitlifeReels[0].id, authorId: clientUser.id,  isClientComment: true,  content: "Sounds great, looking forward to it!" },
    ];
    if (fitlifeReels.length > 1) {
      commentData.push(
        { reelId: fitlifeReels[1].id, authorId: clientUser.id,  isClientComment: true,  content: "The outdoor lighting looks amazing. Perfect for our brand vibe!" },
        { reelId: fitlifeReels[1].id, authorId: member2.id,     isClientComment: false, content: "Glad you like it! We specifically planned the shoot for golden hour." },
      );
    }
    if (fitlifeReels.length > 2) {
      commentData.push(
        { reelId: fitlifeReels[2].id, authorId: clientUser.id,  isClientComment: true,  content: "Can the text overlay on the intro be slightly larger? Hard to read on mobile." },
        { reelId: fitlifeReels[2].id, authorId: member3.id,       isClientComment: false, content: "Updated! Also increased the font weight. Check the revised version." },
        { reelId: fitlifeReels[2].id, authorId: clientUser.id,  isClientComment: true,  content: "Much better, thank you!" },
      );
    }

    for (const c of commentData) {
      await prisma.contentComment.create({ data: c });
    }
    console.log("✅ Content comments created");
  }

  // ── 16. MULTI-TENANCY BACKFILL ──────────────────────────────────────────────
  // trialEndsAt is required for every org, TRIAL or ACTIVE — there is no
  // "unlimited access" state (see prisma/schema.prisma). This is the
  // platform's own internal workspace, so it gets a far-future date rather
  // than a real subscription term; someone should still notice and renew it
  // well before then.
  const TEN_YEARS_FROM_NOW = new Date(Date.now() + 10 * 365 * 86_400_000);
  await prisma.organization.upsert({
    where: { id: "org_markbot_internal" },
    update: {},
    create: {
      id: "org_markbot_internal",
      name: "Markbot Internal",
      slug: "markbot-internal",
      status: "ACTIVE",
      plan: "ENTERPRISE",
      seatLimit: 100,
      trialEndsAt: TEN_YEARS_FROM_NOW,
    },
  });

  await prisma.$executeRawUnsafe(
    `UPDATE "users" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL AND "role"::text != 'SUPER_ADMIN'`
  );

  const tenantTables = [
    "teams", "clients", "client_accounts", "shoots", "videos",
    "projects", "tasks", "pipelines", "assets", "invoices",
    "salary_advances", "salary_records", "comments", "notifications",
    "calendar_events", "file_uploads", "approvals", "deadlines",
    "shoot_stages", "daily_todos", "topics", "reels", "activity_logs",
    "attendances", "hourly_check_ins", "leave_requests",
    "permission_requests", "defaulter_excusals", "monthly_leave_balances",
    "scripts", "content_comments",
  ];

  for (const table of tenantTables) {
    await prisma.$executeRawUnsafe(
      `UPDATE "${table}" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL`
    );
  }
  console.log("✅ All seeded records linked to default organization 'org_markbot_internal'");

  // ─────────────────────────────────────────────────────────────────────────────

  console.log("\n🎉 Comprehensive seeding complete!\n");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("LOGIN CREDENTIALS (all passwords: bot@2026)");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("DIRECTOR        aravindbaranitharan@gmail.com");
  console.log("PROJECT MANAGER bot@thebotcompany.in");
  console.log("TEAM MANAGER    tharun@thebotcompany.in");
  console.log("TEAM MANAGER    official@thebotcompany.in");
  console.log("ACCOUNTANT      madhan@thebotcompany.in");
  console.log("TEAM MEMBER     mohan@thebotcompany.in");
  console.log("TEAM MEMBER     prabha@thebotcompany.in");
  console.log("TEAM MEMBER     balaji@thebotcompany.in");
  console.log("CLIENT (FitLife) rahul@fitlifestudio.in");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
