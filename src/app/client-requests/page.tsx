"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  File as FileGlyph,
  FileAudio,
  FileImage,
  FileVideo,
  Inbox,
  MessageSquare,
  Upload,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Tab = "approvals" | "reschedules" | "comments" | "uploads";
const TABS: { id: Tab; label: string; icon: typeof Inbox }[] = [
  { id: "reschedules", label: "Reschedules", icon: CalendarClock },
  { id: "approvals", label: "Approvals", icon: CheckCircle2 },
  { id: "comments", label: "Comments", icon: MessageSquare },
  { id: "uploads", label: "Uploads", icon: Upload },
];

interface Counts {
  reschedules: number;
  approvals: number;
  comments: number;
  uploads: number;
}

interface RescheduleItem {
  id: string;
  shootId: string;
  clientId: string;
  originalDate: string;
  requestedDate: string;
  reason: string | null;
  status: "pending" | "accepted" | "declined";
  responseNote: string | null;
  resolvedAt: string | null;
  resolvedByName?: string | null;
  createdAt: string;
  client: { id: string; name: string; company: string | null };
  shoot: {
    id: string;
    title: string;
    date: string;
    status: string;
    duration: string | null;
    timeSlot: string | null;
  };
}

interface ApprovalItem {
  kind: "reel" | "script" | "topic";
  id: string;
  title: string;
  clientId: string | null;
  clientName: string | null;
  status: string | null;
  note: string | null;
  at: string | null;
  href: string;
}

interface CommentItem {
  id: string;
  reelId: string;
  content: string;
  isClientComment: boolean;
  staffSeenAt: string | null;
  createdAt: string;
  author: { id: string; name: string };
}

interface CommentThread {
  reelId: string;
  clientId: string;
  clientName: string | null;
  reelTitle: string;
  comments: CommentItem[];
}

interface UploadItem {
  id: string;
  name: string;
  description: string | null;
  type: string;
  fileSize: number;
  clientCategory: string | null;
  createdAt: string;
  client: { id: string; name: string } | null;
  uploadedBy: { id: string; name: string };
}

const card = "bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] overflow-hidden";

