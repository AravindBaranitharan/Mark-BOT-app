import type { TopicPerson } from "@/lib/client-topics/constants";

export type StepKey = "script" | "shoot" | "reels";

export const STEPS: { key: StepKey; label: string }[] = [
  { key: "script", label: "Script" },
  { key: "shoot", label: "Shoot" },
  { key: "reels", label: "Reels" },
];

export interface FlowShoot {
  id: string;
  title: string;
  date: string;
  status: string;
  location?: string | null;
  duration?: string | null;
  timeSlot?: string | null;
}

export interface FlowReel {
  id: string;
  videoStatus: string | null;
  createdAt: string;
  videoAsset: {
    id: string;
    name: string;
    fileSize: number | null;
    mimeType: string | null;
  } | null;
}

export interface FlowTopic {
  id: string;
  clientId: string;
  month: string;
  name: string;
  description: string | null;
  status: string;
  type: string | null;
  script: string | null;
  scriptStatus: string;
  shootId: string | null;
  scriptWriter: TopicPerson | null;
  client: { id: string; name: string; teamId: string | null };
  shoot: FlowShoot | null;
  reels: FlowReel[];
}

export interface FlowPermissions {
  edit: boolean; // script text/status, linking a shoot
  bookShoot: boolean;
  uploadReel: boolean;
  deleteReel: boolean;
}

export type PatchTopic = (patch: Record<string, unknown>) => Promise<boolean>;

const pad = (n: number) => String(n).padStart(2, "0");

/** Local-calendar "YYYY-MM-DD", matching how the rest of the app shows shoot dates. */
export const toDateKey = (value: string | Date) => {
  const d = typeof value === "string" ? new Date(value) : value;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const formatShootDate = (value: string | Date) =>
  new Date(value).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export const formatShortDate = (value: string | Date) =>
  new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export const formatFileSize = (bytes: number | null | undefined) => {
  if (!bytes) return "";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
};

export const shootStatusLabel = (s: Pick<FlowShoot, "status" | "date">) => {
  const status = s.status?.toLowerCase() || "scheduled";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (status === "scheduled" && new Date(s.date) < today) return "Missed";
  return status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " ");
};
