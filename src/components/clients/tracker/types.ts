import type { TrackerSummary } from "@/lib/tracker/progress";

/** Response of GET /api/clients/[id]/tracker */
export type TrackerData = TrackerSummary & { client: { id: string; name: string } };
