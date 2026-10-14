"use client";

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ClientDetailSkeleton } from "@/components/layout/skeletons";
import { TopicWorkflow } from "@/components/clients/topic-flow/topic-workflow";
import { canPerformAction } from "@/lib/rbac/config";

// The topic flow for staff who can't open the Clients area (team members and
// managers): reached from "My Work" on the dashboard. Same flow, same API
// permissions; a script writer can write their own topic's script here.
export default function MyWorkTopicPage({
  params,
}: {
  params: Promise<{ clientId: string; topicId: string }>;
}) {
  const { clientId, topicId } = use(params);
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.push("/auth/login");
  }, [status, router]);

  if (!session) return null;

  const role = session.user?.role || "TEAM_MEMBER";
  const perms = {
    edit: canPerformAction(role, "UPDATE_TOPIC"),
    bookShoot: canPerformAction(role, "CREATE_SHOOT"),
    uploadReel:
      canPerformAction(role, "CREATE_REEL") && canPerformAction(role, "UPDATE_REEL"),
    deleteReel: canPerformAction(role, "DELETE_REEL"),
  };

  return (
    <DashboardLayout loading={false} skeleton={<ClientDetailSkeleton />}>
      <TopicWorkflow
        clientId={clientId}
        topicId={topicId}
        perms={perms}
        userId={session.user.id}
        backHref="/dashboard"
        backLabel="Back to dashboard"
      />
    </DashboardLayout>
  );
}
