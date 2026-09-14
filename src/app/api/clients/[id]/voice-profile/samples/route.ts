import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireTenantUser } from "@/lib/auth/tenant";
import { requirePermission } from "@/lib/rbac/guard";

export const dynamic = "force-dynamic";

const profileModel = (prisma as unknown as {
  clientVoiceProfile: {
    upsert: (args: unknown) => Promise<unknown>;
    update: (args: unknown) => Promise<unknown>;
  };
  clientVoiceSample: {
    create: (args: unknown) => Promise<unknown>;
  };
  client: {
    findUnique: (args: unknown) => Promise<unknown>;
  };
}) as unknown as {
  clientVoiceProfile: {
    upsert: (args: unknown) => Promise<{ id: string; sampleCount: number }>;
    update: (args: unknown) => Promise<unknown>;
  };
  clientVoiceSample: {
    create: (args: unknown) => Promise<{ id: string }>;
  };
  client: {
    findUnique: (args: unknown) => Promise<{ id: string } | null>;
  };
};

const AddSampleSchema = z.object({
  title: z.string().max(160).optional(),
  content: z.string().min(20, "Paste at least a few sentences").max(20000),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const ctx = await requireTenantUser();
  if (ctx instanceof NextResponse) return ctx;

  const permError = requirePermission(ctx.role, "MANAGE_CLIENT_VOICE_PROFILE");
  if (permError) return permError;

  const { id: clientId } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = AddSampleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const client = await profileModel.client.findUnique({ where: { id: clientId } });
  if (!client) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  // Ensure profile exists (lazy create on first sample upload).
  const profile = await profileModel.clientVoiceProfile.upsert({
    where: { clientId },
    create: { clientId, sampleCount: 0 },
    update: {},
  });

  const sample = await profileModel.clientVoiceSample.create({
    data: {
      profileId: profile.id,
      title: parsed.data.title ?? null,
      content: parsed.data.content,
    },
  });

  await profileModel.clientVoiceProfile.update({
    where: { id: profile.id },
    data: { sampleCount: profile.sampleCount + 1 },
  });

  return NextResponse.json({ sample: { id: sample.id } });
}
