import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";

export interface PostingRecordAccess {
  userId: string;
  role: UserRole;
  record: {
    id: string;
    clientId: string;
    status: string;
    scheduledDate: Date;
    platform: string | null;
    scheduledTime: string | null;
    caption: string | null;
    hashtags: string | null;
    thumbnailAssetId: string | null;
    client: { id: string; name: string };
  };
}

/**
 * Gate for the posting-details endpoints. Writers follow the rule of
 * POST /api/posting-records/[id]/status: Directors and PMs, or any member of a
 * social-media-marketing team. Readers are the four staff roles (Director, PM, team manager, team member).
 * The record must belong to a client of the caller's organization (the client
 * lookup is tenant-scoped; posting records have no organizationId of their own).
 */
export async function requirePostingRecordAccess(
  recordId: string,
  mode: "read" | "write",
): Promise<PostingRecordAccess | { error: NextResponse }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }) };
  }
  const role = session.user.role as UserRole;
  // Staff who work with clients; UNASSIGNED, ACCOUNTANT, SUPER_ADMIN and CLIENT are out
  const STAFF_ROLES: UserRole[] = [
    UserRole.DIRECTOR,
    UserRole.PROJECT_MANAGER,
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ];
  if (!STAFF_ROLES.includes(role)) {
    return {
      error: NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 }),
    };
  }

  if (mode === "write" && !hasPermission(role, "UPDATE_POSTING_RECORD_STATUS")) {
    const membership = await prisma.teamMembership.findFirst({
      where: {
        userId: session.user.id,
        team: { description: { contains: "[TYPE:social-media-marketing]" } },
      },
      select: { id: true },
    });
    if (!membership) {
      return {
        error: NextResponse.json(
          { success: false, error: "Only social media managers can edit posting details" },
          { status: 403 },
        ),
      };
    }
  }

  const record = await prisma.clientPostingRecord.findUnique({
    where: { id: recordId },
    select: {
      id: true,
      clientId: true,
      status: true,
      scheduledDate: true,
      platform: true,
      scheduledTime: true,
      caption: true,
      hashtags: true,
      thumbnailAssetId: true,
    },
  });
  const client = record
    ? await prisma.client.findFirst({
        where: { id: record.clientId },
        select: { id: true, name: true },
      })
    : null;
  if (!record || !client) {
    return {
      error: NextResponse.json({ success: false, error: "Posting record not found" }, { status: 404 }),
    };
  }

  return { userId: session.user.id, role, record: { ...record, client } };
}
