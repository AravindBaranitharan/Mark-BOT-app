"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ApprovalActions,
  ApprovalState,
  ApprovalEntity,
} from "@/components/client-portal/approval-actions";

interface Topic extends ApprovalState {
  id: string;
  name: string;
  shoot: { title: string; date: string } | null;
}
interface Script extends ApprovalState {
  id: string;
  title: string;
  content: string;
  version: string;
  platform: string | null;
}
interface Reel extends ApprovalState {
  id: string;
  topics: string | null;
  topic: { name: string } | null;
  videoStatus: string | null;
  link: string | null;
  videoAssetId: string | null;
}

type Tab = "reel" | "script" | "topic";

const TAB_LABELS: Record<Tab, string> = {
  reel: "Videos",
  script: "Scripts",
  topic: "Topics",
};

export default function ClientApprovalsPage() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [scripts, setScripts] = useState<Script[]>([]);
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("reel");
  const [expandedScript, setExpandedScript] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/client-portal/approvals")
      .then((r) => r.json())
      .then((d) => {
        setTopics(d.topics || []);
        setScripts(d.scripts || []);
        setReels(d.reels || []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const update = <T extends { id: string }>(
    setter: React.Dispatch<React.SetStateAction<T[]>>,
    id: string,
    next: ApprovalState,
  ) => setter((prev) => prev.map((x) => (x.id === id ? { ...x, ...next } : x)));

  const pending = (items: ApprovalState[]) =>
    items.filter((i) => !i.clientApprovalStatus).length;

  const counts: Record<Tab, number> = {
    reel: pending(reels),
    script: pending(scripts),
    topic: pending(topics),
  };

  const empty = (label: string) => (
    <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-10 text-center text-sm text-[#6A6C6A]">
      Nothing to review here yet. {label}
    </div>
  );

  const card = "bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-5 space-y-3";

  return (
    <DashboardLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0E0F0C]">Approvals</h1>
          <p className="text-sm text-[#6A6C6A] mt-1">
            Review your videos, scripts and topics. Your team is notified as
            soon as you respond.
          </p>
        </div>

        <div className="flex gap-2">
          {(Object.keys(TAB_LABELS) as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`text-sm font-semibold px-4 py-1.5 rounded-full transition-colors ${
                tab === t
                  ? "bg-[#163300] text-white"
                  : "bg-white border border-[rgba(14,15,12,0.15)] text-[#0E0F0C] hover:bg-gray-50"
              }`}
            >
              {TAB_LABELS[t]}
              {counts[t] > 0 && (
                <span className="ml-2 text-xs bg-[#9FE870] text-[#163300] rounded-full px-1.5 py-0.5">
                  {counts[t]}
                </span>
              )}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-sm text-[#6A6C6A]">Loading…</div>
        ) : tab === "reel" ? (
          reels.length === 0 ? (
            empty("Videos appear here once they are ready for your review.")
          ) : (
            <div className="space-y-3">
              {reels.map((reel) => (
                <div key={reel.id} className={card}>
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      href={`/client-portal/content/${reel.id}`}
                      className="font-semibold text-[#0E0F0C] hover:underline"
                    >
                      {reel.topic?.name || reel.topics || "Untitled video"}
                    </Link>
                    {reel.videoAssetId ? (
                      <Link
                        href={`/client-portal/content/${reel.id}`}
                        className="text-sm text-[#163300] underline shrink-0"
                      >
                        Watch
                      </Link>
                    ) : (
                      reel.link && (
                        <a
                          href={reel.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-[#163300] underline shrink-0"
                        >
                          Watch
                        </a>
                      )
                    )}
                  </div>
                  <ApprovalActions
                    entityType="reel"
                    id={reel.id}
                    state={reel}
                    onDecided={(n) => update(setReels, reel.id, n)}
                  />
                </div>
              ))}
            </div>
          )
        ) : tab === "script" ? (
          scripts.length === 0 ? (
            empty("Scripts appear here once your team shares them for approval.")
          ) : (
            <div className="space-y-3">
              {scripts.map((script) => (
                <div key={script.id} className={card}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-[#0E0F0C]">{script.title}</p>
                      <p className="text-xs text-[#6A6C6A]">
                        {script.version}
                        {script.platform ? ` · ${script.platform}` : ""}
                      </p>
                    </div>
                    <button
                      onClick={() =>
                        setExpandedScript(expandedScript === script.id ? null : script.id)
                      }
                      className="text-sm text-[#163300] underline shrink-0"
                    >
                      {expandedScript === script.id ? "Hide script" : "Read script"}
                    </button>
                  </div>
                  {expandedScript === script.id && (
                    <pre className="whitespace-pre-wrap font-sans text-sm leading-6 bg-[rgba(22,51,0,0.04)] rounded-xl p-4">
                      {script.content}
                    </pre>
                  )}
                  <ApprovalActions
                    entityType="script"
                    id={script.id}
                    state={script}
                    onDecided={(n) => update(setScripts, script.id, n)}
                  />
                </div>
              ))}
            </div>
          )
        ) : topics.length === 0 ? (
          empty("Topic approval may not be enabled for your account.")
        ) : (
          <div className="space-y-3">
            {topics.map((topic) => (
              <div key={topic.id} className={card}>
                <div>
                  <p className="font-semibold text-[#0E0F0C]">{topic.name}</p>
                  {topic.shoot && (
                    <p className="text-xs text-[#6A6C6A]">
                      {topic.shoot.title} ·{" "}
                      {new Date(topic.shoot.date).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  )}
                </div>
                <ApprovalActions
                  entityType={"topic" satisfies ApprovalEntity}
                  id={topic.id}
                  state={topic}
                  onDecided={(n) => update(setTopics, topic.id, n)}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
