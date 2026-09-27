"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ApprovalActions,
  ApprovalState,
  ApprovalEntity,
} from "@/components/client-portal/approval-actions";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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
  const [scriptPreview, setScriptPreview] = useState<Script | null>(null);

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
    <div className="py-16 text-center text-sm text-[#6A6C6A]">
      Nothing to review here yet. {label}
    </div>
  );

  return (
    <DashboardLayout loading={loading}>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0E0F0C]">Approvals</h1>
          <p className="text-sm text-[#6A6C6A] mt-1">
            Review your videos, scripts and topics. Your team is notified as
            soon as you respond.
          </p>
        </div>

        <Tabs defaultValue="reel">
          <TabsList>
            {(Object.keys(TAB_LABELS) as Tab[]).map((t) => (
              <TabsTrigger key={t} value={t}>
                {TAB_LABELS[t]}
                {counts[t] > 0 && (
                  <span className="ml-2 text-xs bg-[#9FE870] text-[#163300] rounded-full px-1.5 py-0.5">
                    {counts[t]}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] overflow-hidden mt-4">
            <TabsContent value="reel" className="mt-0">
              {reels.length === 0 ? (
                empty("Videos appear here once they are ready for your review.")
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Video</TableHead>
                      <TableHead>Watch</TableHead>
                      <TableHead className="w-[1%]">Your review</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reels.map((reel) => (
                      <TableRow key={reel.id}>
                        <TableCell className="font-medium">
                          <Link
                            href={`/client-portal/content/${reel.id}`}
                            className="hover:underline"
                          >
                            {reel.topic?.name || reel.topics || "Untitled video"}
                          </Link>
                        </TableCell>
                        <TableCell>
                          {reel.videoAssetId ? (
                            <Link
                              href={`/client-portal/content/${reel.id}`}
                              className="text-sm text-[#163300] underline"
                            >
                              Watch
                            </Link>
                          ) : reel.link ? (
                            <a
                              href={reel.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-[#163300] underline"
                            >
                              Watch
                            </a>
                          ) : (
                            <span className="text-sm text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <ApprovalActions
                            entityType="reel"
                            id={reel.id}
                            state={reel}
                            onDecided={(n) => update(setReels, reel.id, n)}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            <TabsContent value="script" className="mt-0">
              {scripts.length === 0 ? (
                empty("Scripts appear here once your team shares them for approval.")
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Script</TableHead>
                      <TableHead>Version</TableHead>
                      <TableHead>Read</TableHead>
                      <TableHead className="w-[1%]">Your review</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {scripts.map((script) => (
                      <TableRow key={script.id}>
                        <TableCell className="font-medium">{script.title}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {script.version}
                          {script.platform ? ` · ${script.platform}` : ""}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="link"
                            className="h-auto p-0 text-[#163300]"
                            onClick={() => setScriptPreview(script)}
                          >
                            Read script
                          </Button>
                        </TableCell>
                        <TableCell>
                          <ApprovalActions
                            entityType="script"
                            id={script.id}
                            state={script}
                            onDecided={(n) => update(setScripts, script.id, n)}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            <TabsContent value="topic" className="mt-0">
              {topics.length === 0 ? (
                empty("Topic approval may not be enabled for your account.")
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Topic</TableHead>
                      <TableHead>Shoot</TableHead>
                      <TableHead className="w-[1%]">Your review</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {topics.map((topic) => (
                      <TableRow key={topic.id}>
                        <TableCell className="font-medium">{topic.name}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {topic.shoot
                            ? `${topic.shoot.title} · ${new Date(topic.shoot.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
                            : "—"}
                        </TableCell>
                        <TableCell>
                          <ApprovalActions
                            entityType={"topic" satisfies ApprovalEntity}
                            id={topic.id}
                            state={topic}
                            onDecided={(n) => update(setTopics, topic.id, n)}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>
          </div>
        </Tabs>
      </div>

      <Dialog open={!!scriptPreview} onOpenChange={(open) => !open && setScriptPreview(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{scriptPreview?.title}</DialogTitle>
          </DialogHeader>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-6 bg-[rgba(22,51,0,0.04)] rounded-xl p-4">
            {scriptPreview?.content}
          </pre>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
