"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ClientDetailSkeleton } from "@/components/layout/skeletons";
import { ContentDashboard } from "@/components/content-dashboard/content-dashboard";
import { canAccessRoute } from "@/lib/rbac/config";

export default function ContentDashboardPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const role = session?.user?.role;
  const allowed = !!role && canAccessRoute(role, "/content-dashboard");

  useEffect(() => {
    if (status === "unauthenticated") router.push("/auth/login");
    else if (status === "authenticated" && !allowed) router.replace("/dashboard");
  }, [status, allowed, router]);

  if (!session || !allowed) return null;

  return (
    <DashboardLayout loading={false} skeleton={<ClientDetailSkeleton />}>
      <ContentDashboard />
    </DashboardLayout>
  );
}