// Requested dates come from a date-only picker (stored as UTC midnight), so they
// are shown and sent in UTC to avoid an off-by-one day.
const fmtRequested = (d: string) =>
  new Date(d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const fmtDateTime = (d: string) =>
  `${new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${new Date(
    d,
  ).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function timeAgo(d: string): string {
  const mins = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return fmtDate(d);
}

function FileTypeIcon({ type }: { type: string }) {
  const cls = "h-5 w-5";
  if (type === "video") return <FileVideo className={`${cls} text-blue-500`} />;
  if (type === "image") return <FileImage className={`${cls} text-emerald-500`} />;
  if (type === "audio") return <FileAudio className={`${cls} text-purple-500`} />;
  return <FileGlyph className={`${cls} text-gray-400`} />;
}

function EmptyState({ icon: Icon, title, hint }: { icon: typeof Inbox; title: string; hint: string }) {
  return (
    <div className="p-14 text-center">
      <Icon className="h-9 w-9 mx-auto mb-3 text-[#454745]" />
      <p className="text-[#0E0F0C] font-medium">{title}</p>
      <p className="text-sm text-[#454745] mt-1">{hint}</p>
    </div>
  );
}

function ClientRequestsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: Tab = TABS.some((t) => t.id === tabParam) ? (tabParam as Tab) : "reschedules";

  const [counts, setCounts] = useState<Counts>({ reschedules: 0, approvals: 0, comments: 0, uploads: 0 });
  const [data, setData] = useState<any>(null);
  const [loadedTab, setLoadedTab] = useState<Tab | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (which: Tab) => {
    try {
      const res = await fetch(`/api/client-requests?tab=${which}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Could not load client requests");
        return;
      }
      setError(null);
      setCounts(json.counts);
      setData(json.data);
      setLoadedTab(json.tab);
    } catch {
      setError("Could not load client requests");
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    load(tab);
  }, [tab, load]);

  // Reload the current tab and tell the sidebar badge to refresh
  const refresh = useCallback(async () => {
    await load(tab);
    window.dispatchEvent(new Event("client-requests-updated"));
  }, [load, tab]);

  const selectTab = (t: string) => {
    if (t === tab) return;
    router.replace(`/client-requests?tab=${t}`, { scroll: false });
  };

  const ready = loadedTab === tab && data;

  return (
    <DashboardLayout loading={initialLoading}>
      <div className="space-y-6 max-w-5xl">
        <div>
          <h1 className="text-2xl font-bold text-[#0E0F0C]">Client Requests</h1>
          <p className="text-sm text-[#454745] mt-0.5">
            Approvals, reschedules, comments and files sent by your clients
          </p>
        </div>

        <Tabs value={tab} onValueChange={selectTab}>
          <TabsList>
            {TABS.map(({ id, label, icon: Icon }) => {
              const n = counts[id];
              return (
                <TabsTrigger key={id} value={id} className="gap-2">
                  <Icon className="h-4 w-4" />
                  {label}
                  {n > 0 && (
                    <span className="min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 bg-[#9FE870] text-[#163300] data-[state=inactive]:bg-[#163300] data-[state=inactive]:text-white">
                      {n > 99 ? "99+" : n}
                    </span>
                  )}
                </TabsTrigger>
              );
            })}
          </TabsList>

          <div className="mt-4 space-y-6">
            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm px-4 py-3">
                {error}
              </div>
            )}

            {!ready && !error && (
              <div className={`${card} p-14 text-center text-sm text-[#454745]`}>Loading…</div>
            )}

            {ready && (
              <>
                <TabsContent value="reschedules" className="mt-0">
                  <ReschedulesTab pending={data.pending} resolved={data.resolved} onChanged={refresh} />
                </TabsContent>
                <TabsContent value="approvals" className="mt-0">
                  <ApprovalsTab changesRequested={data.changesRequested} approved={data.approved} />
                </TabsContent>
                <TabsContent value="comments" className="mt-0">
                  <CommentsTab threads={data.threads} onChanged={refresh} />
                </TabsContent>
                <TabsContent value="uploads" className="mt-0">
                  <UploadsTab uploads={data.uploads} />
                </TabsContent>
              </>
            )}
          </div>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}

// ---------------------------------------------------------------- Reschedules

