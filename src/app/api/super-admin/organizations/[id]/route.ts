import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/tenant";
import { OrganizationPlan, OrganizationStatus } from "@prisma/client";

const PatchSchema = z
  .object({
    name: z.string().min(2).max(120).optional(),
    status: z.enum(["TRIAL", "ACTIVE", "SUSPENDED", "CANCELLED"]).optional(),
    plan: z.enum(["STARTER", "PROFESSIONAL", "ENTERPRISE"]).optional(),
    seatLimit: z.number().int().min(1).max(1000).optional(),
    // Every org must always have an access-expiry date — no "unlimited"
    // state (see prisma/schema.prisma). Omit the field to leave it
    // unchanged; explicit null is rejected rather than silently clearing it.
    trialEndsAt: z.string().datetime().optional(),
    notes: z.string().max(500).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: "No fields provided" });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireSuperAdmin();
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;

  const org = await prisma.organization.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          users: true,
          clients: true,
          shoots: true,
          assets: true,
          invoices: true,
        },
      },
      users: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
        take: 100,
      },
    },
  });

  if (!org) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ organization: org });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireSuperAdmin();
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.status === "SUSPENDED") {
    data.suspendedAt = new Date();
  }
  if (parsed.data.status && parsed.data.status !== "SUSPENDED") {
    data.suspendedAt = null;
  }
  if (parsed.data.trialEndsAt) {
    data.trialEndsAt = new Date(parsed.data.trialEndsAt);
  }

  const org = await prisma.organization.update({
    where: { id },
    data: data as {
      name?: string;
      status?: OrganizationStatus;
      plan?: OrganizationPlan;
      seatLimit?: number;
      trialEndsAt?: Date;
      suspendedAt?: Date | null;
      notes?: string | null;
    },
  });

  return NextResponse.json({ organization: org });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireSuperAdmin();
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;

  // Soft-delete by marking CANCELLED. Hard delete cascades and is unrecoverable.
  const org = await prisma.organization.update({
    where: { id },
    data: { status: "CANCELLED", suspendedAt: new Date() },
  });

  return NextResponse.json({ organization: org });
}
