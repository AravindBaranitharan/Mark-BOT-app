"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, History, MessageSquareText } from "lucide-react";
import { logger } from "@/lib/logger";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TopicHistoryDialog } from "@/components/clients/topic-history-dialog";
import { ClientFeedbackDialog } from "@/components/clients/client-feedback-dialog";
import { formatMonthKey as monthLabel, getTopicStatus } from "@/lib/client-topics/constants";
import { FlowStepper } from "./flow-stepper";
import { ScriptStep } from "./script-step";
import { ShootStep } from "./shoot-step";
import { ReelsStep } from "./reels-step";
import { DoneStep } from "./done-step";
import {
  STEPS,
  formatShortDate,
  type FlowPermissions,
  type FlowTopic,
  type StepKey,
} from "./types";
import "./topic-flow.css";

type View = StepKey | "done";

const viewOrder = (v: View) => (v === "done" ? STEPS.length : STEPS.findIndex((s) => s.key === v));

export function TopicWorkflow({
  clientId,
  topicId,
  perms,
  userId,
  backHref: backHrefProp,
  backLabel,
}: {
  clientId: string;
  topicId: string;
  perms: FlowPermissions;
  /** The signed-in user; the topic's assigned script writer may write its script. */
  userId: string;
  /** Where "back" goes. Defaults to the client page. */
  backHref?: string;
  backLabel?: string;
}) {
  const [topic, setTopic] = useState<FlowTopic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("script");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [direction, setDirection] = useState<"forward" | "back" | "none">("none");
  const paneRef = useRef<HTMLDivElement>(null);
  const hasNavigated = useRef(false);
  // Unsaved script text lives in ScriptStep; it reports here so leaving can ask first
  const scriptDirtyRef = useRef(false);
  // Newest request wins: a slow older response must not overwrite fresher data
  const loadSeq = useRef(0);
  const topicRef = useRef<FlowTopic | null>(null);

  const backHref = backHrefProp ?? `/clients/${clientId}`;
  const apiBase = `/api/clients/${clientId}/topics/${topicId}`;

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    // Once the topic is on screen, a failed refresh must not replace it with an error page
    const fail = (message: string) => {
      if (topicRef.current) toast.error("Couldn't refresh this topic. Showing the last loaded version.");
      else setError(message);
      return null;
    };
    try {
      const res = await fetch(apiBase, { cache: "no-store" });
      const json = await res.json();
      if (seq !== loadSeq.current) return null; // superseded by a newer load or save
      if (!res.ok || !json.success) {
        return fail(res.status === 404 ? "This topic doesn't exist." : "Couldn't load this topic.");
      }
      const next: FlowTopic = json.data;
      setTopic(next);
      setError(null);
      return next;
    } catch (err) {
      logger.error("Failed to load topic:", err);
      if (seq !== loadSeq.current) return null;
      return fail("Couldn't load this topic.");
    }
  }, [apiBase]);

  // First load: open on the first step that still needs work
  useEffect(() => {
    load().then((first) => {
      if (!first) return;
      setView(!first.script?.trim() ? "script" : !first.shootId ? "shoot" : "reels");
    });
  }, [load]);

  // Move focus into the new step so keyboard and screen-reader users follow along
  useEffect(() => {
    if (hasNavigated.current) paneRef.current?.focus({ preventScroll: true });
  }, [view]);

  const handleScriptDirty = useCallback((dirty: boolean) => {
    scriptDirtyRef.current = dirty;
  }, []);

  // Warn before the tab closes or reloads with unsaved script text
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!scriptDirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const goTo = (next: View) => {
    if (next === view) return;
    if (scriptDirtyRef.current && !window.confirm("You have unsaved changes to the script. Leave without saving?")) return;
    setDirection(viewOrder(next) > viewOrder(view) ? "forward" : "back");
    hasNavigated.current = true;
    setView(next);
  };

  const patchTopic = useCallback(
    async (patch: Record<string, unknown>) => {
      try {
        const res = await fetch(apiBase, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          toast.error(json.error || "Couldn't save your changes");
          return false;
        }
        loadSeq.current++; // a load that started before this save is now stale
        setTopic(json.data as FlowTopic);
        return true;
      } catch (err) {
        logger.error("Failed to update topic:", err);
        toast.error("Couldn't save your changes");
        return false;
      }
    },
    [apiBase],
  );

  topicRef.current = topic;

  if (error) {
    return (
      <div className="py-16 text-center space-y-4">
        <p className="text-muted-foreground">{error}</p>
        <Link href={backHref} className="text-sm underline">
          {backLabel ?? "Back to client"}
        </Link>
      </div>
    );
  }

  if (!topic) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-8 w-72 animate-pulse rounded bg-muted" />
        <div className="h-[420px] animate-pulse rounded-2xl border bg-card" />
      </div>
    );
  }

  const hasScript = !!topic.script?.trim();
  const uploadedReels = topic.reels.filter((r) => r.videoAsset).length;
  const scriptStatus = getTopicStatus(topic.scriptStatus);

  const complete: Record<StepKey, boolean> = {
    script: hasScript && topic.scriptStatus === "approved",
    shoot: !!topic.shootId,
    reels: uploadedReels > 0,
  };
  const locked: Record<StepKey, boolean> = {
    script: false,
    shoot: !hasScript,
    reels: !topic.shootId,
  };
  const captions: Record<StepKey, string> = {
    script: hasScript ? scriptStatus.label : "Not started",
    shoot: topic.shoot ? formatShortDate(topic.shoot.date) : "Not set",
    reels: uploadedReels > 0 ? `${uploadedReels} uploaded` : "None yet",
  };
  const lockedReasons: Record<StepKey, string> = {
    script: "",
    shoot: "Add a script first",
    reels: "Set the shoot first",
  };

  const status = getTopicStatus(topic.status);
  const current = view === "done" ? null : view;

  return (
    <div className="tf space-y-6">
      <div>
        <Link
          href={backHref}
          onClick={(e) => {
            if (scriptDirtyRef.current && !window.confirm("You have unsaved changes to the script. Leave without saving?")) e.preventDefault();
          }}
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          {backLabel ?? `Back to ${topic.client.name}`}
        </Link>
        <h1 className="break-words text-2xl font-bold text-gray-900 dark:text-white sm:text-3xl">
          {topic.name}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{monthLabel(topic.month)}</span>
          {topic.type && <Badge variant="outline">{topic.type}</Badge>}
          <Badge variant="secondary" className={status.badge}>
            {status.label}
          </Badge>
          <TopicHistoryDialog clientId={clientId} topicId={topicId} topicName={topic.name}>
            <Button type="button" variant="outline" size="sm">
              <History className="h-4 w-4" />
              History
            </Button>
          </TopicHistoryDialog>
          <Button type="button" variant="outline" size="sm" onClick={() => setFeedbackOpen(true)}>
            <MessageSquareText className="h-4 w-4" />
            Client feedback
          </Button>
        </div>
        {topic.description && (
          <p className="mt-3 max-w-3xl whitespace-pre-wrap text-sm text-muted-foreground">
            {topic.description}
          </p>
        )}
      </div>

      <ClientFeedbackDialog
        open={feedbackOpen}
        onOpenChange={setFeedbackOpen}
        clientId={clientId}
        subjectType="topic"
        subjectId={topicId}
        subjectLabel={topic.name}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[272px_minmax(0,1fr)]">
        <aside className="rounded-xl border bg-card p-5 shadow-sm lg:sticky lg:top-4">
          <h2 className="mb-5 hidden text-sm font-semibold lg:block">Steps</h2>
          <FlowStepper
            current={current}
            complete={view === "done" ? { script: true, shoot: true, reels: true } : complete}
            locked={locked}
            captions={captions}
            lockedReasons={lockedReasons}
            onSelect={goTo}
          />
        </aside>

        <div
          key={view}
          ref={paneRef}
          tabIndex={-1}
          role="region"
          aria-label={view === "done" ? "Summary" : `${STEPS.find((s) => s.key === view)?.label} step`}
          className="tf-pane min-w-0"
          data-dir={direction}
        >
          {view === "script" && (
            <ScriptStep
              topic={topic}
              canEdit={perms.edit}
              canWrite={perms.edit || topic.scriptWriter?.id === userId}
              onDirtyChange={handleScriptDirty}
              onPatch={patchTopic}
              onNext={() => goTo("shoot")}
            />
          )}
          {view === "shoot" && (
            <ShootStep
              topic={topic}
              perms={perms}
              onPatch={patchTopic}
              onBack={() => goTo("script")}
              onNext={() => goTo("reels")}
            />
          )}
          {view === "reels" && (
            <ReelsStep
              topic={topic}
              perms={perms}
              onChanged={async () => {
                await load();
              }}
              onBack={() => goTo("shoot")}
              onFinish={() => goTo("done")}
            />
          )}
          {view === "done" && (
            <DoneStep topic={topic} backHref={backHref} backLabel={backLabel} onReview={() => goTo("script")} />
          )}
        </div>
      </div>
    </div>
  );
}
