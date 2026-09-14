import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/tenant";
import { sendBuyerWelcomeEmail } from "@/lib/email/service";
import { logger } from "@/lib/logger";
import { OrganizationPlan, UserRole } from "@prisma/client";

export const dynamic = "force-dynamic";

const CreateOrgSchema = z.object({
  organizationName: z.string().min(2).max(120),
  directorName: z.string().min(2).max(120),
  directorEmail: z.string().email(),
  plan: z.enum(["STARTER", "PROFESSIONAL", "ENTERPRISE"]).default("STARTER"),
  seatLimit: z.number().int().min(1).max(1000).default(10),
  trialDays: z.number().int().min(0).max(180).default(14),
  notes: z.string().max(500).optional(),
});

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "org";
}

function randomPassword(length = 14): string {
  const charset = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%";
  let out = "";
  const buf = new Uint32Array(length);
  crypto.getRandomValues(buf);
  for (let i = 0; i < length; i++) out += charset[buf[i] % charset.length];
  return out;
}

export async function GET() {
  const guard = await requireSuperAdmin();
  if (guard instanceof NextResponse) return guard;

  const orgs = await prisma.organization.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      plan: true,
      seatLimit: true,
      trialEndsAt: true,
      suspendedAt: true,
      createdAt: true,
      _count: {
        select: {
          users: true,
          clients: true,
          shoots: true,
        },
      },
    },
  });

  return NextResponse.json({ organizations: orgs });
}

export async function POST(req: NextRequest) {
  const guard = await requireSuperAdmin();
  if (guard instanceof NextResponse) return guard;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = CreateOrgSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { organizationName, directorName, directorEmail, plan, seatLimit, trialDays, notes } =
    parsed.data;

  const emailLower = directorEmail.toLowerCase();

  // Reject if email already taken anywhere on the platform
  const existingUser = await prisma.user.findUnique({
    where: { email: emailLower },
    select: { id: true, organizationId: true },
  });
  if (existingUser) {
    return NextResponse.json(
      { error: "A user with this email already exists." },
      { status: 409 },
    );
  }

  // Compute a unique slug
  const baseSlug = slugify(organizationName);
  let slug = baseSlug;
  let suffix = 1;
  while (await prisma.organization.findUnique({ where: { slug }, select: { id: true } })) {
    slug = `${baseSlug}-${++suffix}`;
  }

  const tempPassword = randomPassword();
  const hashed = await bcrypt.hash(tempPassword, 12);
  // trialEndsAt is required for every org, TRIAL or ACTIVE — there is no
  // "unlimited access" state (see prisma/schema.prisma). trialDays=0 means
  // "skip the trial, go straight to ACTIVE" — it does NOT mean unlimited, so
  // it still gets a concrete access-expiry date (default: 1 year), editable
  // immediately from the super-admin org page.
  const effectiveDays = trialDays > 0 ? trialDays : 365;
  const trialEndsAt = new Date(Date.now() + effectiveDays * 86_400_000);

  const org = await prisma.$transaction(async (tx) => {
    const created = await tx.organization.create({
      data: {
        name: organizationName,
        slug,
        plan: plan as OrganizationPlan,
        seatLimit,
        status: trialDays > 0 ? "TRIAL" : "ACTIVE",
        trialEndsAt,
        notes,
      },
    });

    await tx.user.create({
      data: {
        email: emailLower,
        name: directorName,
        password: hashed,
        role: UserRole.DIRECTOR,
        isActive: true,
        requirePasswordChange: true,
        organizationId: created.id,
      },
    });

    return created;
  });

  // Send welcome email outside the transaction (don't fail provisioning on email failure)
  try {
    await sendBuyerWelcomeEmail({
      to: emailLower,
      buyerName: directorName,
      organizationName,
      email: emailLower,
      tempPassword,
      trialDays: trialDays > 0 ? trialDays : undefined,
    });
  } catch (err) {
    logger.error("[SuperAdmin] Welcome email failed:", err);
  }

  return NextResponse.json({
    organization: org,
    // Return temp password so the super admin can read it back if email fails.
    tempPassword,
  });
}
