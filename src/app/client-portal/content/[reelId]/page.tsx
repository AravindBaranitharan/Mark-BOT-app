"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useEffect, useState, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ApprovalActions } from "@/components/client-portal/approval-actions";
import {
  ArrowLeft,
  ExternalLink,
  Send,
  Calendar,
  User,
  Video,
  CheckCircle2,
  Clock,
  Film,
  Star,
  Play,
} from "lucide-react";
import { toast } from "sonner";

interface Comment {
  id: string;
  content: string;
  isClientComment: boolean;
  createdAt: string;
  author: { id: string; name: string; role: string; avatar: string | null; position: string | null };
}

interface ReelDetail {
  id: string;
  topics: string | null;
  topic: { id: string; name: string } | null;
  videoStatus: string | null;
  clientApprovalStatus: string | null;
  clientApprovalNote: string | null;
  writersName: string | null;
  videoEditor: string | null;
  qc: string | null;
  postedBy: string | null;
  postedDate: string | null;
  deliveredDate: string | null;
  completedDate: string | null;
  link: string | null;
  videoAssetId: string | null;
  shootDate: string | null;
  shoot: { id: string; title: string; date: string; location: string } | null;
  contentComments: Comment[];
}

const STAGES = [
  { key: "not_started", label: "Scripting", icon: Star },
  { key: "in_editing",  label: "Editing",   icon: Film },
  { key: "in_qc",       label: "In QC",     icon: Clock },
  { key: "stashed",     label: "Ready",     icon: CheckCircle2 },
  { key: "delivered",   label: "Delivered", icon: Video },
  { key: "posted",      label: "Posted",    icon: CheckCircle2 },
];

function getStageIndex(status: string | null) {
  if (!status) return 0;
  const normalized = status.toLowerCase();
  if (normalized === "posted" || normalized === "completed") return 5;
  if (normalized === "delivered") return 4;
  if (normalized === "stashed") return 3;
  if (normalized === "in_qc") return 2;
  if (normalized === "in_editing") return 1;
  return 0;
}

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  posted:      { label: "Posted",      color: "bg-[#9FE870] text-[#163300]" },
  Posted:      { label: "Posted",      color: "bg-[#9FE870] text-[#163300]" },
  completed:   { label: "Completed",   color: "bg-[#9FE870] text-[#163300]" },
  delivered:   { label: "Delivered",   color: "bg-blue-100 text-blue-700" },
  in_qc:       { label: "In QC",       color: "bg-purple-100 text-purple-700" },
  in_editing:  { label: "In Editing",  color: "bg-amber-100 text-amber-700" },
  stashed:     { label: "Ready",       color: "bg-cyan-100 text-cyan-700" },
  not_started: { label: "Not Started", color: "bg-gray-100 text-gray-500" },
};

function statusConfig(s: string | null) {
  if (!s) return { label: "Pending", color: "bg-gray-100 text-gray-500" };
  return STATUS_CONFIG[s] || { label: s, color: "bg-gray-100 text-gray-500" };
}

