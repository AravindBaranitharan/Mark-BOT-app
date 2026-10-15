import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getTenantContext, type TenantContext } from "@/lib/auth/tenant";
import { canAccessClientData } from "@/lib/board/access";
import type { FeedbackSubjectType } from "./constants";

/**
 * Staff access to a client's feedback record, for both reading and writing: whoever
 * passes the client-data rule (Directors and PMs see all clients, others must be
 * assigned) and is not a CLIENT account.
 */
export async function requireFeedbackAccess(
  clientId: string,
): Promise<{ ctx: TenantContext } | { error: NextResponse }> {
  const ctx = await getTenantContext();
  if (!ctx) {
    return { error: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }) };
  }
  if (ctx.role === UserRole.CLIENT) {
    return {
      error: NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 }),
    };
  }
  if (!(await canAccessClientData(ctx.userId, ctx.role, clientId))) {
    return { error: NextResponse.json({ success: false, error: "Client not found" }, { status: 404 }) };
  }
  return { ctx };
}

/**
 * True when the topic / script / reel belongs to THIS client (lookups are tenant-scoped too).
 * A "script" is a standalone Script row of the client, or the script text of one of the
 * client's monthly topics (those live on ClientTopic, so the topic id is accepted too).
 */
export async function subjectBelongsToClient(
  subjectType: FeedbackSubjectType,
  subjectId: string,
  clientId: string,
): Promise<boolean> {
  switch (subjectType) {
    case "topic":
      return (await prisma.clientTopic.findFirst({ where: { id: subjectId, clientId }, select: { id: true } })) != null;
    case "reel":
      return (await prisma.reel.findFirst({ where: { id: subjectId, clientId }, select: { id: true } })) != null;
    case "script": {
      const script = await prisma.script.findFirst({ where: { id: subjectId, clientId }, select: { id: true } });
      if (script) return true;
      return (await prisma.clientTopic.findFirst({ where: { id: subjectId, clientId }, select: { id: true } })) != null;
    }
  }
}
