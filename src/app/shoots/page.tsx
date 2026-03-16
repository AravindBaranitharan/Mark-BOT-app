"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ComingSoonOverlay } from "@/components/layout/coming-soon-overlay";

export default function ShootsPage() {
  return (
    <DashboardLayout>
      <div className="flex h-full min-h-[70vh] w-full items-center justify-center px-6 py-12">
        <ComingSoonOverlay
          message="Shoot scheduling & management is coming soon."
          description="We’re finalising the new production workspace for scheduling, crew coordination, and asset tracking."
        >
          <div className="h-[420px] w-full max-w-4xl" />
        </ComingSoonOverlay>
      </div>
    </DashboardLayout>
  );
}