export default function ReelDetailPage() {
  const params = useParams();
  const router = useRouter();
  const reelId = params.reelId as string;

  const [reel, setReel] = useState<ReelDetail | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!reelId) return;
    // Fetch reel detail from content list API (filter by ID)
    Promise.all([
      fetch(`/api/client-portal/content/${reelId}/comments`).then((r) => r.json()),
    ])
      .then(([commentsData]) => {
        setComments(commentsData.comments || []);
      })
      .catch(console.error);

    // Fetch reel info from content list
    fetch("/api/client-portal/content")
      .then((r) => r.json())
      .then((d) => {
        const found = d.reels?.find((r: ReelDetail) => r.id === reelId);
        if (found) setReel(found);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [reelId]);

  const handleWatchVideo = async () => {
    if (!reelId) return;
    try {
      const res = await fetch(`/api/client-portal/content/${reelId}/video`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.url) {
        toast.error("Could not open the video");
        return;
      }
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("Could not open the video");
    }
  };

  const handleSubmitComment = async () => {
    if (!commentText.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/client-portal/content/${reelId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: commentText.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        setComments((prev) => [...prev, data.comment]);
        setCommentText("");
      }
    } catch (error) {
      console.error(error);
    } finally {
      setSubmitting(false);
    }
  };

  const currentStage = getStageIndex(reel?.videoStatus || null);
  const cfg = statusConfig(reel?.videoStatus || null);
  const topicName = reel?.topic?.name || reel?.topics || "Untitled Video";

  return (
    <DashboardLayout loading={loading}>
      <div className="max-w-4xl mx-auto space-y-5 p-1">
        {/* Back */}
        <button
          onClick={() => router.back()}
          className="flex items-center gap-1.5 text-sm text-[#6A6C6A] hover:text-[#163300] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Content
        </button>

        {/* Title & status */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#0E0F0C]">{topicName}</h1>
            {reel?.shoot && (
              <p className="text-sm text-[#6A6C6A] mt-1">
                Shoot: {reel.shoot.title}
              </p>
            )}
          </div>
          <span className={`text-sm font-medium px-3 py-1 rounded-full flex-shrink-0 ${cfg.color}`}>
            {cfg.label}
          </span>
        </div>

        {/* Client approval (only once the video is ready for review) */}
        {reel && ["in_qc", "stashed", "completed", "delivered"].includes(reel.videoStatus || "") && (
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
            <h2 className="text-sm font-semibold text-[#0E0F0C] mb-3">Your Approval</h2>
            <ApprovalActions
              entityType="reel"
              id={reel.id}
              state={reel}
              onDecided={(n) => setReel({ ...reel, ...n })}
            />
          </div>
        )}

        {/* Progress timeline */}
        <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
          <h2 className="text-sm font-semibold text-[#0E0F0C] mb-4">Production Progress</h2>
          <div className="flex items-center gap-0">
            {STAGES.map((stage, i) => {
              const done = i <= currentStage;
              const active = i === currentStage;
              return (
                <div key={stage.key} className="flex items-center flex-1 min-w-0">
                  <div className="flex flex-col items-center min-w-0 flex-shrink-0">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                        active
                          ? "bg-[#163300] ring-4 ring-[#9FE870]/30"
                          : done
                          ? "bg-[#9FE870]"
                          : "bg-[rgba(14,15,12,0.08)]"
                      }`}
                    >
                      <stage.icon
                        className={`w-3.5 h-3.5 ${
                          active ? "text-[#9FE870]" : done ? "text-[#163300]" : "text-[#6A6C6A]"
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[10px] mt-1 font-medium whitespace-nowrap ${
                        active ? "text-[#163300]" : done ? "text-[#163300]" : "text-[#6A6C6A]"
                      }`}
                    >
                      {stage.label}
                    </span>
                  </div>
                  {i < STAGES.length - 1 && (
                    <div
                      className={`h-0.5 flex-1 mx-1 rounded-full transition-colors ${
                        i < currentStage ? "bg-[#9FE870]" : "bg-[rgba(14,15,12,0.08)]"
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Details */}
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0E0F0C]">Details</h2>
            {[
              { icon: Calendar, label: "Shoot Date", value: reel?.shoot?.date ? new Date(reel.shoot.date).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : reel?.shootDate ? new Date(reel.shootDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : null },
              { icon: User, label: "Writer", value: reel?.writersName },
              { icon: Film, label: "Editor", value: reel?.videoEditor },
              { icon: CheckCircle2, label: "QC", value: reel?.qc },
              { icon: Video, label: "Posted By", value: reel?.postedBy },
              { icon: Calendar, label: "Posted Date", value: reel?.postedDate ? new Date(reel.postedDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : null },
            ].map(({ icon: Icon, label, value }) =>
              value ? (
                <div key={label} className="flex items-start gap-2.5">
                  <Icon className="w-3.5 h-3.5 text-[#163300] mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-xs text-[#6A6C6A]">{label}</p>
                    <p className="text-sm font-medium text-[#0E0F0C]">{value}</p>
                  </div>
                </div>
              ) : null
            )}
            {reel?.videoAssetId ? (
              <button
                onClick={handleWatchVideo}
                className="flex items-center gap-2 text-sm font-medium text-[#163300] bg-[#9FE870] hover:bg-[#8DD860] px-3 py-2 rounded-xl transition-colors mt-2 w-full justify-center"
              >
                <Play className="w-3.5 h-3.5" /> Watch video
              </button>
            ) : (
              reel?.link && (
                <a
                  href={reel.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-sm font-medium text-[#163300] bg-[#9FE870] hover:bg-[#8DD860] px-3 py-2 rounded-xl transition-colors mt-2"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> View on Instagram
                </a>
              )
            )}
          </div>

          {/* Comments */}
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5 flex flex-col lg:col-span-2">
            <h2 className="text-sm font-semibold text-[#0E0F0C] mb-4">
              Comments & Suggestions
              {comments.length > 0 && (
                <span className="ml-2 text-xs font-normal text-[#6A6C6A]">({comments.length})</span>
              )}
            </h2>

            {/* Comment list */}
            <div className="flex-1 space-y-3 mb-4 max-h-72 overflow-y-auto">
              {comments.length === 0 ? (
                <p className="text-sm text-[#6A6C6A] text-center py-6">
                  No comments yet. Be the first to leave feedback!
                </p>
              ) : (
                comments.map((c) => (
                  <div
                    key={c.id}
                    className={`flex gap-3 ${c.isClientComment ? "flex-row-reverse" : "flex-row"}`}
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${
                        c.isClientComment ? "bg-[#9FE870]" : "bg-[rgba(22,51,0,0.08)]"
                      }`}
                    >
                      <span
                        className={`text-xs font-bold ${
                          c.isClientComment ? "text-[#163300]" : "text-[#163300]"
                        }`}
                      >
                        {c.author.name?.charAt(0) ?? "?"}
                      </span>
                    </div>
                    <div
                      className={`max-w-[75%] px-3 py-2 rounded-2xl text-sm ${
                        c.isClientComment
                          ? "bg-[#163300] text-white rounded-tr-sm"
                          : "bg-[rgba(22,51,0,0.06)] text-[#0E0F0C] rounded-tl-sm"
                      }`}
                    >
                      <p className={`text-[10px] font-semibold mb-0.5 ${c.isClientComment ? "text-[#9FE870]" : "text-[#163300]"}`}>
                        {c.isClientComment ? "You" : c.author.name}
                      </p>
                      <p className="leading-relaxed">{c.content}</p>
                      <p className={`text-[10px] mt-1 ${c.isClientComment ? "text-white/50" : "text-[#6A6C6A]"}`}>
                        {new Date(c.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Input */}
            <div className="flex gap-2 mt-auto">
              <textarea
                ref={textareaRef}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmitComment();
                  }
                }}
                placeholder="Add a comment or suggestion… (Enter to send)"
                rows={2}
                className="flex-1 text-sm rounded-xl border border-[rgba(14,15,12,0.15)] px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-[#9FE870] focus:border-[#9FE870] text-[#0E0F0C] placeholder:text-[#6A6C6A]"
                disabled={submitting}
              />
              <button
                onClick={handleSubmitComment}
                disabled={!commentText.trim() || submitting}
                className="self-end bg-[#163300] hover:bg-[#1e4700] disabled:opacity-40 disabled:cursor-not-allowed text-[#9FE870] w-9 h-9 rounded-xl flex items-center justify-center transition-colors flex-shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[10px] text-[#6A6C6A] mt-1.5">Your feedback is shared directly with the Mark Bot team.</p>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
