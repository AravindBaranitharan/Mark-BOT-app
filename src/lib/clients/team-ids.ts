import { prisma } from "@/lib/db";

/** Every team a client belongs to: its primary team first, then its further teams. */
export async function clientTeamIds(clientId: string): Promise<string[]> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { teamId: true, extraTeams: { select: { teamId: true } } },
  });
  if (!client) return [];
  return [
    ...(client.teamId ? [client.teamId] : []),
    ...client.extraTeams.map((e) => e.teamId).filter((id) => id !== client.teamId),
  ];
}
