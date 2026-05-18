"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, Sparkles, Loader2, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { DashboardLayout } from "@/components/layout/dashboard-layout";

type Sample = {
  id: string;
  title: string | null;
  content: string;
  createdAt: string;
};

type Profile = {
  id: string;
  styleGuide: string | null;
  lastTrainedAt: string | null;
  sampleCount: number;
  samples: Sample[];
};

export default function ClientVoiceProfilePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [clientName, setClientName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [training, setTraining] = useState(false);

  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [clientRes, profileRes] = await Promise.all([
        fetch(`/api/clients/${id}`),
        fetch(`/api/clients/${id}/voice-profile`),
      ]);
      if (clientRes.ok) {
        const data = await clientRes.json();
        setClientName(data?.data?.name || data?.name || "");
      }
      if (profileRes.ok) {
        const data = await profileRes.json();
        setProfile(data.profile);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function addSample() {
    if (draftContent.trim().length < 20) {
      toast.error("Paste at least a few sentences");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${id}/voice-profile/samples`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: draftTitle.trim() || undefined,
          content: draftContent.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not save sample");
        return;
      }
      toast.success("Sample added");
      setDraftTitle("");
      setDraftContent("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function train() {
    setTraining(true);
    try {
      const res = await fetch(`/api/clients/${id}/voice-profile/train`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not analyze voice");
        return;
      }
      toast.success("Voice analyzed");
      await load();
    } finally {
      setTraining(false);
    }
  }

  const sampleCount = profile?.samples.length ?? 0;
  const canTrain = sampleCount >= 1;
  const hasStyleGuide = Boolean(profile?.styleGuide);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <button
          onClick={() => router.push(`/clients/${id}`)}
          className="inline-flex items-center gap-1.5 text-sm text-[#6A6C6A] hover:text-[#0E0F0C]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to client
        </button>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-semibold tracking-tight text-[#0E0F0C]">
                Voice profile
              </h1>
              {hasStyleGuide && (
                <Badge className="bg-emerald-100 text-emerald-800">Trained</Badge>
              )}
            </div>
            <p className="mt-1 text-sm text-[#6A6C6A]">
              {clientName
                ? `Teach the AI how ${clientName} talks. Upload a few of their scripts and click Analyze — future generations will follow their voice.`
                : "Teach the AI this creator's voice."}
            </p>
          </div>
          <Button
            onClick={train}
            disabled={!canTrain || training}
            className="bg-[#163300] text-[#9FE870] hover:bg-[#1f4500]"
          >
            {training ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Analyzing…
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" />{" "}
                {hasStyleGuide ? "Re-analyze voice" : "Analyze voice"}
              </>
            )}
          </Button>
        </div>

        {loading ? (
          <p className="text-sm text-[#6A6C6A]">Loading…</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {/* LEFT: upload + samples */}
            <section className="rounded-xl border border-[rgba(14,15,12,0.08)] bg-white p-5 space-y-4">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#9ca3af]">
                Add a sample script
              </h2>
              <div className="space-y-2">
                <Input
                  placeholder="Optional title (e.g. Diwali reel Oct 2025)"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  disabled={busy}
                />
                <Textarea
                  placeholder="Paste a script transcript the way this creator actually speaks it…"
                  rows={8}
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  disabled={busy}
                />
                <div className="flex justify-end">
                  <Button onClick={addSample} disabled={busy}>
                    {busy ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…
                      </>
                    ) : (
                      "Add sample"
                    )}
                  </Button>
                </div>
              </div>

              <div className="pt-4 border-t border-[rgba(14,15,12,0.06)]">
                <p className="text-xs uppercase tracking-wider text-[#9ca3af] mb-2">
                  Samples ({sampleCount})
                </p>
                {sampleCount === 0 ? (
                  <p className="text-sm text-[#6A6C6A]">
                    No samples yet. Add at least one to analyze voice.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {profile?.samples.map((s) => (
                      <li
                        key={s.id}
                        className="rounded-md border border-[rgba(14,15,12,0.06)] p-3 text-sm"
                      >
                        <div className="flex items-center gap-2 text-[#0E0F0C] font-medium">
                          <FileText className="h-4 w-4 text-[#6A6C6A]" />
                          {s.title || "Untitled sample"}
                        </div>
                        <p className="text-xs text-[#9ca3af] mt-1">
                          {new Date(s.createdAt).toLocaleString()} ·{" "}
                          {s.content.length} chars
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* RIGHT: extracted style guide */}
            <section className="rounded-xl border border-[rgba(14,15,12,0.08)] bg-white p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#9ca3af]">
                Extracted style guide
              </h2>
              {hasStyleGuide ? (
                <div className="mt-3 space-y-3">
                  <p className="text-xs text-[#9ca3af]">
                    Last analyzed{" "}
                    {profile?.lastTrainedAt
                      ? new Date(profile.lastTrainedAt).toLocaleString()
                      : ""}
                  </p>
                  <pre className="whitespace-pre-wrap text-sm text-[#0E0F0C] leading-relaxed font-sans">
                    {profile?.styleGuide}
                  </pre>
                </div>
              ) : (
                <div className="mt-6 text-center text-sm text-[#6A6C6A]">
                  <Sparkles className="mx-auto h-8 w-8 text-[#9ca3af] mb-2" />
                  <p>
                    Add at least one sample, then click <b>Analyze voice</b>.
                  </p>
                  <p className="mt-1 text-xs">
                    The extracted style will be auto-applied whenever you pick
                    this client in the AI Script Generator.
                  </p>
                </div>
              )}
            </section>
          </div>
        )}

        <p className="text-xs text-[#9ca3af]">
          Tip: paste 3–5 different scripts for best results. Mix short and long
          ones, and pick the ones that most sound like the creator.
        </p>

        <Link
          href={`/scripts?clientId=${id}`}
          className="inline-flex items-center gap-1.5 text-sm text-[#163300] hover:underline"
        >
          Go to AI Script Generator →
        </Link>
      </div>
    </DashboardLayout>
  );
}