function ReschedulesTab({
  pending,
  resolved,
  onChanged,
}: {
  pending: RescheduleItem[];
  resolved: RescheduleItem[];
  onChanged: () => Promise<void>;
}) {
  const [target, setTarget] = useState<{ item: RescheduleItem; mode: "accept" | "decline" } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const open = (item: RescheduleItem, mode: "accept" | "decline") => {
    setTarget({ item, mode });
    setNote("");
  };

  async function resolve(item: RescheduleItem, decision: "accepted" | "declined") {
    const res = await fetch(`/api/client-requests/reschedules/${item.id}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, note: note.trim() || undefined }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Could not update the request");
  }

  async function submit() {
    if (!target) return;
    const { item, mode } = target;
    setBusy(true);
    try {
      if (mode === "accept") {
        // The postpone route parses date-only strings as a local calendar date
        const newDate = new Date(item.requestedDate).toISOString().slice(0, 10);
        const body: Record<string, unknown> = { newDate };
        if (item.shoot.duration === "full" || item.shoot.duration === "half") {
          body.duration = item.shoot.duration;
        }
        if (item.shoot.timeSlot === "forenoon" || item.shoot.timeSlot === "afternoon") {
          body.timeSlot = item.shoot.timeSlot;
        }
        const res = await fetch(`/api/shoots/${item.shootId}/postpone`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false) {
          toast.error(json.error || "Could not reschedule the shoot");
          return;
        }
        // The postpone route closes the request itself
        toast.success("Shoot rescheduled and request accepted");
      } else {
        await resolve(item, "declined");
        toast.success("Request declined and client notified");
      }
      setTarget(null);
      await onChanged();
    } catch (err: any) {
      toast.error(err.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#0E0F0C]">Pending</h2>
        <div className={card}>
          {pending.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No pending reschedule requests"
              hint="When a client asks to move a shoot, it will show up here"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Shoot</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Current date</TableHead>
                  <TableHead>Requested date</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pending.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.shoot.title}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {r.client.name}
                      {r.client.company ? ` · ${r.client.company}` : ""}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{fmtDate(r.shoot.date)}</TableCell>
                    <TableCell className="font-medium text-[#163300]">
                      {fmtRequested(r.requestedDate)}
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-[220px] truncate" title={r.reason || ""}>
                      {r.reason || "—"}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" onClick={() => open(r, "accept")}>
                          Accept &amp; reschedule
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => open(r, "decline")}
                          className="border-red-200 text-red-600 hover:bg-red-50"
                        >
                          Decline
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#0E0F0C]">Resolved</h2>
        <div className={card}>
          {resolved.length === 0 ? (
            <p className="text-sm text-[#454745] p-5">Nothing resolved yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Shoot</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Moved</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead>Resolved</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {resolved.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.shoot.title}</TableCell>
                    <TableCell className="text-muted-foreground">{r.client.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {fmtDate(r.originalDate)} → {fmtRequested(r.requestedDate)}
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-[200px] truncate" title={r.responseNote || ""}>
                      {r.responseNote || "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {r.resolvedAt ? fmtDateTime(r.resolvedAt) : "—"}
                      {r.resolvedByName ? ` by ${r.resolvedByName}` : ""}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge
                        className={`border-0 text-xs ${
                          r.status === "accepted"
                            ? "bg-[#9FE870]/30 text-[#163300]"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {r.status === "accepted" ? "Accepted" : "Declined"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </section>

      <Dialog open={!!target} onOpenChange={(o) => !o && !busy && setTarget(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          {target && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {target.mode === "accept" ? "Accept & reschedule" : "Decline request"}
                </DialogTitle>
                <DialogDescription>
                  {target.mode === "accept"
                    ? `"${target.item.shoot.title}" will move from ${fmtDate(target.item.shoot.date)} to ${fmtRequested(target.item.requestedDate)}. The original shoot is marked cancelled and a new one is created.`
                    : `${target.item.client.name} will be notified that "${target.item.shoot.title}" stays on ${fmtDate(target.item.shoot.date)}.`}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <label htmlFor="resolve-note" className="text-sm font-medium text-[#454745]">
                  Note to client (optional)
                </label>
                <Textarea
                  id="resolve-note"
                  rows={3}
                  value={note}
                  maxLength={1000}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    target.mode === "decline"
                      ? "Explain why this date does not work..."
                      : "Anything the client should know..."
                  }
                  className="rounded-xl resize-none"
                />
              </div>
              <DialogFooter className="gap-2">
                <Button variant="outline" className="rounded-xl" disabled={busy} onClick={() => setTarget(null)}>
                  Cancel
                </Button>
                <Button
                  disabled={busy}
                  onClick={submit}
                  className={`rounded-xl text-white ${
                    target.mode === "accept"
                      ? "bg-[#163300] hover:bg-[#163300]/90"
                      : "bg-red-600 hover:bg-red-700"
                  }`}
                >
                  {busy ? "Saving…" : target.mode === "accept" ? "Accept & reschedule" : "Decline"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ------------------------------------------------------------------ Approvals

const KIND_LABEL: Record<ApprovalItem["kind"], string> = {
  reel: "Reel",
  script: "Script",
  topic: "Topic",
};

function ApprovalsTab({
  changesRequested,
  approved,
}: {
  changesRequested: ApprovalItem[];
  approved: ApprovalItem[];
}) {
  const actionLabel = (i: ApprovalItem) =>
    i.kind === "script" ? "Open scripts" : "Open client";

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#0E0F0C]">Changes requested</h2>
        <div className={card}>
          {changesRequested.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No changes requested"
              hint="Feedback from clients on reels, scripts and topics appears here"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kind</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {changesRequested.map((i) => (
                  <TableRow key={`${i.kind}-${i.id}`}>
                    <TableCell>
                      <Badge className="bg-amber-100 text-amber-700 border-0 text-xs">
                        {KIND_LABEL[i.kind]}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium max-w-[220px] truncate" title={i.title}>
                      {i.title}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{i.clientName}</TableCell>
                    <TableCell className="text-muted-foreground max-w-[240px] truncate" title={i.note || ""}>
                      {i.note || "No note left by the client."}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{i.at ? timeAgo(i.at) : "—"}</TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="outline" size="sm">
                        <Link href={i.href}>
                          <ExternalLink className="h-4 w-4 mr-1.5" />
                          {actionLabel(i)}
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#0E0F0C]">Recently approved</h2>
        <div className={card}>
          {approved.length === 0 ? (
            <p className="text-sm text-[#454745] p-5">Nothing approved yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kind</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {approved.map((i) => (
                  <TableRow key={`${i.kind}-${i.id}`}>
                    <TableCell>
                      <Badge className="bg-[#9FE870]/30 text-[#163300] border-0 text-xs">
                        {KIND_LABEL[i.kind]}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium max-w-[240px] truncate" title={i.title}>
                      {i.title}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{i.clientName}</TableCell>
                    <TableCell className="text-muted-foreground">{i.at ? fmtDate(i.at) : "—"}</TableCell>
                    <TableCell className="text-right">
                      <Link href={i.href} className="text-sm text-[#163300] font-medium hover:underline">
                        {actionLabel(i)}
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------- Comments

function CommentsTab({
  threads,
  onChanged,
}: {
  threads: CommentThread[];
  onChanged: () => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyReel, setBusyReel] = useState<string | null>(null);

  async function markSeen(reelId: string, silent = false) {
    const res = await fetch("/api/client-requests/comments/seen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reelIds: [reelId] }),
    });
    if (!res.ok) throw new Error("Could not mark as seen");
    if (!silent) toast.success("Marked as seen");
  }

  async function handleSeen(reelId: string) {
    setBusyReel(reelId);
    try {
      await markSeen(reelId);
      await onChanged();
    } catch (err: any) {
      toast.error(err.message || "Something went wrong");
    } finally {
      setBusyReel(null);
    }
  }

  async function handleReply(reelId: string) {
    const content = (drafts[reelId] || "").trim();
    if (!content) return;
    setBusyReel(reelId);
    try {
      const res = await fetch(`/api/client-portal/content/${reelId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Could not send reply");
        return;
      }
      // Replying also counts as having seen the thread
      await markSeen(reelId, true).catch(() => undefined);
      setDrafts((d) => ({ ...d, [reelId]: "" }));
      toast.success("Reply sent");
      await onChanged();
    } catch (err: any) {
      toast.error(err.message || "Something went wrong");
    } finally {
      setBusyReel(null);
    }
  }

  if (threads.length === 0) {
    return (
      <div className={card}>
        <EmptyState
          icon={MessageSquare}
          title="No unread client comments"
          hint="New comments on reels will show up here until you reply or mark them seen"
        />
      </div>
    );
  }

  return (
    <Table className={card}>
      <TableHeader>
        <TableRow>
          <TableHead className="w-[220px]">Reel</TableHead>
          <TableHead>Conversation</TableHead>
          <TableHead className="w-[280px] text-right">Reply</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {threads.map((t) => (
          <TableRow key={t.reelId} className="align-top">
            <TableCell>
              <p className="text-xs text-[#454745]">{t.clientName}</p>
              <p className="font-medium text-[#0E0F0C] break-words">{t.reelTitle}</p>
              <Button asChild variant="ghost" size="sm" className="mt-1 -ml-2 text-[#163300]">
                <Link href={`/clients/${t.clientId}`}>
                  <ExternalLink className="h-4 w-4 mr-1.5" />
                  Open client
                </Link>
              </Button>
            </TableCell>
            <TableCell>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {t.comments.map((c) => {
                  const unseen = c.isClientComment && !c.staffSeenAt;
                  return (
                    <div
                      key={c.id}
                      className={`rounded-xl px-3 py-2 text-sm ${
                        c.isClientComment
                          ? unseen
                            ? "bg-[#9FE870]/20 border border-[#9FE870]/50"
                            : "bg-[rgba(14,15,12,0.04)]"
                          : "bg-blue-50 ml-6"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="text-xs font-medium text-[#0E0F0C]">
                          {c.isClientComment ? c.author.name || t.clientName : `${c.author.name} (staff)`}
                        </span>
                        <span className="text-[11px] text-[#454745]">{fmtDateTime(c.createdAt)}</span>
                      </div>
                      <p className="text-[#0E0F0C] whitespace-pre-wrap break-words">{c.content}</p>
                    </div>
                  );
                })}
              </div>
            </TableCell>
            <TableCell>
              <div className="space-y-2">
                <Textarea
                  rows={2}
                  placeholder="Write a reply..."
                  value={drafts[t.reelId] || ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [t.reelId]: e.target.value }))}
                  disabled={busyReel === t.reelId}
                  className="rounded-xl resize-none"
                />
                <div className="flex flex-wrap gap-2 justify-end">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busyReel === t.reelId}
                    onClick={() => handleSeen(t.reelId)}
                  >
                    Mark as seen
                  </Button>
                  <Button
                    size="sm"
                    disabled={busyReel === t.reelId || !(drafts[t.reelId] || "").trim()}
                    onClick={() => handleReply(t.reelId)}
                  >
                    Send reply
                  </Button>
                </div>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// -------------------------------------------------------------------- Uploads

function UploadsTab({ uploads }: { uploads: UploadItem[] }) {
  async function download(id: string) {
    try {
      const res = await fetch(`/api/assets/${id}/download?t=${Date.now()}`, { cache: "no-store" });
      const json = await res.json();
      if (json.success && json.url) {
        const a = document.createElement("a");
        a.href = json.url;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        toast.error("Failed to get download link");
      }
    } catch {
      toast.error("Download failed");
    }
  }

  return (
    <div className={card}>
      {uploads.length === 0 ? (
        <EmptyState
          icon={Upload}
          title="No client uploads yet"
          hint="Brand assets and references your clients upload will appear here"
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>File</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {uploads.map((u) => (
              <TableRow key={u.id}>
                <TableCell>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileTypeIcon type={u.type} />
                    <div className="min-w-0">
                      <p className="font-medium truncate">{u.name}</p>
                      {u.description && (
                        <p className="text-xs text-muted-foreground truncate" title={u.description}>
                          {u.description}
                        </p>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge className="bg-blue-50 text-blue-700 border-0 text-[10px] font-semibold">
                    {u.clientCategory === "brand_asset" ? "Brand asset" : "Reference"}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">{u.client?.name || "Unknown client"}</TableCell>
                <TableCell className="text-muted-foreground">{formatBytes(u.fileSize)}</TableCell>
                <TableCell className="text-muted-foreground">{fmtDateTime(u.createdAt)}</TableCell>
                <TableCell className="text-right">
                  <Button variant="outline" size="sm" onClick={() => download(u.id)}>
                    <Download className="h-4 w-4 mr-1.5" />
                    Download
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

export default function ClientRequestsPage() {
  return (
    <Suspense fallback={<DashboardLayout loading>{null}</DashboardLayout>}>
      <ClientRequestsContent />
    </Suspense>
  );
}
