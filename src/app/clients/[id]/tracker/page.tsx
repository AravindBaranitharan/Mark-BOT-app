"use client";

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ClientDetailSkeleton } from "@/components/layout/skeletons";
import { ClientTracker } from "@/components/clients/tracker/client-tracker";
import { canPerformAction } from "@/lib/rbac/config";

export default function ClientTrackerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: clientId } = use(params);
  const { data: session, status } = useSession();
  const router = useRouter();

  const role = session?.user?.role;
  // The middleware lets the CLIENT role through to /clients/* (it shows a "coming soon"
  // overlay), so keep the tracker out of the portal user's hands here as well.
  const allowed = !!role && canPerformAction(role, "VIEW_CLIENTS");

  useEffect(() => {
    if (status === "unauthenticated") router.push("/auth/login");
    else if (status === "authenticated" && !allowed) router.replace("/dashboard");
  }, [status, allowed, router]);

  if (!session || !allowed) return null;

  return (
    <DashboardLayout loading={false} skeleton={<ClientDetailSkeleton />}>
      <ClientTracker clientId={clientId} />
    </DashboardLayout>
  );
}
