import { prisma } from "@/lib/db";
import { dateToYmd, type OnboardingNoteDto } from "./constants";

interface NoteRow {
  id: string;
  meetingDate: Date;
  notes: string;
  createdById: string | null;
  updatedById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Turn rows into API objects, attaching author names (the model has no User relation). */
export async function serializeOnboardingNotes(rows: NoteRow[]): Promise<OnboardingNoteDto[]> {
  const ids = [
    ...new Set(
      rows.flatMap((r) => [r.createdById, r.updatedById]).filter((v): v is string => !!v),
    ),
  ];
  const users = ids.length
    ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  const byId = new Map(users.map((u) => [u.id, { id: u.id, name: u.name }]));
  return rows.map((r) => ({
    id: r.id,
    meetingDate: dateToYmd(r.meetingDate),
    notes: r.notes,
    createdBy: r.createdById ? (byId.get(r.createdById) ?? null) : null,
    updatedBy: r.updatedById ? (byId.get(r.updatedById) ?? null) : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}
