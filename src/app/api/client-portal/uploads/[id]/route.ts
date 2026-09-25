import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { deleteS3Object } from "@/lib/s3";
import { getClientAccountForUser } from "@/lib/client-portal/account";

// A client can withdraw a file they uploaded
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const account = await getClientAccountForUser(session.user.id);
    if (!account) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const { id } = await params;
    const asset = await prisma.asset.findFirst({
      where: {
        id,
        clientId: account.clientId,
        uploadedById: session.user.id,
        clientCategory: { not: null },
      },
    });
    if (!asset) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    try {
      await deleteS3Object(asset.s3Key);
    } catch (error) {
      console.error("[client-portal/uploads DELETE] s3", error);
    }
    await prisma.asset.delete({ where: { id: asset.id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[client-portal/uploads DELETE]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
