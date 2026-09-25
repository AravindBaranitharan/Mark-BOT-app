import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { getClientAccountForUser } from "@/lib/client-portal/account";
import { notifyClientTeam } from "@/lib/notifications/notify";

const contactSchema = z.object({
  name: z.string().trim().min(1, "Contact name is required").max(100),
  designation: z.string().trim().max(100).nullish(),
  phone: z.string().trim().max(30).nullish(),
  email: z
    .union([z.string().trim().email("Enter a valid email"), z.literal("")])
    .nullish(),
});

const updateSchema = z.object({
  contacts: z.array(contactSchema).min(1, "Keep at least one contact").max(10),
});

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const account = await getClientAccountForUser(session.user.id);
    if (!account) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const client = await prisma.client.findUnique({
      where: { id: account.clientId },
      select: {
        name: true,
        company: true,
        email: true,
        phone: true,
        address: true,
        pointsOfContact: true,
      },
    });

    return NextResponse.json({
      account: { email: account.email },
      client: {
        ...client,
        pointsOfContact: Array.isArray(client?.pointsOfContact)
          ? client.pointsOfContact
          : [],
      },
    });
  } catch (error) {
    console.error("[client-portal/profile GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT the full list of points of contact
export async function PUT(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const account = await getClientAccountForUser(session.user.id);
    if (!account) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const parsed = updateSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid contacts" },
        { status: 400 },
      );
    }

    const pointsOfContact = parsed.data.contacts.map((c) => ({
      name: c.name,
      designation: c.designation || null,
      phone: c.phone || null,
      email: c.email || null,
    }));

    await prisma.client.update({
      where: { id: account.clientId },
      data: { pointsOfContact },
    });

    await notifyClientTeam(account.clientId, {
      type: "COMMENT_ADDED",
      title: "Client updated contacts",
      message: `${account.client.name} updated their points of contact`,
    });

    return NextResponse.json({ pointsOfContact });
  } catch (error) {
    console.error("[client-portal/profile PUT]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
