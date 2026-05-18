import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantUser } from "@/lib/auth/tenant";

export const dynamic = "force-dynamic";

const profileModel = (prisma as unknown as {
  clientVoiceProfile: {
    findUnique: (args: unknown) => Promise<unknown>;
  };
}).clientVoiceProfile;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const ctx = await requireTenantUser();
  if (ctx instanceof NextResponse) return ctx;

  const { id: clientId } = await params;

  const profile = (await profileModel.findUnique({
    where: { clientId },
    include: {
      samples: {
        orderBy: { createdAt: "desc" },
        select: { id: true, title: true, content: true, createdAt: true },
      },
    },
  })) as
    | {
        id: string;
        styleGuide: string | null;
        lastTrainedAt: Date | null;
        sampleCount: number;
        samples: Array<{ id: string; title: string | null; content: string; createdAt: Date }>;
      }
    | null;

  return NextResponse.json({ profile });
}
